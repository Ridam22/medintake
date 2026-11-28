import { Router } from "express";
import { z } from "zod";
import { authenticate, requireRole } from "../middleware/auth";
import { AppError, safeJsonParse } from "../middleware/errorHandler";
import { recordAuditLog } from "../services/auditService";
import { hashPassword, newUuid } from "../utils/crypto";

const router = Router();
router.use(authenticate, requireRole("admin"));

router.get("/overview", async (req, res, next) => {
  try {
    const [totalPatients, totalDoctors, totalAppointments, pendingSubmissions, approvedBriefs] =
      await Promise.all([
        req.db.count("patients"),
        req.db.count("doctors", { is_active: true }),
        req.db.count("appointments"),
        req.db.count("appointments", { intake_status: { $ne: "submitted" } }),
        req.db.count("patient_briefs", { status: "approved" }),
      ]);

    const [recentLogs, users, departments, appointments] = await Promise.all([
      req.db.find<Record<string, unknown>>("audit_logs", {}, { sort: { created_at: -1 }, limit: 15 }),
      req.db.find<Record<string, unknown>>("users"),
      req.db.find<Record<string, unknown>>("departments", {}, { sort: { name: 1 } }),
      req.db.find<Record<string, unknown>>("appointments"),
    ]);
    const userById = new Map(users.map((user) => [String(user.id), user]));
    const departmentCounts = departments.map((department) => ({
      name: department.name,
      appointment_count: appointments.filter(
        (appointment) => appointment.department_id === department.id
      ).length,
    }));

    res.json({
      stats: {
        totalPatients,
        totalDoctors,
        totalAppointments,
        pendingSubmissions,
        approvedBriefs,
      },
      departmentCounts: departmentCounts.map((d) => ({
        name: String(d.name),
        appointments: Number(d.appointment_count ?? 0),
      })),
      recentActivity: recentLogs.map((l) => {
        const actor = userById.get(String(l.actor_user_id));
        return {
        id: l.id,
        actorName: actor?.full_name || "System / Patient",
        actorRole: l.actor_role,
        action: l.action,
        entityType: l.entity_type,
        entityId: l.entity_id,
        details: safeJsonParse(l.details, {}),
        createdAt: l.created_at,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

// Doctors Management
router.get("/doctors", async (req, res, next) => {
  try {
    const [doctors, departments] = await Promise.all([
      req.db.find<Record<string, unknown>>("doctors", {}, { sort: { created_at: -1 } }),
      req.db.find<Record<string, unknown>>("departments"),
    ]);
    const departmentById = new Map(departments.map((department) => [department.id, department]));
    const rows: Array<Record<string, unknown>> = doctors.flatMap((doctor) => {
      const department = departmentById.get(doctor.department_id);
      return department ? [{ ...doctor, department_name: department.name }] : [];
    });
    res.json({
      doctors: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        departmentId: r.department_id,
        departmentName: r.department_name,
        fullName: r.full_name,
        email: r.email,
        specialty: r.specialty,
        licenseNumber: r.license_number,
        phone: r.phone || "",
        isActive: Boolean(r.is_active),
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

const createDoctorSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  departmentId: z.string().uuid(),
  specialty: z.string().min(2),
  licenseNumber: z.string().min(3),
  phone: z.string().optional(),
});

router.post("/doctors", async (req, res, next) => {
  try {
    const body = createDoctorSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();

    const existing = await req.db.findOne("users", { email });
    if (existing) {
      throw new AppError(409, "EMAIL_EXISTS", "A user with this email already exists.");
    }
    if (!(await req.db.findOne("departments", { id: body.departmentId }))) {
      throw new AppError(400, "INVALID_DEPARTMENT", "Please select a valid department.");
    }

    const now = new Date().toISOString();
    const userId = newUuid();
    const doctorId = newUuid();

    await req.db.transaction(async (tx) => {
      await tx.insertOne("users", {
        id: userId,
        email,
        password_hash: await hashPassword(body.password),
        full_name: body.fullName.trim(),
        role: "doctor",
        admin_scope: null,
        is_active: true,
        created_at: now,
        updated_at: now,
      });
      await tx.insertOne("doctors", {
        id: doctorId,
        user_id: userId,
        department_id: body.departmentId,
        full_name: body.fullName.trim(),
        email,
        specialty: body.specialty.trim(),
        license_number: body.licenseNumber.trim(),
        license_number_normalized: body.licenseNumber.trim().toLowerCase(),
        phone: body.phone?.trim() || null,
        is_active: true,
        created_at: now,
        updated_at: now,
      });

      await recordAuditLog(tx, {
        actorUserId: req.user?.id,
        actorRole: "admin",
        action: "DOCTOR_CREATED",
        entityType: "doctor",
        entityId: doctorId,
        details: { fullName: body.fullName, email, licenseNumber: body.licenseNumber },
      });
    });

    res.status(201).json({ id: doctorId, userId });
  } catch (err) {
    next(err);
  }
});

const updateDoctorSchema = z.object({
  fullName: z.string().min(2).optional(),
  departmentId: z.string().uuid().optional(),
  specialty: z.string().min(2).optional(),
  licenseNumber: z.string().min(3).optional(),
  phone: z.string().optional(),
  isActive: z.boolean().optional(),
});

router.patch("/doctors/:id", async (req, res, next) => {
  try {
    const body = updateDoctorSchema.parse(req.body);
    const existing = await req.db.findOne<Record<string, unknown>>("doctors", {
      id: req.params.id,
    });
    if (!existing) {
      throw new AppError(404, "DOCTOR_NOT_FOUND", "Doctor not found.");
    }
    if (
      body.departmentId &&
      !(await req.db.findOne("departments", { id: body.departmentId }))
    ) {
      throw new AppError(400, "INVALID_DEPARTMENT", "Please select a valid department.");
    }

    const now = new Date().toISOString();
    const isActive = body.isActive !== undefined ? body.isActive : Boolean(existing.is_active);

    await req.db.transaction(async (tx) => {
      const doctorUpdates = {
        full_name: body.fullName?.trim() ?? existing.full_name,
        department_id: body.departmentId ?? existing.department_id,
        specialty: body.specialty?.trim() ?? existing.specialty,
        license_number: body.licenseNumber?.trim() ?? existing.license_number,
        license_number_normalized: (
          body.licenseNumber?.trim() ?? String(existing.license_number)
        ).toLowerCase(),
        phone: body.phone !== undefined ? body.phone.trim() : existing.phone,
        is_active: isActive,
        updated_at: now,
      };
      await tx.updateOne("doctors", { id: existing.id }, doctorUpdates);
      await tx.updateOne("users", { id: existing.user_id }, {
        full_name: doctorUpdates.full_name,
        is_active: isActive,
        updated_at: now,
      });
      await recordAuditLog(tx, {
        actorUserId: req.user?.id,
        actorRole: "admin",
        action: isActive ? "DOCTOR_UPDATED" : "DOCTOR_DEACTIVATED",
        entityType: "doctor",
        entityId: String(existing.id),
        details: body,
      });
    });

    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});

// Patients list
router.get("/patients", async (req, res, next) => {
  try {
    const [patients, appointments] = await Promise.all([
      req.db.find<Record<string, unknown>>("patients", {}, { sort: { created_at: -1 } }),
      req.db.find<Record<string, unknown>>("appointments"),
    ]);
    const rows: Array<Record<string, unknown>> = patients.map((patient) => ({
      ...patient,
      appointment_count: appointments.filter(
        (appointment) => appointment.patient_id === patient.id
      ).length,
    }));
    res.json({
      patients: rows.map((p) => ({
        id: p.id,
        patientCode: p.patient_code,
        fullName: p.full_name,
        dateOfBirth: p.date_of_birth,
        gender: p.gender || "Not specified",
        phone: p.phone,
        email: p.email,
        appointmentCount: Number(p.appointment_count ?? 0),
        createdAt: p.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Appointments management
router.get("/appointments", async (req, res, next) => {
  try {
    const [appointments, patients, doctors, departments] = await Promise.all([
      req.db.find<Record<string, unknown>>("appointments", {}, { sort: { appointment_date: -1 } }),
      req.db.find<Record<string, unknown>>("patients"),
      req.db.find<Record<string, unknown>>("doctors"),
      req.db.find<Record<string, unknown>>("departments"),
    ]);
    const patientById = new Map(patients.map((patient) => [patient.id, patient]));
    const doctorById = new Map(doctors.map((doctor) => [doctor.id, doctor]));
    const departmentById = new Map(departments.map((department) => [department.id, department]));
    const rows: Array<Record<string, unknown>> = appointments.flatMap((appointment) => {
      const patient = patientById.get(appointment.patient_id);
      const doctor = doctorById.get(appointment.doctor_id);
      const department = departmentById.get(appointment.department_id);
      return patient && doctor && department ? [{
        ...appointment,
        patient_name: patient.full_name,
        patient_code: patient.patient_code,
        doctor_name: doctor.full_name,
        department_name: department.name,
      }] : [];
    });
    res.json({
      appointments: rows.map((a) => ({
        id: a.id,
        patientId: a.patient_id,
        patientCode: a.patient_code,
        patientName: a.patient_name,
        doctorId: a.doctor_id,
        doctorName: a.doctor_name,
        departmentId: a.department_id,
        departmentName: a.department_name,
        appointmentDate: a.appointment_date,
        status: a.status,
        intakeStatus: a.intake_status,
        reviewStatus: a.review_status,
        reviewedByDoctor: Boolean(a.reviewed_by_doctor),
      })),
    });
  } catch (err) {
    next(err);
  }
});

const createAppointmentSchema = z.object({
  patientId: z.string().uuid(),
  doctorId: z.string().uuid(),
  departmentId: z.string().uuid(),
  appointmentDate: z.string().min(4),
});

router.post("/appointments", async (req, res, next) => {
  try {
    const body = createAppointmentSchema.parse(req.body);
    const [patient, doctor, department] = await Promise.all([
      req.db.findOne("patients", { id: body.patientId }),
      req.db.findOne("doctors", { id: body.doctorId }),
      req.db.findOne("departments", { id: body.departmentId }),
    ]);
    if (!patient || !doctor || !department) {
      throw new AppError(
        400,
        "INVALID_APPOINTMENT_REFERENCE",
        "Select an existing patient, doctor, and department."
      );
    }
    const id = newUuid();
    const now = new Date().toISOString();

    await req.db.insertOne("appointments", {
      id,
      patient_id: body.patientId,
      doctor_id: body.doctorId,
      department_id: body.departmentId,
      appointment_date: body.appointmentDate,
      status: "scheduled",
      intake_status: "pending",
      review_status: "routine_review",
      reviewed_by_doctor: false,
      reviewed_at: null,
      created_at: now,
      updated_at: now,
    });

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: "admin",
      action: "APPOINTMENT_CREATED",
      entityType: "appointment",
      entityId: id,
      details: body,
    });

    res.status(201).json({ id });
  } catch (err) {
    next(err);
  }
});

const updateAppointmentSchema = z.object({
  doctorId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  appointmentDate: z.string().min(4).optional(),
  status: z.enum(["scheduled", "checked_in", "completed", "cancelled"]).optional(),
});

router.patch("/appointments/:id", async (req, res, next) => {
  try {
    const body = updateAppointmentSchema.parse(req.body);
    const existing = await req.db.findOne<Record<string, unknown>>("appointments", {
      id: req.params.id,
    });
    if (!existing) {
      throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment not found.");
    }
    const [patient, doctor, department] = await Promise.all([
      req.db.findOne("patients", { id: existing.patient_id }),
      req.db.findOne("doctors", { id: body.doctorId ?? existing.doctor_id }),
      req.db.findOne("departments", { id: body.departmentId ?? existing.department_id }),
    ]);
    if (!patient || !doctor || !department) {
      throw new AppError(
        400,
        "INVALID_APPOINTMENT_REFERENCE",
        "Select an existing patient, doctor, and department."
      );
    }
    const now = new Date().toISOString();

    await req.db.updateOne("appointments", { id: existing.id }, {
      doctor_id: body.doctorId ?? existing.doctor_id,
      department_id: body.departmentId ?? existing.department_id,
      appointment_date: body.appointmentDate ?? existing.appointment_date,
      status: body.status ?? existing.status,
      updated_at: now,
    });

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: "admin",
      action: "APPOINTMENT_UPDATED",
      entityType: "appointment",
      entityId: String(existing.id),
      details: body,
    });

    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});

// Departments management
router.get("/departments", async (req, res, next) => {
  try {
    const rows = await req.db.find("departments", {}, { sort: { name: 1 } });
    res.json({
      departments: rows.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        description: d.description || "",
        isActive: Boolean(d.is_active),
      })),
    });
  } catch (err) {
    next(err);
  }
});

const departmentSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2).max(16),
  description: z.string().optional(),
  isActive: z.boolean().optional(),
});

router.post("/departments", async (req, res, next) => {
  try {
    const body = departmentSchema.parse(req.body);
    const id = newUuid();
    const now = new Date().toISOString();
    await req.db.insertOne("departments", {
      id,
      name: body.name.trim(),
      code: body.code.trim().toUpperCase(),
      description: body.description?.trim() || null,
      is_active: true,
      created_at: now,
      updated_at: now,
    });
    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: "admin",
      action: "DEPARTMENT_CREATED",
      entityType: "department",
      entityId: id,
      details: body,
    });
    res.status(201).json({ id });
  } catch (err) {
    next(err);
  }
});

router.patch("/departments/:id", async (req, res, next) => {
  try {
    const body = departmentSchema.partial().parse(req.body);
    const existing = await req.db.findOne<Record<string, unknown>>("departments", {
      id: req.params.id,
    });
    if (!existing) throw new AppError(404, "DEPARTMENT_NOT_FOUND", "Department not found.");
    const now = new Date().toISOString();
    const isActive = body.isActive !== undefined ? body.isActive : Boolean(existing.is_active);
    await req.db.updateOne("departments", { id: existing.id }, {
      name: body.name?.trim() ?? existing.name,
      code: body.code?.trim().toUpperCase() ?? existing.code,
      description: body.description !== undefined ? body.description.trim() : existing.description,
      is_active: isActive,
      updated_at: now,
    });
    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: "admin",
      action: "DEPARTMENT_UPDATED",
      entityType: "department",
      entityId: String(existing.id),
      details: body,
    });
    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});

// Questionnaire Configuration
router.get("/questionnaires", async (req, res, next) => {
  try {
    const rows = await req.db.find<Record<string, unknown>>(
      "questionnaire_configs",
      {},
      { sort: { updated_at: -1 } }
    );
    res.json({
      questionnaires: rows.map((q) => ({
        id: q.id,
        departmentId: q.department_id,
        version: q.version,
        title: q.title,
        stepsConfig: safeJsonParse(q.steps_config, []),
        isActive: Boolean(q.is_active),
        updatedAt: q.updated_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

const questionnaireUpdateSchema = z.object({
  title: z.string().min(2),
  stepsConfig: z.array(
    z.object({
      stepNumber: z.number().int(),
      key: z.string(),
      title: z.string(),
      description: z.string(),
      requiredFields: z.array(z.string()),
      conditionalPrompt: z.string().optional(),
      enabled: z.boolean(),
    })
  ),
});

router.put("/questionnaires/:id", async (req, res, next) => {
  try {
    const body = questionnaireUpdateSchema.parse(req.body);
    const existing = await req.db.findOne<Record<string, unknown>>("questionnaire_configs", {
      id: req.params.id,
    });
    if (!existing) throw new AppError(404, "QUESTIONNAIRE_NOT_FOUND", "Questionnaire configuration not found.");
    const now = new Date().toISOString();
    const nextVersion = Number(existing.version) + 1;

    await req.db.updateOne("questionnaire_configs", { id: existing.id }, {
      title: body.title.trim(),
      steps_config: body.stepsConfig,
      version: nextVersion,
      updated_at: now,
    });
    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: "admin",
      action: "QUESTIONNAIRE_UPDATED",
      entityType: "questionnaire_config",
      entityId: String(existing.id),
      details: { version: nextVersion, title: body.title },
    });
    res.json({ updated: true, version: nextVersion });
  } catch (err) {
    next(err);
  }
});

// Triage Rules Management (Clinician-approved rules)
router.get("/triage-rules", async (req, res, next) => {
  try {
    const rows = await req.db.find<Record<string, unknown>>(
      "triage_rules",
      {},
      { sort: { created_at: -1 } }
    );
    res.json({
      rules: rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        departmentId: r.department_id,
        matchField: r.match_field,
        matchOperator: r.match_operator,
        matchValue: safeJsonParse(r.match_value, r.match_value),
        severityStatus: r.severity_status,
        flagReasonTemplate: r.flag_reason_template,
        approvedBy: r.approved_by,
        isActive: Boolean(r.is_active),
      })),
    });
  } catch (err) {
    next(err);
  }
});

const triageRuleSchema = z.object({
  name: z.string().min(3),
  description: z.string().min(3),
  departmentId: z.string().uuid().nullable().optional(),
  matchField: z.enum(["symptoms.severity", "symptoms.text", "medications.side_effects"]),
  matchOperator: z.enum(["contains_any", "gte"]),
  matchValue: z.union([z.number(), z.array(z.string().min(1))]),
  severityStatus: z.enum(["routine_review", "needs_clinician_review", "urgent_attention_indicated"]),
  flagReasonTemplate: z.string().min(3),
  approvedBy: z.string().min(3, "Approving clinician name is required"),
  isActive: z.boolean().optional().default(true),
});

router.post("/triage-rules", async (req, res, next) => {
  try {
    const body = triageRuleSchema.parse(req.body);
    if (
      body.departmentId &&
      !(await req.db.findOne("departments", { id: body.departmentId }))
    ) {
      throw new AppError(400, "INVALID_DEPARTMENT", "Please select a valid department.");
    }
    const id = newUuid();
    const now = new Date().toISOString();

    await req.db.insertOne("triage_rules", {
      id,
      name: body.name.trim(),
      description: body.description.trim(),
      department_id: body.departmentId ?? null,
      match_field: body.matchField,
      match_operator: body.matchOperator,
      match_value: body.matchValue,
      severity_status: body.severityStatus,
      flag_reason_template: body.flagReasonTemplate.trim(),
      approved_by: body.approvedBy.trim(),
      is_active: body.isActive,
      created_at: now,
      updated_at: now,
    });

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: "admin",
      action: "TRIAGE_RULE_CREATED",
      entityType: "triage_rule",
      entityId: id,
      details: { name: body.name, approvedBy: body.approvedBy, severityStatus: body.severityStatus },
    });

    res.status(201).json({ id });
  } catch (err) {
    next(err);
  }
});

router.patch("/triage-rules/:id", async (req, res, next) => {
  try {
    const body = triageRuleSchema.partial().parse(req.body);
    const existing = await req.db.findOne<Record<string, unknown>>("triage_rules", {
      id: req.params.id,
    });
    if (!existing) throw new AppError(404, "RULE_NOT_FOUND", "Triage rule not found.");
    if (
      body.departmentId &&
      !(await req.db.findOne("departments", { id: body.departmentId }))
    ) {
      throw new AppError(400, "INVALID_DEPARTMENT", "Please select a valid department.");
    }
    const now = new Date().toISOString();
    const isActive = body.isActive !== undefined ? body.isActive : Boolean(existing.is_active);

    await req.db.updateOne("triage_rules", { id: existing.id }, {
      name: body.name?.trim() ?? existing.name,
      description: body.description?.trim() ?? existing.description,
      severity_status: body.severityStatus ?? existing.severity_status,
      flag_reason_template: body.flagReasonTemplate?.trim() ?? existing.flag_reason_template,
      approved_by: body.approvedBy?.trim() ?? existing.approved_by,
      is_active: isActive,
      updated_at: now,
    });

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: "admin",
      action: "TRIAGE_RULE_UPDATED",
      entityType: "triage_rule",
      entityId: String(existing.id),
      details: body,
    });

    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});

// User roles & Audit logs
router.get("/users", async (req, res, next) => {
  try {
    const rows = await req.db.find<Record<string, unknown>>(
      "users",
      {},
      { sort: { created_at: -1 } }
    );
    res.json({
      users: rows.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        adminScope: u.admin_scope,
        isActive: Boolean(u.is_active),
        createdAt: u.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

const roleUpdateSchema = z.object({
  role: z.enum(["patient", "doctor", "admin"]).optional(),
  adminScope: z.enum(["super_admin", "operations_admin", "clinical_admin"]).nullable().optional(),
  isActive: z.boolean().optional(),
});

router.patch("/users/:id/role", async (req, res, next) => {
  try {
    const body = roleUpdateSchema.parse(req.body);
    const existing = await req.db.findOne<Record<string, unknown>>("users", {
      id: req.params.id,
    });
    if (!existing) throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    const now = new Date().toISOString();
    const nextRole = body.role ?? existing.role;
    const nextActive = body.isActive !== undefined ? body.isActive : Boolean(existing.is_active);
    const nextScope =
      nextRole === "admin" ? (body.adminScope ?? existing.admin_scope ?? "operations_admin") : null;

    await req.db.updateOne("users", { id: existing.id }, {
      role: nextRole,
      admin_scope: nextScope,
      is_active: nextActive,
      updated_at: now,
    });

    await recordAuditLog(req.db, {
      actorUserId: req.user?.id,
      actorRole: "admin",
      action: "USER_ROLE_UPDATED",
      entityType: "user",
      entityId: String(existing.id),
      details: { previousRole: existing.role, newRole: nextRole, adminScope: nextScope, isActive: nextActive },
    });

    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});

router.get("/audit-logs", async (req, res, next) => {
  try {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit || 50)));
    const [logs, users] = await Promise.all([
      req.db.find<Record<string, unknown>>(
        "audit_logs",
        {},
        { sort: { created_at: -1 }, limit }
      ),
      req.db.find<Record<string, unknown>>("users"),
    ]);
    const userById = new Map(users.map((user) => [String(user.id), user]));
    const rows: Array<Record<string, unknown>> = logs.map((log) => ({
      ...log,
      actor_name: userById.get(String(log.actor_user_id))?.full_name,
      actor_email: userById.get(String(log.actor_user_id))?.email,
    }));
    res.json({
      logs: rows.map((l) => ({
        id: l.id,
        actorUserId: l.actor_user_id,
        actorName: l.actor_name || "System / Guest Patient",
        actorEmail: l.actor_email || null,
        actorRole: l.actor_role,
        action: l.action,
        entityType: l.entity_type,
        entityId: l.entity_id,
        details: safeJsonParse(l.details, {}),
        createdAt: l.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
