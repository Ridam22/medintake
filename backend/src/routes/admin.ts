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
    const [patientsCount, doctorsCount, apptsCount, pendingCount, approvedBriefsCount] =
      await Promise.all([
        req.db.queryOne<{ c: number | string }>(`SELECT COUNT(*) as c FROM patients`),
        req.db.queryOne<{ c: number | string }>(`SELECT COUNT(*) as c FROM doctors WHERE is_active = 1`),
        req.db.queryOne<{ c: number | string }>(`SELECT COUNT(*) as c FROM appointments`),
        req.db.queryOne<{ c: number | string }>(
          `SELECT COUNT(*) as c FROM appointments WHERE intake_status != 'submitted'`
        ),
        req.db.queryOne<{ c: number | string }>(
          `SELECT COUNT(*) as c FROM patient_briefs WHERE status = 'approved'`
        ),
      ]);

    const recentLogs = await req.db.query<Record<string, unknown>>(
      `SELECT l.*, u.full_name as actor_name, u.email as actor_email
       FROM audit_logs l
       LEFT JOIN users u ON u.id = l.actor_user_id
       ORDER BY l.created_at DESC
       LIMIT 15`
    );

    const departmentCounts = await req.db.query<Record<string, unknown>>(
      `SELECT dep.name, COUNT(a.id) as appointment_count
       FROM departments dep
       LEFT JOIN appointments a ON a.department_id = dep.id
       GROUP BY dep.id, dep.name
       ORDER BY dep.name ASC`
    );

    res.json({
      stats: {
        totalPatients: Number(patientsCount?.c ?? 0),
        totalDoctors: Number(doctorsCount?.c ?? 0),
        totalAppointments: Number(apptsCount?.c ?? 0),
        pendingSubmissions: Number(pendingCount?.c ?? 0),
        approvedBriefs: Number(approvedBriefsCount?.c ?? 0),
      },
      departmentCounts: departmentCounts.map((d) => ({
        name: String(d.name),
        appointments: Number(d.appointment_count ?? 0),
      })),
      recentActivity: recentLogs.map((l) => ({
        id: l.id,
        actorName: l.actor_name || "System / Patient",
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

// Doctors Management
router.get("/doctors", async (req, res, next) => {
  try {
    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT d.*, dep.name as department_name
       FROM doctors d
       JOIN departments dep ON dep.id = d.department_id
       ORDER BY d.created_at DESC`
    );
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
  password: z.string().min(8).default("DoctorDemo@2026"),
  departmentId: z.string().uuid(),
  specialty: z.string().min(2),
  licenseNumber: z.string().min(3),
  phone: z.string().optional(),
});

router.post("/doctors", async (req, res, next) => {
  try {
    const body = createDoctorSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();

    const existing = await req.db.queryOne(`SELECT id FROM users WHERE LOWER(email) = $1`, [email]);
    if (existing) {
      throw new AppError(409, "EMAIL_EXISTS", "A user with this email already exists.");
    }

    const now = new Date().toISOString();
    const userId = newUuid();
    const doctorId = newUuid();

    await req.db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, auth_user_id, email, password_hash, full_name, role, admin_scope, is_active, created_at, updated_at)
         VALUES ($1, NULL, $2, $3, $4, 'doctor', NULL, 1, $5, $6)`,
        [userId, email, hashPassword(body.password), body.fullName.trim(), now, now]
      );
      await tx.execute(
        `INSERT INTO doctors (id, user_id, department_id, full_name, email, specialty, license_number, phone, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9, $10)`,
        [
          doctorId,
          userId,
          body.departmentId,
          body.fullName.trim(),
          email,
          body.specialty.trim(),
          body.licenseNumber.trim(),
          body.phone?.trim() || null,
          now,
          now,
        ]
      );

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
    const existing = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM doctors WHERE id = $1`,
      [req.params.id]
    );
    if (!existing) {
      throw new AppError(404, "DOCTOR_NOT_FOUND", "Doctor not found.");
    }

    const now = new Date().toISOString();
    const isActive = body.isActive !== undefined ? body.isActive : Boolean(existing.is_active);

    await req.db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE doctors
         SET full_name = $1, department_id = $2, specialty = $3, license_number = $4, phone = $5, is_active = $6, updated_at = $7
         WHERE id = $8`,
        [
          body.fullName?.trim() ?? existing.full_name,
          body.departmentId ?? existing.department_id,
          body.specialty?.trim() ?? existing.specialty,
          body.licenseNumber?.trim() ?? existing.license_number,
          body.phone !== undefined ? body.phone.trim() : existing.phone,
          isActive ? 1 : 0,
          now,
          existing.id,
        ]
      );
      await tx.execute(
        `UPDATE users SET full_name = $1, is_active = $2, updated_at = $3 WHERE id = $4`,
        [body.fullName?.trim() ?? existing.full_name, isActive ? 1 : 0, now, existing.user_id]
      );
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
    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT p.*, (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = p.id) as appointment_count
       FROM patients p
       ORDER BY p.created_at DESC`
    );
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
    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT a.*, p.full_name as patient_name, p.patient_code, d.full_name as doctor_name, dep.name as department_name
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN departments dep ON dep.id = a.department_id
       ORDER BY a.appointment_date DESC`
    );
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
    const id = newUuid();
    const now = new Date().toISOString();

    await req.db.execute(
      `INSERT INTO appointments (id, patient_id, doctor_id, department_id, appointment_date, status, intake_status, review_status, reviewed_by_doctor, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'scheduled', 'pending', 'routine_review', 0, $6, $7)`,
      [id, body.patientId, body.doctorId, body.departmentId, body.appointmentDate, now, now]
    );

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
    const existing = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM appointments WHERE id = $1`,
      [req.params.id]
    );
    if (!existing) {
      throw new AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment not found.");
    }
    const now = new Date().toISOString();

    await req.db.execute(
      `UPDATE appointments SET doctor_id = $1, department_id = $2, appointment_date = $3, status = $4, updated_at = $5 WHERE id = $6`,
      [
        body.doctorId ?? existing.doctor_id,
        body.departmentId ?? existing.department_id,
        body.appointmentDate ?? existing.appointment_date,
        body.status ?? existing.status,
        now,
        existing.id,
      ]
    );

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
    const rows = await req.db.query(`SELECT * FROM departments ORDER BY name ASC`);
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
    await req.db.execute(
      `INSERT INTO departments (id, name, code, description, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 1, $5, $6)`,
      [id, body.name.trim(), body.code.trim().toUpperCase(), body.description?.trim() || null, now, now]
    );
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
    const existing = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM departments WHERE id = $1`,
      [req.params.id]
    );
    if (!existing) throw new AppError(404, "DEPARTMENT_NOT_FOUND", "Department not found.");
    const now = new Date().toISOString();
    const isActive = body.isActive !== undefined ? body.isActive : Boolean(existing.is_active);
    await req.db.execute(
      `UPDATE departments SET name = $1, code = $2, description = $3, is_active = $4, updated_at = $5 WHERE id = $6`,
      [
        body.name?.trim() ?? existing.name,
        body.code?.trim().toUpperCase() ?? existing.code,
        body.description !== undefined ? body.description.trim() : existing.description,
        isActive ? 1 : 0,
        now,
        existing.id,
      ]
    );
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
    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT * FROM questionnaire_configs ORDER BY updated_at DESC`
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
    const existing = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM questionnaire_configs WHERE id = $1`,
      [req.params.id]
    );
    if (!existing) throw new AppError(404, "QUESTIONNAIRE_NOT_FOUND", "Questionnaire configuration not found.");
    const now = new Date().toISOString();
    const nextVersion = Number(existing.version) + 1;

    await req.db.execute(
      `UPDATE questionnaire_configs SET title = $1, steps_config = $2, version = $3, updated_at = $4 WHERE id = $5`,
      [body.title.trim(), JSON.stringify(body.stepsConfig), nextVersion, now, existing.id]
    );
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
    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT * FROM triage_rules ORDER BY created_at DESC`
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
    const id = newUuid();
    const now = new Date().toISOString();

    await req.db.execute(
      `INSERT INTO triage_rules (id, name, description, department_id, match_field, match_operator, match_value, severity_status, flag_reason_template, approved_by, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        id,
        body.name.trim(),
        body.description.trim(),
        body.departmentId ?? null,
        body.matchField,
        body.matchOperator,
        JSON.stringify(body.matchValue),
        body.severityStatus,
        body.flagReasonTemplate.trim(),
        body.approvedBy.trim(),
        body.isActive ? 1 : 0,
        now,
        now,
      ]
    );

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
    const existing = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM triage_rules WHERE id = $1`,
      [req.params.id]
    );
    if (!existing) throw new AppError(404, "RULE_NOT_FOUND", "Triage rule not found.");
    const now = new Date().toISOString();
    const isActive = body.isActive !== undefined ? body.isActive : Boolean(existing.is_active);

    await req.db.execute(
      `UPDATE triage_rules
       SET name = $1, description = $2, severity_status = $3, flag_reason_template = $4, approved_by = $5, is_active = $6, updated_at = $7
       WHERE id = $8`,
      [
        body.name?.trim() ?? existing.name,
        body.description?.trim() ?? existing.description,
        body.severityStatus ?? existing.severity_status,
        body.flagReasonTemplate?.trim() ?? existing.flag_reason_template,
        body.approvedBy?.trim() ?? existing.approved_by,
        isActive ? 1 : 0,
        now,
        existing.id,
      ]
    );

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
    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT id, email, full_name, role, admin_scope, is_active, created_at FROM users ORDER BY created_at DESC`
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
    const existing = await req.db.queryOne<Record<string, unknown>>(
      `SELECT * FROM users WHERE id = $1`,
      [req.params.id]
    );
    if (!existing) throw new AppError(404, "USER_NOT_FOUND", "User not found.");
    const now = new Date().toISOString();
    const nextRole = body.role ?? existing.role;
    const nextActive = body.isActive !== undefined ? body.isActive : Boolean(existing.is_active);
    const nextScope =
      nextRole === "admin" ? (body.adminScope ?? existing.admin_scope ?? "operations_admin") : null;

    await req.db.execute(
      `UPDATE users SET role = $1, admin_scope = $2, is_active = $3, updated_at = $4 WHERE id = $5`,
      [nextRole, nextScope, nextActive ? 1 : 0, now, existing.id]
    );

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
    const rows = await req.db.query<Record<string, unknown>>(
      `SELECT l.*, u.full_name as actor_name, u.email as actor_email
       FROM audit_logs l
       LEFT JOIN users u ON u.id = l.actor_user_id
       ORDER BY l.created_at DESC
       LIMIT $1`,
      [limit]
    );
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
