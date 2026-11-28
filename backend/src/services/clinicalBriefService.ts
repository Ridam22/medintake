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
  const appointment = await db.queryOne<Record<string, unknown>>(
    `SELECT a.*, p.patient_code, p.full_name as patient_name, p.date_of_birth, p.gender, p.phone, p.email,
            d.full_name as doctor_name, dep.name as department_name
     FROM appointments a
     JOIN patients p ON p.id = a.patient_id
     JOIN doctors d ON d.id = a.doctor_id
     JOIN departments dep ON dep.id = a.department_id
     WHERE a.id = $1`,
    [appointmentId]
  );
  if (!appointment) {
    throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment record not found.");
  }

  const intake = await db.queryOne<Record<string, unknown>>(
    `SELECT * FROM intake_forms WHERE appointment_id = $1 AND submission_status = 'submitted'`,
    [appointmentId]
  );
  if (!intake) {
    throw new AppError(
      400,
      "INTAKE_NOT_SUBMITTED",
      "Cannot generate a clinical brief until the patient has submitted their intake form."
    );
  }

  const [historyRow, medicationRows, allergyRows, flags] = await Promise.all([
    db.queryOne<Record<string, unknown>>(
      `SELECT * FROM medical_histories WHERE intake_form_id = $1`,
      [intake.id]
    ),
    db.query<Record<string, unknown>>(
      `SELECT * FROM medications WHERE intake_form_id = $1`,
      [intake.id]
    ),
    db.query<Record<string, unknown>>(
      `SELECT * FROM allergies WHERE intake_form_id = $1`,
      [intake.id]
    ),
    db.query<Record<string, unknown>>(
      `SELECT severity_status, reason FROM triage_flags WHERE appointment_id = $1`,
      [appointmentId]
    ),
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
    const latestVersionRow = await tx.queryOne<{ max_ver: number | null }>(
      `SELECT MAX(version) as max_ver FROM patient_briefs WHERE appointment_id = $1`,
      [appointmentId]
    );
    const version = Number(latestVersionRow?.max_ver ?? 0) + 1;

    await tx.execute(
      `INSERT INTO patient_briefs (id, appointment_id, intake_form_id, doctor_id, version, status, provider_name, model_name, is_demo_fallback, structured_content, clinician_notes, generated_at, approved_at, approved_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'ai_draft', $6, $7, $8, $9, NULL, $10, NULL, NULL, $11, $12)`,
      [
        briefId,
        appointmentId,
        intake.id,
        appointment.doctor_id,
        version,
        generated.providerName,
        generated.modelName,
        generated.isDemoFallback ? 1 : 0,
        JSON.stringify(generated.structuredContent),
        generated.structuredContent.generatedAt,
        now,
        now,
      ]
    );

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
