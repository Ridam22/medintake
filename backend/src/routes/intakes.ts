import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env";
import { authenticate, requireRole, signAuthToken } from "../middleware/auth";
import { AppError, safeJsonParse } from "../middleware/errorHandler";
import { recordAuditLog } from "../services/auditService";
import { generateAndPersistClinicalBrief } from "../services/clinicalBriefService";
import { evaluateAndPersistTriage } from "../services/triageService";
import { hashPassword, newUuid } from "../utils/crypto";

const router = Router();

const symptomSchema = z.object({
  name: z.string().default(""),
  onsetDate: z.string().default(""),
  duration: z.string().default(""),
  severity: z.number().min(0).max(10).nullable().default(null),
  frequency: z.string().default(""),
  associatedSymptoms: z.string().default(""),
  aggravatingFactors: z.string().default(""),
  relievingFactors: z.string().default(""),
  status: z.enum(["reported", "unknown", "not_provided"]).optional(),
});

const intakePayloadSchema = z.object({
  appointmentId: z.string().uuid().optional(),
  personalInfo: z.object({
    fullName: z.string().min(2, "Full name is required"),
    dateOfBirth: z.string().min(4, "Date of birth is required"),
    gender: z.string().optional().default(""),
    phone: z.string().min(6, "Phone number is required"),
    email: z.string().email("Valid email address is required"),
    appointmentDate: z.string().min(4, "Appointment date is required"),
    departmentId: z.string().uuid("Department selection is required"),
    doctorId: z.string().uuid("Assigned doctor selection is required"),
  }),
  chiefComplaint: z.object({
    primaryReason: z.string().default(""),
    mainConcern: z.string().default(""),
    consultationGoals: z.string().default(""),
  }),
  symptoms: z.array(symptomSchema).default([]),
  medicalHistory: z.object({
    diagnosedConditions: z.array(z.string()).default([]),
    previousHospitalizations: z.array(z.string()).default([]),
    previousSurgeries: z.array(z.string()).default([]),
    familyMedicalHistory: z.string().default(""),
    unknownStatus: z
      .object({
        diagnosedConditions: z.enum(["known", "none", "unknown"]).optional(),
        previousHospitalizations: z.enum(["known", "none", "unknown"]).optional(),
        previousSurgeries: z.enum(["known", "none", "unknown"]).optional(),
        familyMedicalHistory: z.enum(["known", "none", "unknown"]).optional(),
      })
      .default({}),
  }),
  medications: z
    .array(
      z.object({
        medicationName: z.string().default(""),
        dosage: z.string().default(""),
        frequency: z.string().default(""),
        reason: z.string().default(""),
        adherence: z.string().default(""),
        sideEffects: z.string().default(""),
        isUnknown: z.boolean().default(false),
      })
    )
    .default([]),
  allergies: z
    .array(
      z.object({
        allergen: z.string().default(""),
        allergyType: z.string().default(""),
        reaction: z.string().default(""),
        allergyStatus: z.enum(["known", "none_known", "unknown"]).default("known"),
      })
    )
    .default([]),
  additionalInfo: z.object({
    smokingStatus: z.string().default(""),
    alcoholUse: z.string().default(""),
    exerciseLevel: z.string().default(""),
    sleepQuality: z.string().default(""),
    otherConcerns: z.string().default(""),
    questionsForDoctor: z.string().default(""),
  }),
  completionDurationSeconds: z.number().int().nonnegative().nullable().optional(),
  consentGiven: z.boolean().optional(),
  consentText: z.string().optional(),
});

function extractOptionalUserId(authHeader?: string): string | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  try {
    const decoded = jwt.verify(authHeader.slice(7).trim(), env.jwtSecret) as { sub?: string };
    return decoded.sub ?? null;
  } catch {
    return null;
  }
}

