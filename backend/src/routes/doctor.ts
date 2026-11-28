import { Router } from "express";
import { z } from "zod";
import { authenticate, requireRole } from "../middleware/auth";
import { AppError, safeJsonParse } from "../middleware/errorHandler";
import { aiBriefService, StructuredClinicalBriefSchema } from "../services/aiBriefService";
import { recordAuditLog } from "../services/auditService";
import {
  AdditionalInfoData,
  AllergyInput,
  ChiefComplaintData,
  MedicalHistoryInput,
  MedicationInput,
  ReviewStatus,
  SymptomEntry,
} from "../types/domain";
import { newUuid } from "../utils/crypto";

const router = Router();
router.use(authenticate, requireRole("doctor", "admin"));

async function getAuthorizedAppointment(req: Express.Request, appointmentId: string) {
  const appt = await req.db.queryOne<Record<string, unknown>>(
    `SELECT a.*, p.patient_code, p.full_name as patient_name, p.date_of_birth, p.gender, p.phone, p.email,
            d.full_name as doctor_name, d.specialty as doctor_specialty, dep.name as department_name
     FROM appointments a
     JOIN patients p ON p.id = a.patient_id
     JOIN doctors d ON d.id = a.doctor_id
     JOIN departments dep ON dep.id = a.department_id
     WHERE a.id = $1`,
    [appointmentId]
  );

  if (!appt) {
    throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment record not found.");
  }

  if (req.user?.role === "doctor" && appt.doctor_id !== req.user.doctorId) {
    throw new AppError(
      403,
      "FORBIDDEN_PATIENT_RECORD",
      "You are only authorized to access patients assigned to you."
    );
  }

  return appt;
}

