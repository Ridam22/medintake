import { DbClient } from "../db/types";
import { AppError, safeJsonParse } from "../middleware/errorHandler";
import { aiBriefService } from "./aiBriefService";
import { recordAuditLog } from "./auditService";
import {
  AdditionalInfoData,
  AllergyInput,
  ChiefComplaintData,
  MedicalHistoryInput,
  MedicationInput,
  SymptomEntry,
} from "../types/domain";
import { newUuid } from "../utils/crypto";

export async function generateAndPersistClinicalBrief(
  db: DbClient,
  appointmentId: string,
  actor: { userId?: string | null; role: string }
) {
  const appointmentRow = await db.findOne<Record<string, unknown>>("appointments", {
    id: appointmentId,
  });
  if (!appointmentRow) {
    throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment record not found.");
  }
  const [patient, doctor, department] = await Promise.all([
    db.findOne<Record<string, unknown>>("patients", { id: appointmentRow.patient_id }),
    db.findOne<Record<string, unknown>>("doctors", { id: appointmentRow.doctor_id }),
    db.findOne<Record<string, unknown>>("departments", { id: appointmentRow.department_id }),
  ]);
  if (!patient || !doctor || !department) {
    throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment record not found.");
  }
  const appointment: Record<string, unknown> = {
    ...appointmentRow,
    patient_code: patient.patient_code,
    patient_name: patient.full_name,
    date_of_birth: patient.date_of_birth,
    gender: patient.gender,
    phone: patient.phone,
    email: patient.email,
    doctor_name: doctor.full_name,
    department_name: department.name,
  };

  const intake = await db.findOne<Record<string, unknown>>("intake_forms", {
    appointment_id: appointmentId,
    submission_status: "submitted",
  });
  if (!intake) {
    throw new AppError(
      400,
      "INTAKE_NOT_SUBMITTED",
      "Cannot generate a clinical brief until the patient has submitted their intake form."
    );
  }

  const [historyRow, medicationRows, allergyRows, flags] = await Promise.all([
    db.findOne<Record<string, unknown>>("medical_histories", { intake_form_id: intake.id }),
    db.find<Record<string, unknown>>("medications", { intake_form_id: intake.id }),
    db.find<Record<string, unknown>>("allergies", { intake_form_id: intake.id }),
    db.find<Record<string, unknown>>("triage_flags", { appointment_id: appointmentId }),
  ]);

  const medicalHistory: MedicalHistoryInput = historyRow
    ? {
        diagnosedConditions: safeJsonParse<string[]>(historyRow.diagnosed_conditions, []),
        previousHospitalizations: safeJsonParse<string[]>(historyRow.previous_hospitalizations, []),
        previousSurgeries: safeJsonParse<string[]>(historyRow.previous_surgeries, []),
        familyMedicalHistory: String(historyRow.family_medical_history || ""),
        unknownStatus: safeJsonParse(historyRow.unknown_status, {}),
      }
    : {
        diagnosedConditions: [],
        previousHospitalizations: [],
        previousSurgeries: [],
        familyMedicalHistory: "",
        unknownStatus: {},
      };

  const medications: MedicationInput[] = medicationRows.map((medication) => ({
    medicationName: String(medication.medication_name),
    dosage: String(medication.dosage || ""),
    frequency: String(medication.frequency || ""),
    reason: String(medication.reason || ""),
    adherence: String(medication.adherence || ""),
    sideEffects: String(medication.side_effects || ""),
    isUnknown: Boolean(medication.is_unknown),
  }));

  const allergies: AllergyInput[] = allergyRows.map((allergy) => ({
    allergen: String(allergy.allergen),
    allergyType: String(allergy.allergy_type || ""),
    reaction: String(allergy.reaction || ""),
    allergyStatus: allergy.allergy_status as AllergyInput["allergyStatus"],
  }));

  const generated = await aiBriefService.generate({
    patient: {
      patientCode: String(appointment.patient_code),
      fullName: String(appointment.patient_name),
      dateOfBirth: String(appointment.date_of_birth),
      gender: appointment.gender ? String(appointment.gender) : null,
      phone: String(appointment.phone),
      email: String(appointment.email),
    },
    appointment: {
      id: String(appointment.id),
      appointmentDate: String(appointment.appointment_date),
      departmentName: String(appointment.department_name),
      doctorName: String(appointment.doctor_name),
    },
    chiefComplaint: safeJsonParse<ChiefComplaintData>(intake.chief_complaint, {
      primaryReason: "",
      mainConcern: "",
      consultationGoals: "",
    }),
    symptoms: safeJsonParse<SymptomEntry[]>(intake.symptoms, []),
    medicalHistory,
    medications,
    allergies,
    additionalInfo: safeJsonParse<AdditionalInfoData>(intake.additional_info, {
      smokingStatus: "",
      alcoholUse: "",
      exerciseLevel: "",
      sleepQuality: "",
      otherConcerns: "",
      questionsForDoctor: "",
    }),
    missingFields: safeJsonParse<string[]>(intake.missing_fields, []),
    inconsistencies: safeJsonParse<string[]>(intake.inconsistencies, []),
    triageFlags: flags.map((flag) => ({
      severityStatus: String(flag.severity_status),
      reason: String(flag.reason),
    })),
  });

  const briefId = newUuid();
  const now = new Date().toISOString();
  const brief = await db.transaction(async (tx) => {
    const [latest] = await tx.find<{ id: string; version: number }>(
      "patient_briefs",
      { appointment_id: appointmentId },
      { sort: { version: -1 }, limit: 1 }
    );
    const version = Number(latest?.version ?? 0) + 1;

    await tx.insertOne("patient_briefs", {
      id: briefId,
      appointment_id: appointmentId,
      intake_form_id: intake.id,
      doctor_id: appointment.doctor_id,
      version,
      status: "ai_draft",
      provider_name: generated.providerName,
      model_name: generated.modelName,
      is_demo_fallback: generated.isDemoFallback,
      structured_content: generated.structuredContent,
      clinician_notes: null,
      generated_at: generated.structuredContent.generatedAt,
      approved_at: null,
      approved_by: null,
      created_at: now,
      updated_at: now,
    });

    await recordAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "AI_BRIEF_GENERATED",
      entityType: "patient_brief",
      entityId: briefId,
      details: {
        appointmentId,
        version,
        provider: generated.providerName,
        isDemoFallback: generated.isDemoFallback,
      },
    });

    return {
      id: briefId,
      version,
      status: "ai_draft" as const,
      providerName: generated.providerName,
      modelName: generated.modelName,
      isDemoFallback: generated.isDemoFallback,
      structuredContent: generated.structuredContent,
      clinicianNotes: "",
      generatedAt: generated.structuredContent.generatedAt,
      approvedAt: null,
    };
  });

  return brief;
}
