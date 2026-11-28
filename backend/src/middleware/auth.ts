import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { DbClient } from "../db/types";
import { AdminScope, UserRole } from "../types/domain";
import { AppError } from "./errorHandler";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  adminScope: AdminScope | null;
  doctorId: string | null;
  patientId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      db: DbClient;
    }
  }
}

interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
}

export function signAuthToken(user: { id: string; email: string; role: UserRole }): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"] }
  );
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError(401, "UNAUTHORIZED", "Authentication required. Please sign in.");
    }

    const token = authHeader.slice("Bearer ".length).trim();
    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    } catch {
      throw new AppError(401, "INVALID_TOKEN", "Session expired or invalid. Please sign in again.");
    }

    const userRow = await req.db.queryOne<{
      id: string;
      email: string;
      full_name: string;
      role: UserRole;
      admin_scope: AdminScope | null;
      is_active: number | boolean;
    }>(
      `SELECT id, email, full_name, role, admin_scope, is_active FROM users WHERE id = $1`,
      [decoded.sub]
    );

    if (!userRow || !userRow.is_active) {
      throw new AppError(401, "ACCOUNT_INACTIVE", "User account is inactive or no longer exists.");
    }

    let doctorId: string | null = null;
    let patientId: string | null = null;

    if (userRow.role === "doctor") {
      const doc = await req.db.queryOne<{ id: string; is_active: number | boolean }>(
        `SELECT id, is_active FROM doctors WHERE user_id = $1`,
        [userRow.id]
      );
      if (!doc || !doc.is_active) {
        throw new AppError(403, "DOCTOR_DEACTIVATED", "Clinician profile is deactivated.");
      }
      doctorId = doc.id;
    } else if (userRow.role === "patient") {
      const pat = await req.db.queryOne<{ id: string }>(
        `SELECT id FROM patients WHERE user_id = $1`,
        [userRow.id]
      );
      patientId = pat?.id ?? null;
    }

    req.user = {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      role: userRow.role,
      adminScope: userRow.admin_scope,
      doctorId,
      patientId,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          403,
          "FORBIDDEN",
          `Access denied. Requires one of roles: ${allowedRoles.join(", ")}.`
        )
      );
      return;
    }
    next();
  };
}