router.get("/dashboard", async (req, res, next) => {
  try {
    const isDoctor = req.user?.role === "doctor";
    const doctorId = req.user?.doctorId;

    const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const departmentId = typeof req.query.departmentId === "string" ? req.query.departmentId : "";
    const intakeStatus = typeof req.query.intakeStatus === "string" ? req.query.intakeStatus : "";
    const briefStatus = typeof req.query.briefStatus === "string" ? req.query.briefStatus : "";
    const reviewStatus = typeof req.query.reviewStatus === "string" ? req.query.reviewStatus : "";
    const sortBy = typeof req.query.sortBy === "string" ? req.query.sortBy : "appointment_date";
    const sortDir = req.query.sortDir === "desc" ? "desc" : "asc";
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 10)));

    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT a.id as appointment_id, a.appointment_date, a.status as appointment_status,
              a.intake_status, a.review_status, a.reviewed_by_doctor, a.reviewed_at,
              p.id as patient_id, p.patient_code, p.full_name as patient_name, p.date_of_birth,
              dep.id as department_id, dep.name as department_name,
              d.id as doctor_id, d.full_name as doctor_name,
              (SELECT status FROM patient_briefs pb WHERE pb.appointment_id = a.id ORDER BY pb.version DESC LIMIT 1) as brief_status,
              (SELECT COUNT(*) FROM triage_flags tf WHERE tf.appointment_id = a.id AND tf.is_resolved = 0) as active_flag_count
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN departments dep ON dep.id = a.department_id
       JOIN doctors d ON d.id = a.doctor_id
       ${isDoctor ? "WHERE a.doctor_id = $1" : ""}
       ORDER BY a.appointment_date DESC`,
      isDoctor ? [doctorId] : []
    );

    const todayStr = new Date().toISOString().slice(0, 10);
    const uniquePatients = new Set(rows.map((r) => String(r.patient_id)));

    const stats = {
      totalAssignedPatients: uniquePatients.size,
      todaysAppointments: rows.filter((r) => String(r.appointment_date).slice(0, 10) === todayStr).length,
      pendingIntakeForms: rows.filter((r) => r.intake_status !== "submitted").length,
      briefsAwaitingApproval: rows.filter(
        (r) => r.intake_status === "submitted" && r.brief_status !== "approved"
      ).length,
      casesNeedingClinicianReview: rows.filter(
        (r) =>
          !r.reviewed_by_doctor &&
          (r.review_status === "needs_clinician_review" ||
            r.review_status === "urgent_attention_indicated")
      ).length,
    };

    const reviewBreakdown = [
      {
        name: "Routine Review",
        value: rows.filter((r) => r.review_status === "routine_review").length,
      },
      {
        name: "Needs Clinician Review",
        value: rows.filter((r) => r.review_status === "needs_clinician_review").length,
      },
      {
        name: "Urgent Attention",
        value: rows.filter((r) => r.review_status === "urgent_attention_indicated").length,
      },
    ];

    const intakeBreakdown = [
      { name: "Pending", value: rows.filter((r) => r.intake_status === "pending").length },
      { name: "Draft", value: rows.filter((r) => r.intake_status === "draft").length },
      { name: "Submitted", value: rows.filter((r) => r.intake_status === "submitted").length },
    ];

    let filtered = rows.map((r) => ({
      appointmentId: String(r.appointment_id),
      patientId: String(r.patient_id),
      patientCode: String(r.patient_code),
      patientName: String(r.patient_name),
      appointmentDate: String(r.appointment_date),
      departmentId: String(r.department_id),
      departmentName: String(r.department_name),
      doctorName: String(r.doctor_name),
      intakeStatus: String(r.intake_status),
      briefStatus: r.brief_status ? String(r.brief_status) : "not_generated",
      reviewStatus: String(r.review_status),
      reviewedByDoctor: Boolean(r.reviewed_by_doctor),
      activeFlagCount: Number(r.active_flag_count || 0),
    }));

    if (search) {
      filtered = filtered.filter(
        (item) =>
          item.patientName.toLowerCase().includes(search) ||
          item.patientCode.toLowerCase().includes(search) ||
          item.departmentName.toLowerCase().includes(search)
      );
    }
    if (departmentId) filtered = filtered.filter((item) => item.departmentId === departmentId);
    if (intakeStatus) filtered = filtered.filter((item) => item.intakeStatus === intakeStatus);
    if (briefStatus) filtered = filtered.filter((item) => item.briefStatus === briefStatus);
    if (reviewStatus) filtered = filtered.filter((item) => item.reviewStatus === reviewStatus);

    filtered.sort((a, b) => {
      const mul = sortDir === "asc" ? 1 : -1;
      if (sortBy === "patient_name") return a.patientName.localeCompare(b.patientName) * mul;
      if (sortBy === "review_status") return a.reviewStatus.localeCompare(b.reviewStatus) * mul;
      if (sortBy === "intake_status") return a.intakeStatus.localeCompare(b.intakeStatus) * mul;
      return a.appointmentDate.localeCompare(b.appointmentDate) * mul;
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const offset = (page - 1) * pageSize;
    const items = filtered.slice(offset, offset + pageSize);

    res.json({
      stats,
      analytics: { reviewBreakdown, intakeBreakdown },
      pagination: { page, pageSize, totalCount, totalPages },
      items,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/patients/:appointmentId", async (req, res, next) => {
  try {
    const appt = await getAuthorizedAppointment(req, String(req.params.appointmentId));

    const intake = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM intake_forms WHERE appointment_id = $1`,
      [appt.id]
    );

    let medicalHistory = null;
    let medications: Array<Record<string, unknown>> = [];
    let allergies: Array<Record<string, unknown>> = [];
    let consent = null;

    if (intake) {
      const mh = await req.db.queryOne<Record<string, unknown>>(
        `SELECT * FROM medical_histories WHERE intake_form_id = $1`,
        [intake.id]
      );
      if (mh) {
        medicalHistory = {
          diagnosedConditions: safeJsonParse<string[]>(mh.diagnosed_conditions, []),
          previousHospitalizations: safeJsonParse<string[]>(mh.previous_hospitalizations, []),
          previousSurgeries: safeJsonParse<string[]>(mh.previous_surgeries, []),
          familyMedicalHistory: mh.family_medical_history || "",
          unknownStatus: safeJsonParse<Record<string, string>>(mh.unknown_status, {}),
        };
      }

      const medRows = await req.db.query<Record<string, unknown>>(
        `SELECT * FROM medications WHERE intake_form_id = $1 ORDER BY created_at ASC`,
        [intake.id]
      );
      medications = medRows.map((m) => ({
        id: m.id,
        medicationName: m.medication_name,
        dosage: m.dosage || "",
        frequency: m.frequency || "",
        reason: m.reason || "",
        adherence: m.adherence || "",
        sideEffects: m.side_effects || "",
        isUnknown: Boolean(m.is_unknown),
      }));

      const allergyRows = await req.db.query<Record<string, unknown>>(
        `SELECT * FROM allergies WHERE intake_form_id = $1 ORDER BY created_at ASC`,
        [intake.id]
      );
      allergies = allergyRows.map((a) => ({
        id: a.id,
        allergen: a.allergen,
        allergyType: a.allergy_type || "",
        reaction: a.reaction || "",
        allergyStatus: a.allergy_status,
      }));

      consent = await req.db.queryOne<Record<string, unknown>>(
        `SELECT consent_type, consent_version, consent_given, consented_at FROM consents WHERE intake_form_id = $1 ORDER BY consented_at DESC LIMIT 1`,
        [intake.id]
      );
    }

    const flags = await req.db.query<Record<string, unknown>>(
      `SELECT * FROM triage_flags WHERE appointment_id = $1 ORDER BY created_at ASC`,
      [appt.id]
    );

    const briefs = await req.db.query<Record<string, unknown>>(
      `SELECT * FROM patient_briefs WHERE appointment_id = $1 ORDER BY version DESC`,
      [appt.id]
    );

    res.json({
      patient: {
        id: appt.patient_id,
        patientCode: appt.patient_code,
        fullName: appt.patient_name,
        dateOfBirth: appt.date_of_birth,
        gender: appt.gender,
        phone: appt.phone,
        email: appt.email,
      },
      appointment: {
        id: appt.id,
        appointmentDate: appt.appointment_date,
        status: appt.status,
        intakeStatus: appt.intake_status,
        reviewStatus: appt.review_status,
        reviewedByDoctor: Boolean(appt.reviewed_by_doctor),
        reviewedAt: appt.reviewed_at,
        departmentId: appt.department_id,
        departmentName: appt.department_name,
        doctorId: appt.doctor_id,
        doctorName: appt.doctor_name,
        doctorSpecialty: appt.doctor_specialty,
      },
      intakeForm: intake
        ? {
            id: intake.id,
            schemaVersion: intake.schema_version,
            submissionStatus: intake.submission_status,
            chiefComplaint: safeJsonParse<ChiefComplaintData>(intake.chief_complaint, {
              primaryReason: "",
              mainConcern: "",
              consultationGoals: "",
            }),
            symptoms: safeJsonParse<SymptomEntry[]>(intake.symptoms, []),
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
            submittedAt: intake.submitted_at,
          }
        : null,
      medicalHistory,
      medications,
      allergies,
      consent: consent
        ? {
            consentType: consent.consent_type,
            consentVersion: consent.consent_version,
            consentGiven: Boolean(consent.consent_given),
            consentedAt: consent.consented_at,
          }
        : null,
      triageFlags: flags.map((f) => ({
        id: f.id,
        flagType: f.flag_type,
        severityStatus: f.severity_status,
        reason: f.reason,
        details: safeJsonParse(f.details, {}),
        isResolved: Boolean(f.is_resolved),
        createdAt: f.created_at,
      })),
      briefs: briefs.map((b) => ({
        id: b.id,
        version: b.version,
        status: b.status,
        providerName: b.provider_name,
        modelName: b.model_name,
        isDemoFallback: Boolean(b.is_demo_fallback),
        structuredContent: safeJsonParse(b.structured_content, {}),
        clinicianNotes: b.clinician_notes || "",
        generatedAt: b.generated_at,
        approvedAt: b.approved_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/patients/:appointmentId/brief/generate", async (req, res, next) => {
  try {
    const appt = await getAuthorizedAppointment(req, String(req.params.appointmentId));

    const intake = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM intake_forms WHERE appointment_id = $1 AND submission_status = 'submitted'`,
      [appt.id]
    );
    if (!intake) {
      throw new AppError(
        400,
        "INTAKE_NOT_SUBMITTED",
        "Cannot generate a clinical brief until the patient has submitted their intake form."
      );
    }

    const mh = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM medical_histories WHERE intake_form_id = $1`,
      [intake.id]
    );
    const medRows = await req.db.query<Record<string, unknown>>(
      `SELECT * FROM medications WHERE intake_form_id = $1`,
      [intake.id]
    );
    const allergyRows = await req.db.query<Record<string, unknown>>(
      `SELECT * FROM allergies WHERE intake_form_id = $1`,
      [intake.id]
    );
    const flags = await req.db.query<Record<string, unknown>>(
      `SELECT severity_status, reason FROM triage_flags WHERE appointment_id = $1`,
      [appt.id]
    );

    const medicalHistory: MedicalHistoryInput = mh
      ? {
          diagnosedConditions: safeJsonParse<string[]>(mh.diagnosed_conditions, []),
          previousHospitalizations: safeJsonParse<string[]>(mh.previous_hospitalizations, []),
          previousSurgeries: safeJsonParse<string[]>(mh.previous_surgeries, []),
          familyMedicalHistory: String(mh.family_medical_history || ""),
          unknownStatus: safeJsonParse(mh.unknown_status, {}),
        }
      : {
          diagnosedConditions: [],
          previousHospitalizations: [],
          previousSurgeries: [],
          familyMedicalHistory: "",
          unknownStatus: {},
        };

    const medications: MedicationInput[] = medRows.map((m) => ({
      medicationName: String(m.medication_name),
      dosage: String(m.dosage || ""),
      frequency: String(m.frequency || ""),
      reason: String(m.reason || ""),
      adherence: String(m.adherence || ""),
      sideEffects: String(m.side_effects || ""),
      isUnknown: Boolean(m.is_unknown),
    }));

    const allergies: AllergyInput[] = allergyRows.map((a) => ({
      allergen: String(a.allergen),
      allergyType: String(a.allergy_type || ""),
      reaction: String(a.reaction || ""),
      allergyStatus: a.allergy_status as AllergyInput["allergyStatus"],
    }));

    const generated = await aiBriefService.generate({
      patient: {
        patientCode: String(appt.patient_code),
        fullName: String(appt.patient_name),
        dateOfBirth: String(appt.date_of_birth),
        gender: appt.gender ? String(appt.gender) : null,
        phone: String(appt.phone),
        email: String(appt.email),
      },
      appointment: {
        id: String(appt.id),
        appointmentDate: String(appt.appointment_date),
        departmentName: String(appt.department_name),
        doctorName: String(appt.doctor_name),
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
      triageFlags: flags.map((f) => ({
        severityStatus: String(f.severity_status),
        reason: String(f.reason),
      })),
    });

    const latestVersionRow = await req.db.queryOne<{ max_ver: number | null }>(
      `SELECT MAX(version) as max_ver FROM patient_briefs WHERE appointment_id = $1`,
      [appt.id]
    );
    const nextVersion = Number(latestVersionRow?.max_ver ?? 0) + 1;
    const now = new Date().toISOString();
    const briefId = newUuid();

    await req.db.execute(
      `INSERT INTO patient_briefs (id, appointment_id, intake_form_id, doctor_id, version, status, provider_name, model_name, is_demo_fallback, structured_content, clinician_notes, generated_at, approved_at, approved_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'ai_draft', $6, $7, $8, $9, NULL, $10, NULL, NULL, $11, $12)`,
      [
        briefId,
        appt.id,
        intake.id,
        appt.doctor_id,
        nextVersion,
        generated.providerName,
        generated.modelName,
        generated.isDemoFallback ? 1 : 0,
        JSON.stringify(generated.structuredContent),
        generated.structuredContent.generatedAt,
        now,
        now,
      ]
    );

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: req.user?.role || "doctor",
      action: "AI_BRIEF_GENERATED",
      entityType: "patient_brief",
      entityId: briefId,
      details: {
        appointmentId: appt.id,
        version: nextVersion,
        provider: generated.providerName,
        isDemoFallback: generated.isDemoFallback,
      },
    });

    res.status(201).json({
      brief: {
        id: briefId,
        version: nextVersion,
        status: "ai_draft",
        providerName: generated.providerName,
        modelName: generated.modelName,
        isDemoFallback: generated.isDemoFallback,
        structuredContent: generated.structuredContent,
        clinicianNotes: "",
        generatedAt: generated.structuredContent.generatedAt,
        approvedAt: null,
      },
    });
  } catch (err) {
    next(err);
  }
});

const editBriefSchema = z.object({
  structuredContent: StructuredClinicalBriefSchema,
  clinicianNotes: z.string().optional(),
});

router.patch("/briefs/:briefId", async (req, res, next) => {
  try {
    const body = editBriefSchema.parse(req.body);
    const brief = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM patient_briefs WHERE id = $1`,
      [req.params.briefId]
    );
    if (!brief) {
      throw new AppError(404, "BRIEF_NOT_FOUND", "Clinical brief not found.");
    }
    if (req.user?.role === "doctor" && brief.doctor_id !== req.user.doctorId) {
      throw new AppError(403, "FORBIDDEN", "You cannot edit another doctor's brief.");
    }

    const now = new Date().toISOString();
    await req.db.execute(
      `UPDATE patient_briefs
       SET structured_content = $1, clinician_notes = $2, status = 'edited', updated_at = $3
       WHERE id = $4`,
      [
        JSON.stringify(body.structuredContent),
        body.clinicianNotes ?? null,
        now,
        brief.id,
      ]
    );

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: req.user?.role || "doctor",
      action: "AI_BRIEF_EDITED",
      entityType: "patient_brief",
      entityId: String(brief.id),
      details: { appointmentId: brief.appointment_id },
    });

    res.json({
      brief: {
        id: brief.id,
        version: brief.version,
        status: "edited",
        providerName: brief.provider_name,
        modelName: brief.model_name,
        isDemoFallback: Boolean(brief.is_demo_fallback),
        structuredContent: body.structuredContent,
        clinicianNotes: body.clinicianNotes ?? "",
        generatedAt: brief.generated_at,
        approvedAt: brief.approved_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/briefs/:briefId/approve", async (req, res, next) => {
  try {
    const brief = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM patient_briefs WHERE id = $1`,
      [req.params.briefId]
    );
    if (!brief) {
      throw new AppError(404, "BRIEF_NOT_FOUND", "Clinical brief not found.");
    }
    if (req.user?.role === "doctor" && brief.doctor_id !== req.user.doctorId) {
      throw new AppError(403, "FORBIDDEN", "You cannot approve another doctor's brief.");
    }

    const now = new Date().toISOString();
    const approverDoctorId = req.user?.doctorId || String(brief.doctor_id);

    await req.db.execute(
      `UPDATE patient_briefs
       SET status = 'approved', approved_at = $1, approved_by = $2, updated_at = $3
       WHERE id = $4`,
      [now, approverDoctorId, now, brief.id]
    );

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: req.user?.role || "doctor",
      action: "AI_BRIEF_APPROVED",
      entityType: "patient_brief",
      entityId: String(brief.id),
      details: { appointmentId: brief.appointment_id, approvedByDoctorId: approverDoctorId },
    });

    res.json({ status: "approved", approvedAt: now });
  } catch (err) {
    next(err);
  }
});

