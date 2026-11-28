export type UserRole = "patient" | "doctor" | "admin";
export type AdminScope = "super_admin" | "operations_admin" | "clinical_admin";
export type ReviewStatus =
  | "routine_review"
  | "needs_clinician_review"
  | "urgent_attention_indicated";
export type IntakeStatus = "pending" | "draft" | "submitted";
export type BriefStatus = "ai_draft" | "edited" | "approved";
export type AllergyStatus = "known" | "none_known" | "unknown";

export interface UserRecord {
  id: string;
  auth_user_id: string | null;
  email: string;
  password_hash: string;
  full_name: string;
  role: UserRole;
  admin_scope: AdminScope | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DepartmentRecord {
  id: string;
  name: string;
  code: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DoctorRecord {
  id: string;
  user_id: string;
  department_id: string;
  full_name: string;
  email: string;
  specialty: string;
  license_number: string;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PatientRecord {
  id: string;
  user_id: string | null;
  patient_code: string;
  full_name: string;
  date_of_birth: string;
  gender: string | null;
  phone: string;
  email: string;
  created_at: string;
  updated_at: string;
}

export interface AppointmentRecord {
  id: string;
  patient_id: string;
  doctor_id: string;
  department_id: string;
  appointment_date: string;
  status: "scheduled" | "checked_in" | "completed" | "cancelled";
  intake_status: IntakeStatus;
  review_status: ReviewStatus;
  reviewed_by_doctor: boolean;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SymptomEntry {
  name: string;
  onsetDate: string;
  duration: string;
  severity: number | null;
  frequency: string;
  associatedSymptoms: string;
  aggravatingFactors: string;
  relievingFactors: string;
  status?: "reported" | "unknown" | "not_provided";
}

export interface ChiefComplaintData {
  primaryReason: string;
  mainConcern: string;
  consultationGoals: string;
}

export interface AdditionalInfoData {
  smokingStatus: string;
  alcoholUse: string;
  exerciseLevel: string;
  sleepQuality: string;
  otherConcerns: string;
  questionsForDoctor: string;
}

export interface MedicalHistoryInput {
  diagnosedConditions: string[];
  previousHospitalizations: string[];
  previousSurgeries: string[];
  familyMedicalHistory: string;
  unknownStatus: {
    diagnosedConditions?: "known" | "none" | "unknown";
    previousHospitalizations?: "known" | "none" | "unknown";
    previousSurgeries?: "known" | "none" | "unknown";
    familyMedicalHistory?: "known" | "none" | "unknown";
  };
}

export interface MedicationInput {
  medicationName: string;
  dosage: string;
  frequency: string;
  reason: string;
  adherence: string;
  sideEffects: string;
  isUnknown: boolean;
}

export interface AllergyInput {
  allergen: string;
  allergyType: string;
  reaction: string;
  allergyStatus: AllergyStatus;
}

export interface IntakeFormRecord {
  id: string;
  appointment_id: string;
  patient_id: string;
  schema_version: number;
  submission_status: "draft" | "submitted";
  chief_complaint: ChiefComplaintData;
  symptoms: SymptomEntry[];
  additional_info: AdditionalInfoData;
  raw_responses: Record<string, unknown>;
  missing_fields: string[];
  inconsistencies: string[];
  completion_duration_seconds: number | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TriageRuleRecord {
  id: string;
  name: string;
  description: string;
  department_id: string | null;
  match_field: string;
  match_operator: "contains_any" | "gte" | "equals" | "is_missing";
  match_value: unknown;
  severity_status: ReviewStatus;
  flag_reason_template: string;
  approved_by: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TriageFlagRecord {
  id: string;
  appointment_id: string;
  intake_form_id: string;
  rule_id: string | null;
  flag_type: "clinical_rule" | "incomplete_info" | "inconsistent_response";
  severity_status: ReviewStatus;
  reason: string;
  details: Record<string, unknown>;
  is_resolved: boolean;
  resolved_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface StructuredClinicalBrief {
  label: string;
  generatedAt: string;
  patientInformation: {
    patientCode: string;
    fullName: string;
    dateOfBirth: string;
    gender: string;
    contact: string;
    sourceNote: string;
  };
  appointmentInformation: {
    appointmentId: string;
    appointmentDate: string;
    department: string;
    assignedDoctor: string;
  };
  chiefComplaint: string;
  presentingSymptoms: string[];
  symptomOnsetAndDuration: string;
  symptomSeverityAsReported: string;
  relevantMedicalHistory: string[];
  currentMedications: string[];
  knownAllergiesAndReactions: string[];
  previousSurgeries: string[];
  missingOrInconsistentInformation: string[];
  configuredClinicalWarningFlags: string[];
  consultationGoalsAndQuestions: string[];
  clinicalDisclaimer: string;
}

export interface PatientBriefRecord {
  id: string;
  appointment_id: string;
  intake_form_id: string;
  doctor_id: string;
  version: number;
  status: BriefStatus;
  provider_name: string;
  model_name: string;
  is_demo_fallback: boolean;
  structured_content: StructuredClinicalBrief;
  clinician_notes: string | null;
  generated_at: string;
  approved_at: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_user_id: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface QuestionnaireConfigRecord {
  id: string;
  department_id: string | null;
  version: number;
  title: string;
  steps_config: Array<{
    stepNumber: number;
    key: string;
    title: string;
    description: string;
    requiredFields: string[];
    conditionalPrompt?: string;
    enabled: boolean;
  }>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
