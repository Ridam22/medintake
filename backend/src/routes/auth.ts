import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { authenticate, signAuthToken } from "../middleware/auth";
import { AppError } from "../middleware/errorHandler";
import { loginRateLimit } from "../middleware/loginRateLimit";
import { recordAuditLog } from "../services/auditService";
import { AdminScope, UserRole } from "../types/domain";
import { hashPassword, newUuid, verifyPassword } from "../utils/crypto";

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerPatientSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  dateOfBirth: z.string().min(4),
  gender: z.string().optional(),
  phone: z.string().min(6).max(30),
});

const registerDoctorSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  departmentId: z.string().uuid(),
  specialty: z.string().trim().min(2).max(120),
  licenseNumber: z.string().trim().min(3).max(80),
  phone: z.string().trim().max(30).optional(),
});

router.post("/login", loginRateLimit, async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();

    const user = await req.db.queryOne<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      role: UserRole;
      admin_scope: AdminScope | null;
      is_active: number | boolean;
    }>(`SELECT * FROM users WHERE LOWER(email) = $1`, [email]);

    if (!user || !(await verifyPassword(body.password, user.password_hash))) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    if (!user.is_active) {
      throw new AppError(
        403,
        "ACCOUNT_INACTIVE",
        "Your account is inactive or awaiting administrator approval. Contact an administrator."
      );
    }

    let doctorId: string | null = null;
    let patientId: string | null = null;

    if (user.role === "doctor") {
      const doc = await req.db.queryOne<{ id: string; is_active: number | boolean }>(
        `SELECT id, is_active FROM doctors WHERE user_id = $1`,
        [user.id]
      );
      if (!doc || !doc.is_active) {
        throw new AppError(403, "DOCTOR_DEACTIVATED", "Clinician account is currently deactivated.");
      }
      doctorId = doc.id;
    } else if (user.role === "patient") {
      const pat = await req.db.queryOne<{ id: string }>(
        `SELECT id FROM patients WHERE user_id = $1`,
        [user.id]
      );
      patientId = pat?.id ?? null;
    }

    const token = signAuthToken({ id: user.id, email: user.email, role: user.role });

    await recordAuditLog(req.db, {
      actorUserId: user.id,
      actorRole: user.role,
      action: "USER_LOGIN",
      entityType: "user",
      entityId: user.id,
      details: { email: user.email },
    });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        adminScope: user.admin_scope,
        doctorId,
        patientId,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/register-doctor", async (req, res, next) => {
  try {
    const body = registerDoctorSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();
    const licenseNumber = body.licenseNumber.trim();

    const [existingUser, existingLicense, department] = await Promise.all([
      req.db.queryOne<{ id: string }>(
        `SELECT id FROM users WHERE LOWER(email) = $1`,
        [email]
      ),
      req.db.queryOne<{ id: string }>(
        `SELECT id FROM doctors WHERE LOWER(license_number) = LOWER($1)`,
        [licenseNumber]
      ),
      req.db.queryOne<{ id: string }>(
        `SELECT id FROM departments WHERE id = $1 AND is_active = TRUE`,
        [body.departmentId]
      ),
    ]);

    if (existingUser) {
      throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists.");
    }
    if (existingLicense) {
      throw new AppError(409, "LICENSE_EXISTS", "A doctor with this license number is already registered.");
    }
    if (!department) {
      throw new AppError(400, "INVALID_DEPARTMENT", "Please select an active department.");
    }

    const now = new Date().toISOString();
    const userId = newUuid();
    const doctorId = newUuid();

    await req.db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, auth_user_id, email, password_hash, full_name, role, admin_scope, is_active, created_at, updated_at)
         VALUES ($1, NULL, $2, $3, $4, 'doctor', NULL, FALSE, $5, $6)`,
        [userId, email, await hashPassword(body.password), body.fullName.trim(), now, now]
      );
      await tx.execute(
        `INSERT INTO doctors (id, user_id, department_id, full_name, email, specialty, license_number, phone, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, $9, $10)`,
        [
          doctorId,
          userId,
          body.departmentId,
          body.fullName.trim(),
          email,
          body.specialty.trim(),
          licenseNumber,
          body.phone?.trim() || null,
          now,
          now,
        ]
      );
      await recordAuditLog(tx, {
        actorUserId: userId,
        actorRole: "doctor",
        action: "DOCTOR_SIGNUP_REQUESTED",
        entityType: "doctor",
        entityId: doctorId,
        details: { email, departmentId: body.departmentId },
      });
    });

    res.status(201).json({
      approved: false,
      message: "Your doctor account request was submitted. You can sign in after an administrator approves it.",
    });
  } catch (err) {
    next(err);
  }
});

router.post("/register-patient", async (req, res, next) => {
  try {
    const body = registerPatientSchema.parse(req.body);
    const email = body.email.trim().toLowerCase();

    const existing = await req.db.queryOne<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = $1`,
      [email]
    );
    if (existing) {
      throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    const now = new Date().toISOString();
    const userId = newUuid();
    const patientId = newUuid();
    const patientCode = `PAT-${Math.floor(100000 + Math.random() * 900000)}`;

    await req.db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, auth_user_id, email, password_hash, full_name, role, admin_scope, is_active, created_at, updated_at)
         VALUES ($1, NULL, $2, $3, $4, 'patient', NULL, TRUE, $5, $6)`,
        [userId, email, await hashPassword(body.password), body.fullName.trim(), now, now]
      );

      await tx.execute(
        `INSERT INTO patients (id, user_id, patient_code, full_name, date_of_birth, gender, phone, email, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          patientId,
          userId,
          patientCode,
          body.fullName.trim(),
          body.dateOfBirth,
          body.gender?.trim() || null,
          body.phone.trim(),
          email,
          now,
          now,
        ]
      );
    });

    const token = signAuthToken({ id: userId, email, role: "patient" });

    await recordAuditLog(req.db, {
      actorUserId: userId,
      actorRole: "patient",
      action: "PATIENT_REGISTERED",
      entityType: "patient",
      entityId: patientId,
      details: { patientCode },
    });

    res.status(201).json({
      token,
      user: {
        id: userId,
        email,
        fullName: body.fullName.trim(),
        role: "patient",
        adminScope: null,
        doctorId: null,
        patientId,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get("/me", authenticate, async (req, res) => {
  res.json({ user: req.user });
});

router.get("/demo-accounts", (_req, res) => {
  if (env.nodeEnv === "production") {
    res.json({ accounts: [] });
    return;
  }
  res.json({
    note: "Synthetic demo credentials only. Never expose real patient data.",
    accounts: [
      {
        role: "doctor",
        label: "Doctor (Dr. Ananya Sharma - General Medicine)",
        email: "dr.sharma@medintake.demo",
        password: "DoctorDemo@2026",
      },
      {
        role: "doctor",
        label: "Doctor (Dr. Rajesh Iyer - Cardiology)",
        email: "dr.iyer@medintake.demo",
        password: "DoctorDemo@2026",
      },
      {
        role: "admin",
        label: "Administrator (Vikram Malhotra)",
        email: "admin@medintake.demo",
        password: "AdminDemo@2026",
      },
      {
        role: "patient",
        label: "Patient Portal (Aarav Mehta)",
        email: "patient@medintake.demo",
        password: "PatientDemo@2026",
      },
    ],
  });
});

export default router;
