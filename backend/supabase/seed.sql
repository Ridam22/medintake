-- Synthetic Demo Seed Data for PostgreSQL / Supabase
-- NOTE: Passwords below are demo placeholders; create real auth users or run the backend seed script for hashed credentials.

INSERT INTO departments (id, name, code, description) VALUES
  ('11111111-1111-4111-8111-111111111101', 'General Medicine', 'GEN-MED', 'Primary care, acute fever, chronic disease management, and preventive consultations'),
  ('11111111-1111-4111-8111-111111111102', 'Cardiology', 'CARD', 'Cardiovascular evaluation, hypertension, chest symptoms, and ECG follow-up'),
  ('11111111-1111-4111-8111-111111111103', 'Pulmonology', 'PULM', 'Respiratory evaluation, chronic cough, asthma, and shortness of breath'),
  ('11111111-1111-4111-8111-111111111104', 'Endocrinology', 'ENDO', 'Diabetes management, thyroid disorders, and metabolic health')
ON CONFLICT (code) DO NOTHING;

INSERT INTO triage_rules (id, name, description, match_field, match_operator, match_value, severity_status, flag_reason_template, approved_by) VALUES
  ('44444444-4444-4444-8444-444444444401', 'Severe Symptom Intensity Reported', 'Flags cases where patient-reported symptom severity is 8 or higher on a 1-10 scale for timely clinician review.', 'symptoms.severity', 'gte', '8', 'urgent_attention_indicated', 'Patient reported high symptom severity ({{value}}/10) — clinician review prioritized.', 'Dr. Ananya Sharma (Clinical Governance Lead)'),
  ('44444444-4444-4444-8444-444444444402', 'Cardiopulmonary Warning Keywords', 'Clinician-configured keyword rule highlighting chest pain, shortness of breath, or fainting for prompt review.', 'symptoms.text', 'contains_any', '["chest pain","shortness of breath","difficulty breathing","fainting","syncope"]', 'urgent_attention_indicated', 'Configured clinical warning symptom mentioned: "{{matched}}".', 'Dr. Rajesh Iyer (Cardiology Lead)'),
  ('44444444-4444-4444-8444-444444444403', 'High Fever or Persistent Duration', 'Flags fever or symptoms persisting beyond 14 days for clinician assessment.', 'symptoms.text', 'contains_any', '["high fever","persistent fever","blood in sputum","unexplained weight loss"]', 'needs_clinician_review', 'Configured review symptom reported: "{{matched}}".', 'Dr. Ananya Sharma (Clinical Governance Lead)'),
  ('44444444-4444-4444-8444-444444444404', 'Medication Side Effects Reported', 'Flags active medication side effects reported by the patient.', 'medications.side_effects', 'contains_any', '["rash","swelling","dizziness","nausea","palpitations","bleeding"]', 'needs_clinician_review', 'Patient reported possible medication side effect: "{{matched}}".', 'Dr. Ananya Sharma (Clinical Governance Lead)')
ON CONFLICT DO NOTHING;
