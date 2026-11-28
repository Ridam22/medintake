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
  const doctor = await req.db.queryOne<{ id: string; department_id: string; is_active: number | boolean }>(
    `SELECT id, department_id, is_active FROM doctors WHERE id = $1`,
    [doctorId]
  );
  if (!doctor || !doctor.is_active) {
    throw new AppError(400, "INVALID_DOCTOR", "Selected doctor is invalid or inactive.");
  }
  const dept = await req.db.queryOne<{ id: string; is_active: number | boolean }>(
    `SELECT id, is_active FROM departments WHERE id = $1`,
    [departmentId]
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
        ? await tx.queryOne<{ id: string }>(`SELECT id FROM patients WHERE user_id = $1`, [authUserId])
        : null;

      if (!existingPatient) {
        const userWithEmail = await tx.queryOne<{ id: string; role: string }>(
          `SELECT id, role FROM users WHERE LOWER(email) = $1`,
          [email]
        );
        if (userWithEmail && userWithEmail.role !== "patient") {
          throw new AppError(
            409,
            "EMAIL_RESERVED",
            "This email belongs to a staff account. Please use a patient email address."
          );
        }
        existingPatient = await tx.queryOne<{ id: string }>(
          `SELECT id FROM patients WHERE LOWER(email) = $1`,
          [email]
        );
      }

      if (existingPatient) {
        patientId = existingPatient.id;
      } else {
        patientId = newUuid();
        const patientCode = `PAT-${Math.floor(100000 + Math.random() * 900000)}`;
        await tx.execute(
          `INSERT INTO patients (id, user_id, patient_code, full_name, date_of_birth, gender, phone, email, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            patientId,
            null,
            patientCode,
            parsed.personalInfo.fullName.trim(),
            parsed.personalInfo.dateOfBirth,
            parsed.personalInfo.gender || null,
            parsed.personalInfo.phone.trim(),
            email,
            now,
            now,
          ]
        );
      }

      if (appointmentId) {
        const existingAppt = await tx.queryOne<{ id: string; patient_id: string }>(
          `SELECT id, patient_id FROM appointments WHERE id = $1`,
          [appointmentId]
        );
        if (!existingAppt || existingAppt.patient_id !== patientId) {
          appointmentId = undefined;
        }
      }

      if (!appointmentId) {
        appointmentId = newUuid();
        await tx.execute(
          `INSERT INTO appointments (id, patient_id, doctor_id, department_id, appointment_date, status, intake_status, review_status, reviewed_by_doctor, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'scheduled', 'draft', 'routine_review', FALSE, $6, $7)`,
          [
            appointmentId,
            patientId,
            parsed.personalInfo.doctorId,
            parsed.personalInfo.departmentId,
            parsed.personalInfo.appointmentDate,
            now,
            now,
          ]
        );
      } else {
        await tx.execute(
          `UPDATE appointments SET doctor_id = $1, department_id = $2, appointment_date = $3, intake_status = 'draft', updated_at = $4 WHERE id = $5`,
          [
            parsed.personalInfo.doctorId,
            parsed.personalInfo.departmentId,
            parsed.personalInfo.appointmentDate,
            now,
            appointmentId,
          ]
        );
      }

      const existingForm = await tx.queryOne<{ id: string }>(
        `SELECT id FROM intake_forms WHERE appointment_id = $1`,
        [appointmentId]
      );

      if (existingForm) {
        intakeFormId = existingForm.id;
        await tx.execute(
          `UPDATE intake_forms SET submission_status = 'draft', chief_complaint = $1, symptoms = $2, additional_info = $3, raw_responses = $4, updated_at = $5 WHERE id = $6`,
          [
            JSON.stringify(parsed.chiefComplaint),
            JSON.stringify(parsed.symptoms),
            JSON.stringify(parsed.additionalInfo),
            JSON.stringify(parsed),
            now,
            intakeFormId,
          ]
        );
      } else {
        intakeFormId = newUuid();
        await tx.execute(
          `INSERT INTO intake_forms (id, appointment_id, patient_id, schema_version, submission_status, chief_complaint, symptoms, additional_info, raw_responses, missing_fields, inconsistencies, created_at, updated_at)
           VALUES ($1, $2, $3, 1, 'draft', $4, $5, $6, $7, '[]', '[]', $8, $9)`,
          [
            intakeFormId,
            appointmentId,
            patientId,
            JSON.stringify(parsed.chiefComplaint),
            JSON.stringify(parsed.symptoms),
            JSON.stringify(parsed.additionalInfo),
            JSON.stringify(parsed),
            now,
            now,
          ]
        );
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
        ? await tx.queryOne<{ id: string; patient_code: string; user_id: string | null }>(
            `SELECT id, patient_code, user_id FROM patients WHERE user_id = $1`,
            [authUserId]
          )
        : null;

      if (!patient) {
        const userWithEmail = await tx.queryOne<{ id: string; role: string }>(
          `SELECT id, role FROM users WHERE LOWER(email) = $1`,
          [email]
        );
        if (userWithEmail && userWithEmail.role !== "patient") {
          throw new AppError(
            409,
            "EMAIL_RESERVED",
            "This email belongs to a clinician or administrator account. Please enter the patient's email."
          );
        }
        patient = await tx.queryOne<{ id: string; patient_code: string; user_id: string | null }>(
          `SELECT id, patient_code, user_id FROM patients WHERE LOWER(email) = $1`,
          [email]
        );
      }

      let patientId: string;
      let patientCode: string;
      let portalToken: string | null = null;

      if (patient) {
        patientId = patient.id;
        patientCode = patient.patient_code;
        await tx.execute(
          `UPDATE patients SET full_name = $1, date_of_birth = $2, gender = $3, phone = $4, updated_at = $5 WHERE id = $6`,
          [
            parsed.personalInfo.fullName.trim(),
            parsed.personalInfo.dateOfBirth,
            parsed.personalInfo.gender || null,
            parsed.personalInfo.phone.trim(),
            now,
            patientId,
          ]
        );
      } else {
        patientId = newUuid();
        patientCode = `PAT-${Math.floor(100000 + Math.random() * 900000)}`;
        const newUserId = newUuid();
        // Provision a patient portal user so the patient can track their own submission
        const tempPass = newUuid();
        await tx.execute(
          `INSERT INTO users (id, auth_user_id, email, password_hash, full_name, role, admin_scope, is_active, created_at, updated_at)
           VALUES ($1, NULL, $2, $3, $4, 'patient', NULL, TRUE, $5, $6)`,
          [
            newUserId,
            email,
            await hashPassword(tempPass),
            parsed.personalInfo.fullName.trim(),
            now,
            now,
          ]
        );
        await tx.execute(
          `INSERT INTO patients (id, user_id, patient_code, full_name, date_of_birth, gender, phone, email, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            patientId,
            newUserId,
            patientCode,
            parsed.personalInfo.fullName.trim(),
            parsed.personalInfo.dateOfBirth,
            parsed.personalInfo.gender || null,
            parsed.personalInfo.phone.trim(),
            email,
            now,
            now,
          ]
        );
        portalToken = signAuthToken({ id: newUserId, email, role: "patient" });
      }

      let appointmentId = parsed.appointmentId;
      if (appointmentId) {
        const existingAppt = await tx.queryOne<{ id: string; patient_id: string }>(
          `SELECT id, patient_id FROM appointments WHERE id = $1`,
          [appointmentId]
        );
        if (!existingAppt || existingAppt.patient_id !== patientId) {
          appointmentId = undefined;
        }
      }

      if (!appointmentId) {
        appointmentId = newUuid();
        await tx.execute(
          `INSERT INTO appointments (id, patient_id, doctor_id, department_id, appointment_date, status, intake_status, review_status, reviewed_by_doctor, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'scheduled', 'submitted', 'routine_review', FALSE, $6, $7)`,
          [
            appointmentId,
            patientId,
            parsed.personalInfo.doctorId,
            parsed.personalInfo.departmentId,
            parsed.personalInfo.appointmentDate,
            now,
            now,
          ]
        );
      } else {
        await tx.execute(
          `UPDATE appointments SET doctor_id = $1, department_id = $2, appointment_date = $3, intake_status = 'submitted', updated_at = $4 WHERE id = $5`,
          [
            parsed.personalInfo.doctorId,
            parsed.personalInfo.departmentId,
            parsed.personalInfo.appointmentDate,
            now,
            appointmentId,
          ]
        );
      }

      const existingForm = await tx.queryOne<{ id: string }>(
        `SELECT id FROM intake_forms WHERE appointment_id = $1`,
        [appointmentId]
      );

      const intakeFormId = existingForm?.id ?? newUuid();

      if (existingForm) {
        await tx.execute(
          `UPDATE intake_forms
           SET submission_status = 'submitted', chief_complaint = $1, symptoms = $2, additional_info = $3,
               raw_responses = $4, completion_duration_seconds = $5, submitted_at = $6, updated_at = $7
           WHERE id = $8`,
          [
            JSON.stringify(parsed.chiefComplaint),
            JSON.stringify(parsed.symptoms),
            JSON.stringify(parsed.additionalInfo),
            JSON.stringify(parsed),
            parsed.completionDurationSeconds ?? null,
            now,
            now,
            intakeFormId,
          ]
        );
      } else {
        await tx.execute(
          `INSERT INTO intake_forms (id, appointment_id, patient_id, schema_version, submission_status, chief_complaint, symptoms, additional_info, raw_responses, missing_fields, inconsistencies, completion_duration_seconds, submitted_at, created_at, updated_at)
           VALUES ($1, $2, $3, 1, 'submitted', $4, $5, $6, $7, '[]', '[]', $8, $9, $10, $11)`,
          [
            intakeFormId,
            appointmentId,
            patientId,
            JSON.stringify(parsed.chiefComplaint),
            JSON.stringify(parsed.symptoms),
            JSON.stringify(parsed.additionalInfo),
            JSON.stringify(parsed),
            parsed.completionDurationSeconds ?? null,
            now,
            now,
            now,
          ]
        );
      }

      // Upsert medical_histories
      await tx.execute(`DELETE FROM medical_histories WHERE intake_form_id = $1`, [intakeFormId]);
      await tx.execute(
        `INSERT INTO medical_histories (id, intake_form_id, patient_id, diagnosed_conditions, previous_hospitalizations, previous_surgeries, family_medical_history, unknown_status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          newUuid(),
          intakeFormId,
          patientId,
          JSON.stringify(parsed.medicalHistory.diagnosedConditions),
          JSON.stringify(parsed.medicalHistory.previousHospitalizations),
          JSON.stringify(parsed.medicalHistory.previousSurgeries),
          parsed.medicalHistory.familyMedicalHistory || "",
          JSON.stringify(parsed.medicalHistory.unknownStatus || {}),
          now,
          now,
        ]
      );

      // Replace medications
      await tx.execute(`DELETE FROM medications WHERE intake_form_id = $1`, [intakeFormId]);
      for (const m of parsed.medications) {
        if (!m.isUnknown && !m.medicationName.trim()) continue;
        await tx.execute(
          `INSERT INTO medications (id, intake_form_id, patient_id, medication_name, dosage, frequency, reason, adherence, side_effects, is_unknown, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            newUuid(),
            intakeFormId,
            patientId,
            m.isUnknown ? "Unknown" : m.medicationName.trim(),
            m.dosage || null,
            m.frequency || null,
            m.reason || null,
            m.adherence || null,
            m.sideEffects || null,
            m.isUnknown ? 1 : 0,
            now,
            now,
          ]
        );
      }

      // Replace allergies
      await tx.execute(`DELETE FROM allergies WHERE intake_form_id = $1`, [intakeFormId]);
      for (const a of parsed.allergies) {
        const allergenName =
          a.allergyStatus === "none_known"
            ? "No known allergies"
            : a.allergyStatus === "unknown"
              ? "Allergy status unknown"
              : a.allergen.trim() || "Unspecified allergen";
        await tx.execute(
          `INSERT INTO allergies (id, intake_form_id, patient_id, allergen, allergy_type, reaction, allergy_status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            newUuid(),
            intakeFormId,
            patientId,
            allergenName,
            a.allergyType || null,
            a.reaction || null,
            a.allergyStatus,
            now,
            now,
          ]
        );
      }

      // Record consent
      await tx.execute(
        `INSERT INTO consents (id, patient_id, intake_form_id, consent_type, consent_version, consent_given, consent_text, ip_address, user_agent, consented_at, created_at, updated_at)
         VALUES ($1, $2, $3, 'dpdp_previsit_intake_and_ai_brief', '1.0', TRUE, $4, $5, $6, $7, $8, $9)`,
        [
          newUuid(),
          patientId,
          intakeFormId,
          parsed.consentText ||
            "I consent to MedIntake collecting and organizing my submitted pre-visit health information to prepare a clinician-reviewed summary.",
          req.ip || null,
          req.headers["user-agent"] || null,
          now,
          now,
          now,
        ]
      );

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

    const patient = await req.db.queryOne(
      `SELECT id, patient_code, full_name, date_of_birth, gender, phone, email FROM patients WHERE id = $1`,
      [req.user.patientId]
    );

    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT a.id as appointment_id, a.appointment_date, a.status as appointment_status, a.intake_status,
              d.full_name as doctor_name, dep.name as department_name,
              f.id as intake_form_id, f.submission_status, f.chief_complaint, f.symptoms, f.submitted_at,
              c.consented_at, c.consent_version,
              pb.id as brief_id, pb.version as brief_version, pb.status as brief_status,
              pb.provider_name as brief_provider_name, pb.model_name as brief_model_name,
              pb.is_demo_fallback as brief_is_demo_fallback, pb.structured_content as brief_structured_content,
              pb.clinician_notes as brief_clinician_notes, pb.generated_at as brief_generated_at,
              pb.approved_at as brief_approved_at
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN departments dep ON dep.id = a.department_id
       LEFT JOIN intake_forms f ON f.appointment_id = a.id
       LEFT JOIN consents c ON c.intake_form_id = f.id
       LEFT JOIN patient_briefs pb
         ON pb.id = (
           SELECT id FROM patient_briefs
           WHERE appointment_id = a.id
           ORDER BY version DESC LIMIT 1
         )
       WHERE a.patient_id = $1
       ORDER BY a.appointment_date DESC`,
      [req.user.patientId]
    );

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
    const appointment = await req.db.queryOne<{ id: string }>(
      `SELECT id FROM appointments WHERE id = $1 AND patient_id = $2`,
      [appointmentId, patientId]
    );
    if (!appointment) {
      throw new AppError(404, "SUBMISSION_NOT_FOUND", "This patient submission was not found.");
    }

    const existingBrief = await req.db.queryOne<{ id: string }>(
      `SELECT id FROM patient_briefs WHERE appointment_id = $1 ORDER BY version DESC LIMIT 1`,
      [appointmentId]
    );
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
