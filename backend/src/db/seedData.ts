import { DbClient } from "./types";
import { hashPassword } from "../utils/crypto";

export const DEFAULT_QUESTIONNAIRE_STEPS = [
  {
    stepNumber: 1,
    key: "personal_info",
    title: "Personal Information",
    description: "Patient demographics and appointment selection",
    requiredFields: ["fullName", "dateOfBirth", "phone", "email", "appointmentDate", "departmentId", "doctorId"],
    enabled: true,
  },
  {
    stepNumber: 2,
    key: "chief_complaint",
    title: "Chief Complaint",
    description: "Primary reason for consultation and visit goals",
    requiredFields: ["primaryReason", "mainConcern"],
    enabled: true,
  },
  {
    stepNumber: 3,
    key: "symptoms",
    title: "Symptoms",
    description: "Detailed symptom onset, duration, severity, and modifiers",
    requiredFields: ["name"],
    conditionalPrompt: "If severity >= 7, capture aggravating and relieving factors",
    enabled: true,
  },
  {
    stepNumber: 4,
    key: "medical_history",
    title: "Medical History",
    description: "Diagnosed conditions, hospitalizations, surgeries, and family history",
    requiredFields: [],
    enabled: true,
  },
  {
    stepNumber: 5,
    key: "medications",
    title: "Medications",
    description: "Current medications, dosage, adherence, and side effects",
    requiredFields: [],
    enabled: true,
  },
  {
    stepNumber: 6,
    key: "allergies",
    title: "Allergies",
    description: "Known allergies, reaction details, or explicit unknown/none status",
    requiredFields: ["allergyStatus"],
    enabled: true,
  },
  {
    stepNumber: 7,
    key: "additional_info",
    title: "Additional Information",
    description: "Lifestyle context, other concerns, and questions for the doctor",
    requiredFields: [],
    enabled: true,
  },
  {
    stepNumber: 8,
    key: "review_submit",
    title: "Review and Submit",
    description: "Verify all responses, grant informed consent, and submit",
    requiredFields: ["consentGiven"],
    enabled: true,
  },
];