async function resolveDoctorAndDept(
  req: Express.Request,
  doctorId: string,
  departmentId: string
) {
  const doctor = await req.db.findOne<{
    id: string;
    department_id: string;
    is_active: number | boolean;
  }>("doctors", { id: doctorId });
  if (!doctor || !doctor.is_active) {
    throw new AppError(400, "INVALID_DOCTOR", "Selected doctor is invalid or inactive.");
  }
  const dept = await req.db.findOne<{ id: string; is_active: number | boolean }>(
    "departments",
    { id: departmentId }
  );
  if (!dept || !dept.is_active) {
    throw new AppError(400, "INVALID_DEPARTMENT", "Selected department is invalid or inactive.");
  }
}

router.post("/draft", async (req, res, next) => {
  try {
    const parsed = intakePayloadSchema.parse(req.body);
    await resolveDoctorAndDept(req, parsed.personalInfo.doctorId, parsed.personalInfo.departmentId);

    const now = new Date().toISOString();
    const authUserId = extractOptionalUserId(req.headers.authorization);
    const email = parsed.personalInfo.email.trim().toLowerCase();

    let patientId: string;
    let appointmentId = parsed.appointmentId;
    let intakeFormId: string;

    const result = await req.db.transaction(async (tx) => {
      // Check if logged-in patient exists
      let existingPatient = authUserId
        ? await tx.findOne<{ id: string }>("patients", { user_id: authUserId })
        : null;

      if (!existingPatient) {
        const userWithEmail = await tx.findOne<{ id: string; role: string }>(
          "users",
          { email }
        );
        if (userWithEmail && userWithEmail.role !== "patient") {
          throw new AppError(
            409,
            "EMAIL_RESERVED",
            "This email belongs to a staff account. Please use a patient email address."
          );
        }
        existingPatient = await tx.findOne<{ id: string }>("patients", { email });
      }

      if (existingPatient) {
        patientId = existingPatient.id;
      } else {
        patientId = newUuid();
        const patientCode = `PAT-${Math.floor(100000 + Math.random() * 900000)}`;
        await tx.insertOne("patients", {
          id: patientId,
          user_id: null,
          patient_code: patientCode,
          full_name: parsed.personalInfo.fullName.trim(),
          date_of_birth: parsed.personalInfo.dateOfBirth,
          gender: parsed.personalInfo.gender || null,
          phone: parsed.personalInfo.phone.trim(),
          email,
          created_at: now,
          updated_at: now,
        });
      }

      if (appointmentId) {
        const existingAppt = await tx.findOne<{ id: string; patient_id: string }>(
          "appointments",
          { id: appointmentId }
        );
        if (!existingAppt || existingAppt.patient_id !== patientId) {
          appointmentId = undefined;
        }
      }

      if (!appointmentId) {
        appointmentId = newUuid();
        await tx.insertOne("appointments", {
          id: appointmentId,
          patient_id: patientId,
          doctor_id: parsed.personalInfo.doctorId,
          department_id: parsed.personalInfo.departmentId,
          appointment_date: parsed.personalInfo.appointmentDate,
          status: "scheduled",
          intake_status: "draft",
          review_status: "routine_review",
          reviewed_by_doctor: false,
          reviewed_at: null,
          created_at: now,
          updated_at: now,
        });
      } else {
        await tx.updateOne(
          "appointments",
          { id: appointmentId },
          {
            doctor_id: parsed.personalInfo.doctorId,
            department_id: parsed.personalInfo.departmentId,
            appointment_date: parsed.personalInfo.appointmentDate,
            intake_status: "draft",
            updated_at: now,
          }
        );
      }

      const existingForm = await tx.findOne<{ id: string }>("intake_forms", {
        appointment_id: appointmentId,
      });

      if (existingForm) {
        intakeFormId = existingForm.id;
        await tx.updateOne("intake_forms", { id: intakeFormId }, {
          submission_status: "draft",
          chief_complaint: parsed.chiefComplaint,
          symptoms: parsed.symptoms,
          additional_info: parsed.additionalInfo,
          raw_responses: parsed,
          updated_at: now,
        });
      } else {
        intakeFormId = newUuid();
        await tx.insertOne("intake_forms", {
          id: intakeFormId,
          appointment_id: appointmentId,
          patient_id: patientId,
          schema_version: 1,
          submission_status: "draft",
          chief_complaint: parsed.chiefComplaint,
          symptoms: parsed.symptoms,
          additional_info: parsed.additionalInfo,
          raw_responses: parsed,
          missing_fields: [],
          inconsistencies: [],
          created_at: now,
          updated_at: now,
        });
      }

      return { appointmentId, intakeFormId, patientId };
    });

    res.status(200).json({
      ...result,
      savedAt: now,
      message: "Draft saved successfully.",
    });
  } catch (err) {
    next(err);
  }
});

