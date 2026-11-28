export type UserRole = "patient" | "doctor" | "admin";
export type ReviewStatus =
  | "routine_review"
  | "needs_clinician_review"
  | "urgent_attention_indicated";
export type IntakeStatus = "pending" | "draft" | "submitted";
export type BriefStatus = "not_generated" | "ai_draft" | "edited" | "approved";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  adminScope: string | null;
  doctorId: string | null;
  patientId: string | null;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string | null;
  isActive?: boolean;
}

export interface DoctorOption {
  id: string;
  full_name: string;
  specialty: string;
  department_id: string;
  department_name: string;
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

export interface MedicationEntry {
  medicationName: string;
  dosage: string;
  frequency: string;
  reason: string;
  adherence: string;
  sideEffects: string;
  isUnknown: boolean;
}

export interface AllergyEntry {
  allergen: string;
  allergyType: string;
  reaction: string;
  allergyStatus: "known" | "none_known" | "unknown";
}

export interface IntakeFormPayload {
  appointmentId?: string;
  personalInfo: {
    fullName: string;
    dateOfBirth: string;
    gender: string;
    phone: string;
    email: string;
    appointmentDate: string;
    departmentId: string;
    doctorId: string;
  };
  chiefComplaint: {
    primaryReason: string;
    mainConcern: string;
    consultationGoals: string;
  };
  symptoms: SymptomEntry[];
  medicalHistory: {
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
  };
  medications: MedicationEntry[];
  allergies: AllergyEntry[];
  additionalInfo: {
    smokingStatus: string;
    alcoholUse: string;
    exerciseLevel: string;
    sleepQuality: string;
    otherConcerns: string;
    questionsForDoctor: string;
  };
  completionDurationSeconds?: number;
  consentGiven: boolean;
  consentText?: string;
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

export interface PatientBrief {
  id: string;
  version: number;
  status: "ai_draft" | "edited" | "approved";
  providerName: string;
  modelName: string;
  isDemoFallback: boolean;
  structuredContent: StructuredClinicalBrief;
  clinicianNotes: string;
  generatedAt: string;
  approvedAt: string | null;
}

export interface TriageFlag {
  id: string;
  flagType: "clinical_rule" | "incomplete_info" | "inconsistent_response";
  severityStatus: ReviewStatus;
  reason: string;
  details: Record<string, unknown>;
  isResolved: boolean;
  createdAt: string;
}