const reviewStatusSchema = z.object({
  reviewStatus: z.enum([
    "routine_review",
    "needs_clinician_review",
    "urgent_attention_indicated",
  ]),
  note: z.string().optional(),
  resolveFlags: z.boolean().optional(),
});

router.patch("/patients/:appointmentId/review-status", async (req, res, next) => {
  try {
    const body = reviewStatusSchema.parse(req.body);
    const appt = await getAuthorizedAppointment(req, String(req.params.appointmentId));
    const previousStatus = appt.review_status as ReviewStatus;
    const now = new Date().toISOString();

    await req.db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE appointments SET review_status = $1, updated_at = $2 WHERE id = $3`,
        [body.reviewStatus, now, appt.id]
      );

      if (body.resolveFlags) {
        await tx.execute(
          `UPDATE triage_flags SET is_resolved = 1, resolved_by = $1, updated_at = $2 WHERE appointment_id = $3`,
          [req.user?.id ?? null, now, appt.id]
        );
      }

      await recordAuditLog(tx, {
        actorUserId: req.user?.id,
        actorRole: req.user?.role || "doctor",
        action: "TRIAGE_STATUS_CHANGED",
        entityType: "appointment",
        entityId: String(appt.id),
        details: {
          previousStatus,
          newStatus: body.reviewStatus,
          note: body.note || null,
          resolveFlags: Boolean(body.resolveFlags),
        },
      });
    });

    res.json({ reviewStatus: body.reviewStatus, updatedAt: now });
  } catch (err) {
    next(err);
  }
});

router.post("/patients/:appointmentId/mark-reviewed", async (req, res, next) => {
  try {
    const appt = await getAuthorizedAppointment(req, String(req.params.appointmentId));
    const now = new Date().toISOString();

    await req.db.execute(
      `UPDATE appointments SET reviewed_by_doctor = 1, reviewed_at = $1, status = 'completed', updated_at = $2 WHERE id = $3`,
      [now, now, appt.id]
    );

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: req.user?.role || "doctor",
      action: "CASE_MARKED_REVIEWED",
      entityType: "appointment",
      entityId: String(appt.id),
      details: { patientCode: appt.patient_code },
    });

    res.json({ reviewedByDoctor: true, reviewedAt: now });
  } catch (err) {
    next(err);
  }
});

export default router;