router.post("/submit", async (req, res, next) => {
  try {
    const parsed = intakePayloadSchema.parse(req.body);
    if (!parsed.consentGiven) {
      throw new AppError(
        400,
        "CONSENT_REQUIRED",
        "Patient consent is required before submitting health information."
      );
    }
    if (!parsed.chiefComplaint.primaryReason.trim()) {
      throw new AppError(
        400,
        "CHIEF_COMPLAINT_REQUIRED",
        "Please provide your primary reason for consultation before submitting."
      );
    }

    await resolveDoctorAndDept(req, parsed.personalInfo.doctorId, parsed.personalInfo.departmentId);

    const now = new Date().toISOString();
    const authUserId = extractOptionalUserId(req.headers.authorization);
    const email = parsed.personalInfo.email.trim().toLowerCase();

    const submissionResult = await req.db.transaction(async (tx) => {
      let patient = authUserId
        ? await tx.findOne<{ id: string; patient_code: string; user_id: string | null }>(
            "patients",
            { user_id: authUserId }
          )
        : null;

      if (!patient) {
        const userWithEmail = await tx.findOne<{ id: string; role: string }>(
          "users",
          { email }
        );
        if (userWithEmail && userWithEmail.role !== "patient") {
          throw new AppError(
            409,
            "EMAIL_RESERVED",
            "This email belongs to a clinician or administrator account. Please enter the patient's email."
          );
        }
        patient = await tx.findOne<{ id: string; patient_code: string; user_id: string | null }>(
          "patients",
          { email }
        );
      }

      let patientId: string;
      let patientCode: string;
      let portalToken: string | null = null;

      if (patient) {
        patientId = patient.id;
        patientCode = patient.patient_code;
        await tx.updateOne("patients", { id: patientId }, {
          full_name: parsed.personalInfo.fullName.trim(),
          date_of_birth: parsed.personalInfo.dateOfBirth,
          gender: parsed.personalInfo.gender || null,
          phone: parsed.personalInfo.phone.trim(),
          updated_at: now,
        });
      } else {
        patientId = newUuid();
        patientCode = `PAT-${Math.floor(100000 + Math.random() * 900000)}`;
        const newUserId = newUuid();
        // Provision a patient portal user so the patient can track their own submission
        const tempPass = newUuid();
        await tx.insertOne("users", {
          id: newUserId,
          email,
          password_hash: await hashPassword(tempPass),
          full_name: parsed.personalInfo.fullName.trim(),
          role: "patient",
          admin_scope: null,
          is_active: true,
          created_at: now,
          updated_at: now,
        });
        await tx.insertOne("patients", {
          id: patientId,
          user_id: newUserId,
          patient_code: patientCode,
          full_name: parsed.personalInfo.fullName.trim(),
          date_of_birth: parsed.personalInfo.dateOfBirth,
          gender: parsed.personalInfo.gender || null,
          phone: parsed.personalInfo.phone.trim(),
          email,
          created_at: now,
          updated_at: now,
        });
        portalToken = signAuthToken({ id: newUserId, email, role: "patient" });
      }

      let appointmentId = parsed.appointmentId;
      if (appointmentId) {
        const existingAppt = await tx.findOne<{ id: string; patient_id: string }>(
          "appointments",
          { id: appointmentId }
        );
        if (!existingAppt || existingAppt.patient_id !== patientId) {
          appointmentId = undefined;
        }
      }

      if (!appointmentId) {
        appointmentId = newUuid();
        await tx.insertOne("appointments", {
          id: appointmentId,
          patient_id: patientId,
          doctor_id: parsed.personalInfo.doctorId,
          department_id: parsed.personalInfo.departmentId,
          appointment_date: parsed.personalInfo.appointmentDate,
          status: "scheduled",
          intake_status: "submitted",
          review_status: "routine_review",
          reviewed_by_doctor: false,
          reviewed_at: null,
          created_at: now,
          updated_at: now,
        });
      } else {
        await tx.updateOne("appointments", { id: appointmentId }, {
          doctor_id: parsed.personalInfo.doctorId,
          department_id: parsed.personalInfo.departmentId,
          appointment_date: parsed.personalInfo.appointmentDate,
          intake_status: "submitted",
          updated_at: now,
        });
      }

      const existingForm = await tx.findOne<{ id: string }>("intake_forms", {
        appointment_id: appointmentId,
      });

      const intakeFormId = existingForm?.id ?? newUuid();

      if (existingForm) {
        await tx.updateOne("intake_forms", { id: intakeFormId }, {
          submission_status: "submitted",
          chief_complaint: parsed.chiefComplaint,
          symptoms: parsed.symptoms,
          additional_info: parsed.additionalInfo,
          raw_responses: parsed,
          completion_duration_seconds: parsed.completionDurationSeconds ?? null,
          submitted_at: now,
          updated_at: now,
        });
      } else {
        await tx.insertOne("intake_forms", {
          id: intakeFormId,
          appointment_id: appointmentId,
          patient_id: patientId,
          schema_version: 1,
          submission_status: "submitted",
          chief_complaint: parsed.chiefComplaint,
          symptoms: parsed.symptoms,
          additional_info: parsed.additionalInfo,
          raw_responses: parsed,
          missing_fields: [],
          inconsistencies: [],
          completion_duration_seconds: parsed.completionDurationSeconds ?? null,
          submitted_at: now,
          created_at: now,
          updated_at: now,
        });
      }

      // Upsert medical_histories
      await tx.deleteMany("medical_histories", { intake_form_id: intakeFormId });
      await tx.insertOne("medical_histories", {
        id: newUuid(),
        intake_form_id: intakeFormId,
        patient_id: patientId,
        diagnosed_conditions: parsed.medicalHistory.diagnosedConditions,
        previous_hospitalizations: parsed.medicalHistory.previousHospitalizations,
        previous_surgeries: parsed.medicalHistory.previousSurgeries,
        family_medical_history: parsed.medicalHistory.familyMedicalHistory || "",
        unknown_status: parsed.medicalHistory.unknownStatus || {},
        created_at: now,
        updated_at: now,
      });

      // Replace medications
      await tx.deleteMany("medications", { intake_form_id: intakeFormId });
      for (const m of parsed.medications) {
        if (!m.isUnknown && !m.medicationName.trim()) continue;
        await tx.insertOne("medications", {
          id: newUuid(),
          intake_form_id: intakeFormId,
          patient_id: patientId,
          medication_name: m.isUnknown ? "Unknown" : m.medicationName.trim(),
          dosage: m.dosage || null,
          frequency: m.frequency || null,
          reason: m.reason || null,
          adherence: m.adherence || null,
          side_effects: m.sideEffects || null,
          is_unknown: m.isUnknown,
          created_at: now,
          updated_at: now,
        });
      }

      // Replace allergies
      await tx.deleteMany("allergies", { intake_form_id: intakeFormId });
      for (const a of parsed.allergies) {
        const allergenName =
          a.allergyStatus === "none_known"
            ? "No known allergies"
            : a.allergyStatus === "unknown"
              ? "Allergy status unknown"
              : a.allergen.trim() || "Unspecified allergen";
        await tx.insertOne("allergies", {
          id: newUuid(),
          intake_form_id: intakeFormId,
          patient_id: patientId,
          allergen: allergenName,
          allergy_type: a.allergyType || null,
          reaction: a.reaction || null,
          allergy_status: a.allergyStatus,
          created_at: now,
          updated_at: now,
        });
      }

      // Record consent
      await tx.insertOne("consents", {
        id: newUuid(),
        patient_id: patientId,
        intake_form_id: intakeFormId,
        consent_type: "dpdp_previsit_intake_and_ai_brief",
        consent_version: "1.0",
        consent_given: true,
        consent_text: parsed.consentText ||
          "I consent to MedIntake collecting and organizing my submitted pre-visit health information to prepare a clinician-reviewed summary.",
        ip_address: req.ip || null,
        user_agent: req.headers["user-agent"] || null,
        consented_at: now,
        created_at: now,
        updated_at: now,
      });

      // Run rule-based triage evaluation inside the same DB state
      await evaluateAndPersistTriage(tx, {
        appointmentId,
        intakeFormId,
        departmentId: parsed.personalInfo.departmentId,
        chiefComplaint: parsed.chiefComplaint,
        symptoms: parsed.symptoms,
        medicalHistory: parsed.medicalHistory,
        medications: parsed.medications,
        allergies: parsed.allergies,
      });

      await recordAuditLog(tx, {
        actorUserId: authUserId,
        actorRole: "patient",
        action: "INTAKE_FORM_SUBMITTED",
        entityType: "intake_form",
        entityId: intakeFormId,
        details: { appointmentId, patientCode },
      });

      return { appointmentId, intakeFormId, patientCode, portalToken };
    });

    let briefGeneration:
      | { status: "generated"; brief: Awaited<ReturnType<typeof generateAndPersistClinicalBrief>> }
      | { status: "failed"; message: string };
    try {
      const brief = await generateAndPersistClinicalBrief(
        req.db,
        submissionResult.appointmentId,
        { userId: authUserId, role: "patient" }
      );
      briefGeneration = { status: "generated", brief };
    } catch (err) {
      briefGeneration = {
        status: "failed",
        message:
          err instanceof Error
            ? err.message
            : "The intake was submitted, but the AI draft could not be generated. Please contact your care team.",
      };
    }

    res.status(201).json({
      ...submissionResult,
      briefGeneration,
      submittedAt: now,
      confirmationMessage:
        "Your pre-visit intake questionnaire has been securely submitted for clinician review. Note: This confirmation does not constitute a medical assessment. If you experience severe or worsening symptoms, please seek immediate in-person medical care or contact emergency services.",
    });
  } catch (err) {
    next(err);
  }
});

