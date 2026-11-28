import { DatabaseSync, SQLInputValue } from "node:sqlite";
import fs from "fs";
import path from "path";
import { DbClient } from "./types";

const SQLITE_SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('patient', 'doctor', 'admin')),
  admin_scope TEXT CHECK (admin_scope IN ('super_admin', 'operations_admin', 'clinical_admin') OR admin_scope IS NULL),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS doctors (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  specialty TEXT NOT NULL,
  license_number TEXT NOT NULL UNIQUE,
  phone TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  patient_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  date_of_birth TEXT NOT NULL,
  gender TEXT,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id TEXT NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  appointment_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'checked_in', 'completed', 'cancelled')),
  intake_status TEXT NOT NULL DEFAULT 'pending' CHECK (intake_status IN ('pending', 'draft', 'submitted')),
  review_status TEXT NOT NULL DEFAULT 'routine_review' CHECK (review_status IN ('routine_review', 'needs_clinician_review', 'urgent_attention_indicated')),
  reviewed_by_doctor INTEGER NOT NULL DEFAULT 0,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS intake_forms (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  schema_version INTEGER NOT NULL DEFAULT 1,
  submission_status TEXT NOT NULL DEFAULT 'draft' CHECK (submission_status IN ('draft', 'submitted')),
  chief_complaint TEXT NOT NULL DEFAULT '{}',
  symptoms TEXT NOT NULL DEFAULT '[]',
  additional_info TEXT NOT NULL DEFAULT '{}',
  raw_responses TEXT NOT NULL DEFAULT '{}',
  missing_fields TEXT NOT NULL DEFAULT '[]',
  inconsistencies TEXT NOT NULL DEFAULT '[]',
  completion_duration_seconds INTEGER,
  submitted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS medical_histories (
  id TEXT PRIMARY KEY,
  intake_form_id TEXT NOT NULL UNIQUE REFERENCES intake_forms(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  diagnosed_conditions TEXT NOT NULL DEFAULT '[]',
  previous_hospitalizations TEXT NOT NULL DEFAULT '[]',
  previous_surgeries TEXT NOT NULL DEFAULT '[]',
  family_medical_history TEXT,
  unknown_status TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS medications (
  id TEXT PRIMARY KEY,
  intake_form_id TEXT NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  medication_name TEXT NOT NULL,
  dosage TEXT,
  frequency TEXT,
  reason TEXT,
  adherence TEXT,
  side_effects TEXT,
  is_unknown INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allergies (
  id TEXT PRIMARY KEY,
  intake_form_id TEXT NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  allergen TEXT NOT NULL,
  allergy_type TEXT,
  reaction TEXT,
  allergy_status TEXT NOT NULL DEFAULT 'known' CHECK (allergy_status IN ('known', 'none_known', 'unknown')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS triage_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  match_field TEXT NOT NULL,
  match_operator TEXT NOT NULL CHECK (match_operator IN ('contains_any', 'gte', 'equals', 'is_missing')),
  match_value TEXT NOT NULL,
  severity_status TEXT NOT NULL CHECK (severity_status IN ('routine_review', 'needs_clinician_review', 'urgent_attention_indicated')),
  flag_reason_template TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS triage_flags (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  intake_form_id TEXT NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  rule_id TEXT REFERENCES triage_rules(id) ON DELETE SET NULL,
  flag_type TEXT NOT NULL CHECK (flag_type IN ('clinical_rule', 'incomplete_info', 'inconsistent_response')),
  severity_status TEXT NOT NULL CHECK (severity_status IN ('routine_review', 'needs_clinician_review', 'urgent_attention_indicated')),
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  is_resolved INTEGER NOT NULL DEFAULT 0,
  resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patient_briefs (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  intake_form_id TEXT NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  doctor_id TEXT NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ai_draft' CHECK (status IN ('ai_draft', 'edited', 'approved')),
  provider_name TEXT NOT NULL,
  model_name TEXT NOT NULL,
  is_demo_fallback INTEGER NOT NULL DEFAULT 0,
  structured_content TEXT NOT NULL,
  clinician_notes TEXT,
  generated_at TEXT NOT NULL,
  approved_at TEXT,
  approved_by TEXT REFERENCES doctors(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS consents (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  intake_form_id TEXT NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL DEFAULT 'dpdp_previsit_intake_and_ai_brief',
  consent_version TEXT NOT NULL DEFAULT '1.0',
  consent_given INTEGER NOT NULL CHECK (consent_given = 1),
  consent_text TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  consented_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS questionnaire_configs (
  id TEXT PRIMARY KEY,
  department_id TEXT REFERENCES departments(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  steps_config TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appointments_doctor ON appointments(doctor_id, appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_intake_forms_patient ON intake_forms(patient_id);
CREATE INDEX IF NOT EXISTS idx_triage_flags_appointment ON triage_flags(appointment_id);
CREATE INDEX IF NOT EXISTS idx_patient_briefs_appointment ON patient_briefs(appointment_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
`;

function normalizeParam(val: unknown): SQLInputValue {
  if (val === undefined || val === null) return null;
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "number" || typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  return JSON.stringify(val);
}

/**
 * Translates PostgreSQL-style $1, $2 placeholders to SQLite positional '?' parameters.
 */
function translateSql(sql: string, params: unknown[] = []): { sql: string; params: SQLInputValue[] } {
  const orderedParams: SQLInputValue[] = [];
  const translated = sql.replace(/\$(\d+)/g, (_match, numStr) => {
    const idx = Number(numStr) - 1;
    orderedParams.push(normalizeParam(params[idx]));
    return "?";
  });
  if (orderedParams.length === 0 && params.length > 0) {
    return { sql, params: params.map(normalizeParam) };
  }
  return { sql: translated, params: orderedParams };
}

export function createSqliteClient(dbPath: string): { client: DbClient; raw: DatabaseSync } {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(SQLITE_SCHEMA);

  const client: DbClient = {
    mode: "sqlite",
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const prepared = translateSql(sql, params);
      const stmt = db.prepare(prepared.sql);
      return stmt.all(...prepared.params) as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const prepared = translateSql(sql, params);
      const stmt = db.prepare(prepared.sql);
      const row = stmt.get(...prepared.params);
      return (row as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const prepared = translateSql(sql, params);
      const stmt = db.prepare(prepared.sql);
      const res = stmt.run(...prepared.params);
      return { changes: Number(res.changes ?? 0) };
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      db.exec("BEGIN");
      try {
        const result = await fn(client);
        db.exec("COMMIT");
        return result;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };

  return { client, raw: db };
}
