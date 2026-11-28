import { Router } from "express";
import { z } from "zod";
import { authenticate, requireRole } from "../middleware/auth";
import { AppError, safeJsonParse } from "../middleware/errorHandler";
import { StructuredClinicalBriefSchema } from "../services/aiBriefService";
import { recordAuditLog } from "../services/auditService";
import { generateAndPersistClinicalBrief } from "../services/clinicalBriefService";
import {
  AdditionalInfoData,
  ChiefComplaintData,
  ReviewStatus,
  SymptomEntry,
} from "../types/domain";
import { newUuid } from "../utils/crypto";

const router = Router();
router.use(authenticate, requireRole("doctor", "admin"));

async function getAuthorizedAppointment(
  req: Express.Request,
  appointmentId: string
): Promise<Record<string, unknown>> {
  const appointment = await req.db.findOne<Record<string, unknown>>("appointments", {
    id: appointmentId,
  });

  if (!appointment) {
    throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment record not found.");
  }
  const [patient, doctor, department] = await Promise.all([
    req.db.findOne<Record<string, unknown>>("patients", { id: appointment.patient_id }),
    req.db.findOne<Record<string, unknown>>("doctors", { id: appointment.doctor_id }),
    req.db.findOne<Record<string, unknown>>("departments", { id: appointment.department_id }),
  ]);
  if (!patient || !doctor || !department) {
    throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment record not found.");
  }
  const appt: Record<string, unknown> = {
    ...appointment,
    patient_code: patient.patient_code,
    patient_name: patient.full_name,
    date_of_birth: patient.date_of_birth,
    gender: patient.gender,
    phone: patient.phone,
    email: patient.email,
    doctor_name: doctor.full_name,
    doctor_specialty: doctor.specialty,
    department_name: department.name,
  };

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

    const appointments = await req.db.find<Record<string, unknown>>(
      "appointments",
      isDoctor ? { doctor_id: doctorId } : {},
      { sort: { appointment_date: -1 } }
    );
    const [patients, departments, doctors, briefs, flags] = await Promise.all([
      req.db.find<Record<string, unknown>>("patients"),
      req.db.find<Record<string, unknown>>("departments"),
      req.db.find<Record<string, unknown>>("doctors"),
      req.db.find<Record<string, unknown>>("patient_briefs"),
      req.db.find<Record<string, unknown>>("triage_flags", { is_resolved: false }),
    ]);
    const patientById = new Map(patients.map((item) => [item.id, item]));
    const departmentById = new Map(departments.map((item) => [item.id, item]));
    const doctorById = new Map(doctors.map((item) => [item.id, item]));
    const latestBriefByAppointment = new Map<string, Record<string, unknown>>();
    for (const brief of briefs.sort((a, b) => Number(b.version) - Number(a.version))) {
      if (!latestBriefByAppointment.has(String(brief.appointment_id))) {
        latestBriefByAppointment.set(String(brief.appointment_id), brief);
      }
    }
    const flagCounts = new Map<string, number>();
    for (const flag of flags) {
      const key = String(flag.appointment_id);
      flagCounts.set(key, (flagCounts.get(key) ?? 0) + 1);
    }
    const rows = appointments.flatMap((appointment) => {
      const patient = patientById.get(String(appointment.patient_id));
      const department = departmentById.get(String(appointment.department_id));
      const doctor = doctorById.get(String(appointment.doctor_id));
      if (!patient || !department || !doctor) return [];
      return [{
        appointment_id: appointment.id,
        appointment_date: appointment.appointment_date,
        appointment_status: appointment.status,
        intake_status: appointment.intake_status,
        review_status: appointment.review_status,
        reviewed_by_doctor: appointment.reviewed_by_doctor,
        reviewed_at: appointment.reviewed_at,
        patient_id: patient.id,
        patient_code: patient.patient_code,
        patient_name: patient.full_name,
        date_of_birth: patient.date_of_birth,
        department_id: department.id,
        department_name: department.name,
        doctor_id: doctor.id,
        doctor_name: doctor.full_name,
        brief_status: latestBriefByAppointment.get(String(appointment.id))?.status,
        active_flag_count: flagCounts.get(String(appointment.id)) ?? 0,
      }];
    });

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

    const intake = await req.db.findOne<Record<string, unknown>>("intake_forms", {
      appointment_id: appt.id,
    });

    let medicalHistory = null;
    let medications: Array<Record<string, unknown>> = [];
    let allergies: Array<Record<string, unknown>> = [];
    let consent = null;

    if (intake) {
      const mh = await req.db.findOne<Record<string, unknown>>("medical_histories", {
        intake_form_id: intake.id,
      });
      if (mh) {
        medicalHistory = {
          diagnosedConditions: safeJsonParse<string[]>(mh.diagnosed_conditions, []),
          previousHospitalizations: safeJsonParse<string[]>(mh.previous_hospitalizations, []),
          previousSurgeries: safeJsonParse<string[]>(mh.previous_surgeries, []),
          familyMedicalHistory: mh.family_medical_history || "",
          unknownStatus: safeJsonParse<Record<string, string>>(mh.unknown_status, {}),
        };
      }

      const medRows = await req.db.find<Record<string, unknown>>(
        "medications",
        { intake_form_id: intake.id },
        { sort: { created_at: 1 } }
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

      const allergyRows = await req.db.find<Record<string, unknown>>(
        "allergies",
        { intake_form_id: intake.id },
        { sort: { created_at: 1 } }
      );
      allergies = allergyRows.map((a) => ({
        id: a.id,
        allergen: a.allergen,
        allergyType: a.allergy_type || "",
        reaction: a.reaction || "",
        allergyStatus: a.allergy_status,
      }));

      consent =
        (
          await req.db.find<Record<string, unknown>>(
            "consents",
            { intake_form_id: intake.id },
            { sort: { consented_at: -1 }, limit: 1 }
          )
        )[0] ?? null;
    }

    const flags = await req.db.find<Record<string, unknown>>(
      "triage_flags",
      { appointment_id: appt.id },
      { sort: { created_at: 1 } }
    );

    const briefs = await req.db.find<Record<string, unknown>>(
      "patient_briefs",
      { appointment_id: appt.id },
      { sort: { version: -1 } }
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
    const brief = await generateAndPersistClinicalBrief(req.db, String(appt.id), {
      userId: req.user?.id,
      role: req.user?.role || "doctor",
    });
    res.status(201).json({
      brief,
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
    const brief = await req.db.findOne<Record<string, unknown>>("patient_briefs", {
      id: req.params.briefId,
    });
    if (!brief) {
      throw new AppError(404, "BRIEF_NOT_FOUND", "Clinical brief not found.");
    }
    if (req.user?.role === "doctor" && brief.doctor_id !== req.user.doctorId) {
      throw new AppError(403, "FORBIDDEN", "You cannot edit another doctor's brief.");
    }

    const now = new Date().toISOString();
    await req.db.updateOne(
      "patient_briefs",
      { id: brief.id },
      {
        structured_content: body.structuredContent,
        clinician_notes: body.clinicianNotes ?? null,
        status: "edited",
        updated_at: now,
      }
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
    const brief = await req.db.findOne<Record<string, unknown>>("patient_briefs", {
      id: req.params.briefId,
    });
    if (!brief) {
      throw new AppError(404, "BRIEF_NOT_FOUND", "Clinical brief not found.");
    }
    if (req.user?.role === "doctor" && brief.doctor_id !== req.user.doctorId) {
      throw new AppError(403, "FORBIDDEN", "You cannot approve another doctor's brief.");
    }

    const now = new Date().toISOString();
    const approverDoctorId = req.user?.doctorId || String(brief.doctor_id);

    await req.db.updateOne(
      "patient_briefs",
      { id: brief.id },
      {
        status: "approved",
        approved_at: now,
        approved_by: approverDoctorId,
        updated_at: now,
      }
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
      await tx.updateOne(
        "appointments",
        { id: appt.id },
        { review_status: body.reviewStatus, updated_at: now }
      );

      if (body.resolveFlags) {
        await tx.updateMany(
          "triage_flags",
          { appointment_id: appt.id },
          { is_resolved: true, resolved_by: req.user?.id ?? null, updated_at: now }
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

    await req.db.updateOne(
      "appointments",
      { id: appt.id },
      { reviewed_by_doctor: true, reviewed_at: now, status: "completed", updated_at: now }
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