export async function seedDatabaseIfEmpty(db: DbClient): Promise<void> {
  if ((await db.count("departments")) > 0) return;

  const now = new Date();
  const isoNow = now.toISOString();
  const today = isoNow.slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const ids = {
    departments: [
      "11111111-1111-4111-8111-111111111101",
      "11111111-1111-4111-8111-111111111102",
      "11111111-1111-4111-8111-111111111103",
      "11111111-1111-4111-8111-111111111104",
    ],
    users: [
      "22222222-2222-4222-8222-222222222201",
      "22222222-2222-4222-8222-222222222202",
      "22222222-2222-4222-8222-222222222203",
      "22222222-2222-4222-8222-222222222204",
      "22222222-2222-4222-8222-222222222205",
      "22222222-2222-4222-8222-222222222206",
      "22222222-2222-4222-8222-222222222207",
      "22222222-2222-4222-8222-222222222208",
    ],
    doctors: [
      "33333333-3333-4333-8333-333333333301",
      "33333333-3333-4333-8333-333333333302",
      "33333333-3333-4333-8333-333333333303",
    ],
    patients: [
      "55555555-5555-4555-8555-555555555501",
      "55555555-5555-4555-8555-555555555502",
      "55555555-5555-4555-8555-555555555503",
      "55555555-5555-4555-8555-555555555504",
    ],
    appointments: [
      "66666666-6666-4666-8666-666666666601",
      "66666666-6666-4666-8666-666666666602",
      "66666666-6666-4666-8666-666666666603",
      "66666666-6666-4666-8666-666666666604",
    ],
    intakes: [
      "77777777-7777-4777-8777-777777777701",
      "77777777-7777-4777-8777-777777777702",
      "77777777-7777-4777-8777-777777777703",
    ],
  };

  const [adminHash, doctorHash, patientHash] = await Promise.all([
    hashPassword("AdminDemo@2026"),
    hashPassword("DoctorDemo@2026"),
    hashPassword("PatientDemo@2026"),
  ]);
  const users = [
    ["admin@medintake.demo", adminHash, "Vikram Malhotra", "admin", "super_admin"],
    ["dr.sharma@medintake.demo", doctorHash, "Dr. Ananya Sharma", "doctor", null],
    ["dr.iyer@medintake.demo", doctorHash, "Dr. Rajesh Iyer", "doctor", null],
    ["dr.menon@medintake.demo", doctorHash, "Dr. Kavita Menon", "doctor", null],
    ["patient@medintake.demo", patientHash, "Aarav Mehta", "patient", null],
    ["priya.nair@medintake.demo", patientHash, "Priya Nair", "patient", null],
    ["rohan.k@medintake.demo", patientHash, "Rohan Kulkarni", "patient", null],
    ["sneha.d@medintake.demo", patientHash, "Sneha Deshmukh", "patient", null],
  ];

  await db.insertMany("departments", [
    ["General Medicine", "GEN-MED", "Primary care and preventive consultations"],
    ["Cardiology", "CARD", "Cardiovascular evaluation and follow-up"],
    ["Pulmonology", "PULM", "Respiratory evaluation and care"],
    ["Endocrinology", "ENDO", "Diabetes, thyroid, and metabolic health"],
  ].map(([name, code, description], index) => ({
    id: ids.departments[index],
    name,
    code,
    description,
    is_active: true,
    created_at: isoNow,
    updated_at: isoNow,
  })));

  await db.insertMany("users", users.map(([email, password_hash, full_name, role, admin_scope], index) => ({
    id: ids.users[index],
    email,
    password_hash,
    full_name,
    role,
    admin_scope,
    is_active: true,
    created_at: isoNow,
    updated_at: isoNow,
  })));

  const doctorInfo = [
    ["Internal Medicine", "MCI-DL-48291", "+91-98100-11223", 0],
    ["Interventional Cardiology", "MCI-MH-77314", "+91-98201-44556", 1],
    ["Pulmonology & Sleep Medicine", "MCI-KA-61905", "+91-98450-77889", 2],
  ] as const;
  await db.insertMany("doctors", doctorInfo.map(([specialty, license_number, phone, index]) => ({
    id: ids.doctors[index],
    user_id: ids.users[index + 1],
    department_id: ids.departments[index],
    full_name: users[index + 1][2],
    email: users[index + 1][0],
    specialty,
    license_number,
    license_number_normalized: license_number.toLowerCase(),
    phone,
    is_active: true,
    created_at: isoNow,
    updated_at: isoNow,
  })));

  const patientInfo = [
    ["PAT-1001", "Aarav Mehta", "1986-04-12", "Male", "+91-98111-22001"],
    ["PAT-1002", "Priya Nair", "1974-09-25", "Female", "+91-98222-33002"],
    ["PAT-1003", "Rohan Kulkarni", "1992-11-08", "Male", "+91-98333-44003"],
    ["PAT-1004", "Sneha Deshmukh", "1981-01-19", "Female", "+91-98444-55004"],
  ] as const;
  await db.insertMany("patients", patientInfo.map(([patient_code, full_name, date_of_birth, gender, phone], index) => ({
    id: ids.patients[index],
    user_id: ids.users[index + 4],
    patient_code,
    full_name,
    date_of_birth,
    gender,
    phone,
    email: users[index + 4][0],
    created_at: isoNow,
    updated_at: isoNow,
  })));

  const rules = [
    {
      name: "Severe Symptom Intensity Reported",
      description: "Flags patient-reported symptom severity of 8 or higher.",
      match_field: "symptoms.severity",
      match_operator: "gte",
      match_value: 8,
      severity_status: "urgent_attention_indicated",
      flag_reason_template: "Patient reported high symptom severity ({{value}}/10) — clinician review prioritized.",
      approved_by: "Dr. Ananya Sharma (Clinical Governance Lead)",
    },
    {
      name: "Cardiopulmonary Warning Keywords",
      description: "Highlights chest pain, shortness of breath, or fainting.",
      match_field: "symptoms.text",
      match_operator: "contains_any",
      match_value: ["chest pain", "shortness of breath", "difficulty breathing", "fainting", "syncope"],
      severity_status: "urgent_attention_indicated",
      flag_reason_template: 'Configured clinical warning symptom mentioned: "{{matched}}".',
      approved_by: "Dr. Rajesh Iyer (Cardiology Lead)",
    },
    {
      name: "Persistent Fever or Red-Flag Respiratory Phrase",
      description: "Flags high fever or persistent respiratory warning terms.",
      match_field: "symptoms.text",
      match_operator: "contains_any",
      match_value: ["high fever", "persistent fever", "blood in sputum", "unexplained weight loss"],
      severity_status: "needs_clinician_review",
      flag_reason_template: 'Configured review symptom reported: "{{matched}}".',
      approved_by: "Dr. Ananya Sharma (Clinical Governance Lead)",
    },
    {
      name: "Medication Side Effects Reported",
      description: "Flags possible medication side effects.",
      match_field: "medications.side_effects",
      match_operator: "contains_any",
      match_value: ["rash", "swelling", "dizziness", "nausea", "palpitations", "bleeding"],
      severity_status: "needs_clinician_review",
      flag_reason_template: 'Patient reported possible medication side effect: "{{matched}}".',
      approved_by: "Dr. Ananya Sharma (Clinical Governance Lead)",
    },
  ];
  await db.insertMany("triage_rules", rules.map((rule, index) => ({
    id: `44444444-4444-4444-8444-44444444440${index + 1}`,
    ...rule,
    department_id: null,
    is_active: true,
    created_at: isoNow,
    updated_at: isoNow,
  })));

  const appointments = [
    { patient: 0, doctor: 0, department: 0, date: `${today}T10:30:00.000Z`, status: "checked_in", intake: "submitted", review: "needs_clinician_review", reviewed: false },
    { patient: 1, doctor: 0, department: 0, date: `${today}T11:15:00.000Z`, status: "scheduled", intake: "submitted", review: "urgent_attention_indicated", reviewed: false },
    { patient: 2, doctor: 0, department: 0, date: `${today}T14:00:00.000Z`, status: "completed", intake: "submitted", review: "routine_review", reviewed: true },
    { patient: 3, doctor: 1, department: 1, date: `${tomorrow}T09:30:00.000Z`, status: "scheduled", intake: "pending", review: "routine_review", reviewed: false },
  ];
  await db.insertMany("appointments", appointments.map((appointment, index) => ({
    id: ids.appointments[index],
    patient_id: ids.patients[appointment.patient],
    doctor_id: ids.doctors[appointment.doctor],
    department_id: ids.departments[appointment.department],
    appointment_date: appointment.date,
    status: appointment.status,
    intake_status: appointment.intake,
    review_status: appointment.review,
    reviewed_by_doctor: appointment.reviewed,
    reviewed_at: appointment.reviewed ? isoNow : null,
    created_at: isoNow,
    updated_at: isoNow,
  })));

  const chiefComplaints = [
    {
      primaryReason: "Persistent fatigue and intermittent evening fever",
      mainConcern: "Feeling unusually tired during work with low-grade evening fever",
      consultationGoals: "Understand which blood tests are needed",
    },
    {
      primaryReason: "Exertional chest tightness and shortness of breath",
      mainConcern: "Chest discomfort while climbing stairs over the last 3 days",
      consultationGoals: "Evaluate chest pain and review blood pressure medication",
    },
    {
      primaryReason: "Annual preventive health check-up",
      mainConcern: "Routine wellness review and cholesterol lab discussion",
      consultationGoals: "Confirm healthy lifestyle targets and screening schedule",
    },
  ];
  const symptomData = [
    [{ name: "High fever episodes in evening", onsetDate: "10 days ago", duration: "10 days", severity: 6, frequency: "Daily in the evenings", associatedSymptoms: "Mild body ache and night sweats", aggravatingFactors: "Long work hours", relievingFactors: "Rest and hydration", status: "reported" }],
    [{ name: "Chest pain and shortness of breath on exertion", onsetDate: "3 days ago", duration: "Episodes lasting 10-15 minutes", severity: 8, frequency: "Triggered daily by climbing stairs", associatedSymptoms: "Lightheadedness and mild sweating", aggravatingFactors: "Physical exertion", relievingFactors: "Rest", status: "reported" }],
    [{ name: "Mild seasonal nasal congestion", onsetDate: "1 week ago", duration: "7 days", severity: 2, frequency: "Morning only", associatedSymptoms: "Occasional sneezing", aggravatingFactors: "Dust exposure", relievingFactors: "Saline rinse", status: "reported" }],
  ];
  const intakeIds = ids.intakes;
  const intakeAppointments = [0, 1, 2];
  await db.insertMany("intake_forms", intakeAppointments.map((patientIndex) => {
    const appointment = appointments[patientIndex];
    return {
      id: intakeIds[patientIndex],
      appointment_id: ids.appointments[patientIndex],
      patient_id: ids.patients[patientIndex],
      schema_version: 1,
      submission_status: "submitted",
      chief_complaint: chiefComplaints[patientIndex],
      symptoms: symptomData[patientIndex],
      additional_info: {
        smokingStatus: "Non-smoker",
        alcoholUse: "None reported",
        exerciseLevel: "Light activity",
        sleepQuality: "Fair",
        otherConcerns: "",
        questionsForDoctor: "What follow-up is recommended?",
      },
      raw_responses: { source: "synthetic_demo_seed" },
      missing_fields: [],
      inconsistencies: [],
      completion_duration_seconds: 240,
      submitted_at: isoNow,
      created_at: isoNow,
      updated_at: isoNow,
    };
  }));

  await db.insertMany("medical_histories", intakeAppointments.map((patientIndex) => ({
    id: `88888888-8888-4888-8888-88888888880${patientIndex + 1}`,
    intake_form_id: intakeIds[patientIndex],
    patient_id: ids.patients[patientIndex],
    diagnosed_conditions: patientIndex === 0 ? ["Type 2 Diabetes Mellitus (diagnosed 2021)"] :
      patientIndex === 1 ? ["Hypertension (diagnosed 2018)", "Dyslipidemia"] : [],
    previous_hospitalizations: [],
    previous_surgeries: patientIndex === 0 ? ["Appendectomy (2014)"] : [],
    family_medical_history: patientIndex === 2 ? "Mother has hypothyroidism" : "",
    unknown_status: {},
    created_at: isoNow,
    updated_at: isoNow,
  })));

  await db.insertMany("medications", [
    {
      id: "99999999-9999-4999-8999-999999999901",
      intake_form_id: intakeIds[0],
      patient_id: ids.patients[0],
      medication_name: "Metformin",
      dosage: "500 mg",
      frequency: "Twice daily after meals",
      reason: "Blood sugar control",
      adherence: "Takes regularly most days",
      side_effects: "Mild nausea if taken on empty stomach",
      is_unknown: false,
      created_at: isoNow,
      updated_at: isoNow,
    },
    {
      id: "99999999-9999-4999-8999-999999999902",
      intake_form_id: intakeIds[1],
      patient_id: ids.patients[1],
      medication_name: "Amlodipine",
      dosage: "5 mg",
      frequency: "Once daily in morning",
      reason: "Hypertension",
      adherence: "Missed 2 doses last week",
      side_effects: "Mild ankle swelling",
      is_unknown: false,
      created_at: isoNow,
      updated_at: isoNow,
    },
  ]);
  await db.insertMany("allergies", [
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", intake_form_id: intakeIds[0], patient_id: ids.patients[0], allergen: "Sulfa drugs", allergy_type: "Medication", reaction: "Skin rash", allergy_status: "known", created_at: isoNow, updated_at: isoNow },
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", intake_form_id: intakeIds[1], patient_id: ids.patients[1], allergen: "No known allergies", allergy_type: "None", reaction: "None reported", allergy_status: "none_known", created_at: isoNow, updated_at: isoNow },
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", intake_form_id: intakeIds[2], patient_id: ids.patients[2], allergen: "No known allergies", allergy_type: "None", reaction: "None reported", allergy_status: "none_known", created_at: isoNow, updated_at: isoNow },
  ]);

  await db.insertMany("triage_flags", [
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
      appointment_id: ids.appointments[0],
      intake_form_id: intakeIds[0],
      rule_id: "44444444-4444-4444-8444-444444444403",
      flag_type: "clinical_rule",
      severity_status: "needs_clinician_review",
      reason: 'Configured review symptom reported: "high fever".',
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
      appointment_id: ids.appointments[0],
      intake_form_id: intakeIds[0],
      rule_id: "44444444-4444-4444-8444-444444444404",
      flag_type: "clinical_rule",
      severity_status: "needs_clinician_review",
      reason: 'Patient reported possible medication side effect: "nausea".',
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
      appointment_id: ids.appointments[1],
      intake_form_id: intakeIds[1],
      rule_id: "44444444-4444-4444-8444-444444444401",
      flag_type: "clinical_rule",
      severity_status: "urgent_attention_indicated",
      reason: "Patient reported high symptom severity (8/10) — clinician review prioritized.",
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4",
      appointment_id: ids.appointments[1],
      intake_form_id: intakeIds[1],
      rule_id: "44444444-4444-4444-8444-444444444402",
      flag_type: "clinical_rule",
      severity_status: "urgent_attention_indicated",
      reason: 'Configured clinical warning symptom mentioned: "chest pain, shortness of breath".',
    },
  ].map((flag) => ({
    ...flag,
    details: {},
    is_resolved: false,
    resolved_by: null,
    created_at: isoNow,
    updated_at: isoNow,
  })));

  await db.insertOne("patient_briefs", {
    id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
    appointment_id: ids.appointments[2],
    intake_form_id: intakeIds[2],
    doctor_id: ids.doctors[0],
    version: 1,
    status: "approved",
    provider_name: "demo_synthesizer",
    model_name: "structured-template-v1",
    is_demo_fallback: true,
    structured_content: {
      label: "AI Draft Brief (Approved by Clinician)",
      generatedAt: isoNow,
      patientInformation: {
        patientCode: "PAT-1003",
        fullName: "Rohan Kulkarni",
        dateOfBirth: "1992-11-08",
        gender: "Male",
        contact: "rohan.k@medintake.demo",
        sourceNote: "Patient-reported demographics; verify identity at check-in.",
      },
      appointmentInformation: {
        appointmentId: ids.appointments[2],
        appointmentDate: `${today}T14:00:00.000Z`,
        department: "General Medicine",
        assignedDoctor: "Dr. Ananya Sharma",
      },
      chiefComplaint: "Annual preventive health check-up",
      presentingSymptoms: symptomData[2].map((symptom) => symptom.name),
      symptomOnsetAndDuration: "Started 1 week ago; duration 7 days.",
      symptomSeverityAsReported: "2/10 (patient-reported).",
      relevantMedicalHistory: ["Mother has hypothyroidism (patient-reported)"],
      currentMedications: ["None reported"],
      knownAllergiesAndReactions: ["No known allergies (patient-reported)"],
      previousSurgeries: ["None reported"],
      missingOrInconsistentInformation: ["None identified"],
      configuredClinicalWarningFlags: ["None triggered"],
      consultationGoalsAndQuestions: [
        "Goal: Confirm healthy lifestyle targets and preventive screening schedule",
        "Question: What follow-up is recommended?",
      ],
      clinicalDisclaimer: "AI-assisted pre-visit brief. Not a diagnosis or treatment recommendation. Clinician verification required.",
    },
    clinician_notes: "Reviewed and verified with patient during preventive consultation.",
    generated_at: isoNow,
    approved_at: isoNow,
    approved_by: ids.doctors[0],
    created_at: isoNow,
    updated_at: isoNow,
  });

  await db.insertMany("consents", intakeAppointments.map((patientIndex) => ({
    id: `dddddddd-dddd-4ddd-8ddd-ddddddddddd${patientIndex + 1}`,
    patient_id: ids.patients[patientIndex],
    intake_form_id: intakeIds[patientIndex],
    consent_type: "dpdp_previsit_intake_and_ai_brief",
    consent_version: "1.0",
    consent_given: true,
    consent_text: "I consent to MedIntake processing my submitted health responses to prepare a clinician-reviewed pre-visit summary.",
    ip_address: "127.0.0.1",
    user_agent: "MedIntake Seed",
    consented_at: isoNow,
    created_at: isoNow,
    updated_at: isoNow,
  })));

  await db.insertOne("questionnaire_configs", {
    id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1",
    department_id: null,
    version: 1,
    title: "Standard Outpatient Pre-Visit Intake (v1)",
    steps_config: DEFAULT_QUESTIONNAIRE_STEPS,
    is_active: true,
    created_at: isoNow,
    updated_at: isoNow,
  });
  await db.insertOne("audit_logs", {
    id: "ffffffff-ffff-4fff-8fff-fffffffffff1",
    actor_user_id: ids.users[0],
    actor_role: "admin",
    action: "SYSTEM_SEED_INITIALIZED",
    entity_type: "system",
    entity_id: null,
    details: { note: "Synthetic demo environment initialized" },
    created_at: isoNow,
    updated_at: isoNow,
  });
}
