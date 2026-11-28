-- MedIntake PostgreSQL / Supabase Migration 001
-- Implements all 14 core tables with UUID PKs, foreign keys, timestamps, indexes, constraints, and RLS policies.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger function for updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('patient', 'doctor', 'admin')),
  admin_scope TEXT CHECK (admin_scope IN ('super_admin', 'operations_admin', 'clinical_admin') OR admin_scope IS NULL),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. departments
CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_departments_updated_at BEFORE UPDATE ON departments
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. doctors
CREATE TABLE IF NOT EXISTS doctors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  specialty TEXT NOT NULL,
  license_number TEXT NOT NULL UNIQUE,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_doctors_updated_at BEFORE UPDATE ON doctors
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. patients
CREATE TABLE IF NOT EXISTS patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  patient_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  date_of_birth DATE NOT NULL,
  gender TEXT,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_patients_updated_at BEFORE UPDATE ON patients
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. appointments
CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  appointment_date TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'checked_in', 'completed', 'cancelled')),
  intake_status TEXT NOT NULL DEFAULT 'pending' CHECK (intake_status IN ('pending', 'draft', 'submitted')),
  review_status TEXT NOT NULL DEFAULT 'routine_review' CHECK (review_status IN ('routine_review', 'needs_clinician_review', 'urgent_attention_indicated')),
  reviewed_by_doctor BOOLEAN NOT NULL DEFAULT FALSE,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_appointments_updated_at BEFORE UPDATE ON appointments
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. intake_forms (structured, versioned responses)
CREATE TABLE IF NOT EXISTS intake_forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  schema_version INTEGER NOT NULL DEFAULT 1,
  submission_status TEXT NOT NULL DEFAULT 'draft' CHECK (submission_status IN ('draft', 'submitted')),
  chief_complaint JSONB NOT NULL DEFAULT '{}'::jsonb,
  symptoms JSONB NOT NULL DEFAULT '[]'::jsonb,
  additional_info JSONB NOT NULL DEFAULT '{}'::jsonb,
  raw_responses JSONB NOT NULL DEFAULT '{}'::jsonb,
  missing_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  inconsistencies JSONB NOT NULL DEFAULT '[]'::jsonb,
  completion_duration_seconds INTEGER,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_intake_forms_updated_at BEFORE UPDATE ON intake_forms
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. medical_histories
CREATE TABLE IF NOT EXISTS medical_histories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intake_form_id UUID NOT NULL UNIQUE REFERENCES intake_forms(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  diagnosed_conditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  previous_hospitalizations JSONB NOT NULL DEFAULT '[]'::jsonb,
  previous_surgeries JSONB NOT NULL DEFAULT '[]'::jsonb,
  family_medical_history TEXT,
  unknown_status JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_medical_histories_updated_at BEFORE UPDATE ON medical_histories
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. medications
CREATE TABLE IF NOT EXISTS medications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intake_form_id UUID NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  medication_name TEXT NOT NULL,
  dosage TEXT,
  frequency TEXT,
  reason TEXT,
  adherence TEXT,
  side_effects TEXT,
  is_unknown BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_medications_updated_at BEFORE UPDATE ON medications
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 9. allergies
CREATE TABLE IF NOT EXISTS allergies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intake_form_id UUID NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  allergen TEXT NOT NULL,
  allergy_type TEXT,
  reaction TEXT,
  allergy_status TEXT NOT NULL DEFAULT 'known' CHECK (allergy_status IN ('known', 'none_known', 'unknown')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_allergies_updated_at BEFORE UPDATE ON allergies
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 10. triage_rules (clinician-approved configurable flagging rules)
CREATE TABLE IF NOT EXISTS triage_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  match_field TEXT NOT NULL,
  match_operator TEXT NOT NULL CHECK (match_operator IN ('contains_any', 'gte', 'equals', 'is_missing')),
  match_value JSONB NOT NULL,
  severity_status TEXT NOT NULL CHECK (severity_status IN ('routine_review', 'needs_clinician_review', 'urgent_attention_indicated')),
  flag_reason_template TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_triage_rules_updated_at BEFORE UPDATE ON triage_rules
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 11. triage_flags
CREATE TABLE IF NOT EXISTS triage_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  intake_form_id UUID NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  rule_id UUID REFERENCES triage_rules(id) ON DELETE SET NULL,
  flag_type TEXT NOT NULL CHECK (flag_type IN ('clinical_rule', 'incomplete_info', 'inconsistent_response')),
  severity_status TEXT NOT NULL CHECK (severity_status IN ('routine_review', 'needs_clinician_review', 'urgent_attention_indicated')),
  reason TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_triage_flags_updated_at BEFORE UPDATE ON triage_flags
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 12. patient_briefs
CREATE TABLE IF NOT EXISTS patient_briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  intake_form_id UUID NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ai_draft' CHECK (status IN ('ai_draft', 'edited', 'approved')),
  provider_name TEXT NOT NULL,
  model_name TEXT NOT NULL,
  is_demo_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  structured_content JSONB NOT NULL,
  clinician_notes TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES doctors(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_patient_briefs_updated_at BEFORE UPDATE ON patient_briefs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 13. consents
CREATE TABLE IF NOT EXISTS consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  intake_form_id UUID NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL DEFAULT 'dpdp_previsit_intake_and_ai_brief',
  consent_version TEXT NOT NULL DEFAULT '1.0',
  consent_given BOOLEAN NOT NULL CHECK (consent_given = TRUE),
  consent_text TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_consents_updated_at BEFORE UPDATE ON consents
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 14. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_audit_logs_updated_at BEFORE UPDATE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Configurable questionnaire definitions (supports Admin Module G)
CREATE TABLE IF NOT EXISTS questionnaire_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  steps_config JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_questionnaire_configs_updated_at BEFORE UPDATE ON questionnaire_configs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Indexes
CREATE INDEX IF NOT EXISTS idx_appointments_doctor ON appointments(doctor_id, appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_review_status ON appointments(review_status);
CREATE INDEX IF NOT EXISTS idx_intake_forms_patient ON intake_forms(patient_id);
CREATE INDEX IF NOT EXISTS idx_triage_flags_appointment ON triage_flags(appointment_id);
CREATE INDEX IF NOT EXISTS idx_patient_briefs_appointment ON patient_briefs(appointment_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- Row-Level Security (RLS) Policies for Supabase
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE intake_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE medical_histories ENABLE ROW LEVEL SECURITY;
ALTER TABLE medications ENABLE ROW LEVEL SECURITY;
ALTER TABLE allergies ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE triage_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE triage_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Patients read own records; Doctors read assigned records; Admins manage all.
CREATE POLICY "patients_own_profile" ON patients
  FOR SELECT USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM users u WHERE u.auth_user_id = auth.uid() AND u.role = 'admin')
    OR EXISTS (
      SELECT 1 FROM appointments a
      JOIN doctors d ON d.id = a.doctor_id
      JOIN users u ON u.id = d.user_id
      WHERE a.patient_id = patients.id AND u.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "appointments_scoped_access" ON appointments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = appointments.patient_id AND p.user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM doctors d JOIN users u ON u.id = d.user_id
      WHERE d.id = appointments.doctor_id AND u.auth_user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM users u WHERE u.auth_user_id = auth.uid() AND u.role = 'admin')
  );

CREATE POLICY "intake_forms_scoped_access" ON intake_forms
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM patients p WHERE p.id = intake_forms.patient_id AND p.user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM appointments a
      JOIN doctors d ON d.id = a.doctor_id
      JOIN users u ON u.id = d.user_id
      WHERE a.id = intake_forms.appointment_id AND u.auth_user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM users u WHERE u.auth_user_id = auth.uid() AND u.role = 'admin')
  );

CREATE POLICY "patient_briefs_doctor_admin_only" ON patient_briefs
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM doctors d JOIN users u ON u.id = d.user_id
      WHERE d.id = patient_briefs.doctor_id AND u.auth_user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM users u WHERE u.auth_user_id = auth.uid() AND u.role = 'admin')
  );

CREATE POLICY "audit_logs_admin_only" ON audit_logs
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM users u WHERE u.auth_user_id = auth.uid() AND u.role = 'admin')
  );