router.get("/mine", authenticate, requireRole("patient"), async (req, res, next) => {
  try {
    if (!req.user?.patientId) {
      res.json({ patient: null, submissions: [] });
      return;
    }

    const patient = await req.db.findOne("patients", { id: req.user.patientId });
    const appointments = await req.db.find<Record<string, unknown>>(
      "appointments",
      { patient_id: req.user.patientId },
      { sort: { appointment_date: -1 } }
    );
    const [doctors, departments, intakes, consents, briefs] = await Promise.all([
      req.db.find<Record<string, unknown>>("doctors"),
      req.db.find<Record<string, unknown>>("departments"),
      req.db.find<Record<string, unknown>>("intake_forms"),
      req.db.find<Record<string, unknown>>("consents", {}, { sort: { consented_at: -1 } }),
      req.db.find<Record<string, unknown>>("patient_briefs", {}, { sort: { version: -1 } }),
    ]);
    const doctorById = new Map(doctors.map((doctor) => [doctor.id, doctor]));
    const departmentById = new Map(departments.map((department) => [department.id, department]));
    const intakeByAppointment = new Map(intakes.map((intake) => [intake.appointment_id, intake]));
    const consentByIntake = new Map<string, Record<string, unknown>>();
    for (const consent of consents) {
      if (!consentByIntake.has(String(consent.intake_form_id))) {
        consentByIntake.set(String(consent.intake_form_id), consent);
      }
    }
    const latestBriefByAppointment = new Map<string, Record<string, unknown>>();
    for (const brief of briefs) {
      if (!latestBriefByAppointment.has(String(brief.appointment_id))) {
        latestBriefByAppointment.set(String(brief.appointment_id), brief);
      }
    }
    const rows = appointments.flatMap((appointment) => {
      const doctor = doctorById.get(appointment.doctor_id);
      const department = departmentById.get(appointment.department_id);
      if (!doctor || !department) return [];
      const intake = intakeByAppointment.get(appointment.id);
      const consent = intake ? consentByIntake.get(String(intake.id)) : null;
      const brief = latestBriefByAppointment.get(String(appointment.id));
      return [{
        appointment_id: appointment.id,
        appointment_date: appointment.appointment_date,
        appointment_status: appointment.status,
        intake_status: appointment.intake_status,
        doctor_name: doctor.full_name,
        department_name: department.name,
        intake_form_id: intake?.id,
        submission_status: intake?.submission_status,
        chief_complaint: intake?.chief_complaint,
        symptoms: intake?.symptoms,
        submitted_at: intake?.submitted_at,
        consented_at: consent?.consented_at,
        consent_version: consent?.consent_version,
        brief_id: brief?.id,
        brief_version: brief?.version,
        brief_status: brief?.status,
        brief_provider_name: brief?.provider_name,
        brief_model_name: brief?.model_name,
        brief_is_demo_fallback: brief?.is_demo_fallback,
        brief_structured_content: brief?.structured_content,
        brief_clinician_notes: brief?.clinician_notes,
        brief_generated_at: brief?.generated_at,
        brief_approved_at: brief?.approved_at,
      }];
    });

    const submissions = rows.map((r) => ({
      appointmentId: r.appointment_id,
      appointmentDate: r.appointment_date,
      appointmentStatus: r.appointment_status,
      intakeStatus: r.intake_status,
      doctorName: r.doctor_name,
      departmentName: r.department_name,
      intakeFormId: r.intake_form_id,
      submissionStatus: r.submission_status,
      chiefComplaint: safeJsonParse(r.chief_complaint, {}),
      symptoms: safeJsonParse(r.symptoms, []),
      submittedAt: r.submitted_at,
      consentedAt: r.consented_at,
      consentVersion: r.consent_version,
      brief: r.brief_id
        ? {
            id: r.brief_id,
            version: r.brief_version,
            status: r.brief_status,
            providerName: r.brief_provider_name,
            modelName: r.brief_model_name,
            isDemoFallback: Boolean(r.brief_is_demo_fallback),
            structuredContent: safeJsonParse(r.brief_structured_content, {}),
            clinicianNotes: r.brief_clinician_notes || "",
            generatedAt: r.brief_generated_at,
            approvedAt: r.brief_approved_at,
          }
        : null,
    }));

    res.json({ patient, submissions });
  } catch (err) {
    next(err);
  }
});

router.post("/:appointmentId/brief/retry", authenticate, requireRole("patient"), async (req, res, next) => {
  try {
    const patientId = req.user?.patientId;
    if (!patientId) {
      throw new AppError(404, "SUBMISSION_NOT_FOUND", "This patient submission was not found.");
    }

    const appointmentId = String(req.params.appointmentId);
    const appointment = await req.db.findOne<{ id: string }>("appointments", {
      id: appointmentId,
      patient_id: patientId,
    });
    if (!appointment) {
      throw new AppError(404, "SUBMISSION_NOT_FOUND", "This patient submission was not found.");
    }

    const existingBrief = (
      await req.db.find<{ id: string }>(
        "patient_briefs",
        { appointment_id: appointmentId },
        { sort: { version: -1 }, limit: 1 }
      )
    )[0] ?? null;
    if (existingBrief) {
      throw new AppError(
        409,
        "BRIEF_ALREADY_GENERATED",
        "A clinical brief is already available. Refresh your submissions to download it."
      );
    }

    const brief = await generateAndPersistClinicalBrief(req.db, appointmentId, {
      userId: req.user?.id,
      role: "patient",
    });
    res.status(201).json({ brief });
  } catch (err) {
    next(err);
  }
});

export default router;
