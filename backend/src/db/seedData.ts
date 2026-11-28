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
  const existingDept = await db.queryOne<{ count: number | string }>(
    "SELECT COUNT(*) as count FROM departments"
  );
  if (existingDept && Number(existingDept.count) > 0) {
    return;
  }

  const now = new Date();
  const isoNow = now.toISOString();
  const todayStr = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);

  // Departments
  const depts = [
    {
      id: "11111111-1111-4111-8111-111111111101",
      name: "General Medicine",
      code: "GEN-MED",
      description: "Primary care, acute fever, chronic disease management, and preventive consultations",
    },
    {
      id: "11111111-1111-4111-8111-111111111102",
      name: "Cardiology",
      code: "CARD",
      description: "Cardiovascular evaluation, hypertension, chest symptoms, and ECG follow-up",
    },
    {
      id: "11111111-1111-4111-8111-111111111103",
      name: "Pulmonology",
      code: "PULM",
      description: "Respiratory evaluation, chronic cough, asthma, and shortness of breath",
    },
    {
      id: "11111111-1111-4111-8111-111111111104",
      name: "Endocrinology",
      code: "ENDO",
      description: "Diabetes management, thyroid disorders, and metabolic health",
    },
  ];

  for (const d of depts) {
    await db.execute(
      `INSERT INTO departments (id, name, code, description, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, TRUE, $5, $6)`,
      [d.id, d.name, d.code, d.description, isoNow, isoNow]
    );
  }

  // Users (Admin, Doctors, Patients)
  const [adminHash, doctorHash, patientHash] = await Promise.all([
    hashPassword("AdminDemo@2026"),
    hashPassword("DoctorDemo@2026"),
    hashPassword("PatientDemo@2026"),
  ]);

  const users = [
    {
      id: "22222222-2222-4222-8222-222222222201",
      email: "admin@medintake.demo",
      hash: adminHash,
      name: "Vikram Malhotra",
      role: "admin",
      scope: "super_admin",
    },
    {
      id: "22222222-2222-4222-8222-222222222202",
      email: "dr.sharma@medintake.demo",
      hash: doctorHash,
      name: "Dr. Ananya Sharma",
      role: "doctor",
      scope: null,
    },
    {
      id: "22222222-2222-4222-8222-222222222203",
      email: "dr.iyer@medintake.demo",
      hash: doctorHash,
      name: "Dr. Rajesh Iyer",
      role: "doctor",
      scope: null,
    },
    {
      id: "22222222-2222-4222-8222-222222222204",
      email: "dr.menon@medintake.demo",
      hash: doctorHash,
      name: "Dr. Kavita Menon",
      role: "doctor",
      scope: null,
    },
    {
      id: "22222222-2222-4222-8222-222222222205",
      email: "patient@medintake.demo",
      hash: patientHash,
      name: "Aarav Mehta",
      role: "patient",
      scope: null,
    },
    {
      id: "22222222-2222-4222-8222-222222222206",
      email: "priya.nair@medintake.demo",
      hash: patientHash,
      name: "Priya Nair",
      role: "patient",
      scope: null,
    },
    {
      id: "22222222-2222-4222-8222-222222222207",
      email: "rohan.k@medintake.demo",
      hash: patientHash,
      name: "Rohan Kulkarni",
      role: "patient",
      scope: null,
    },
    {
      id: "22222222-2222-4222-8222-222222222208",
      email: "sneha.d@medintake.demo",
      hash: patientHash,
      name: "Sneha Deshmukh",
      role: "patient",
      scope: null,
    },
  ];

  for (const u of users) {
    await db.execute(
      `INSERT INTO users (id, auth_user_id, email, password_hash, full_name, role, admin_scope, is_active, created_at, updated_at)
       VALUES ($1, NULL, $2, $3, $4, $5, $6, TRUE, $7, $8)`,
      [u.id, u.email, u.hash, u.name, u.role, u.scope, isoNow, isoNow]
    );
  }

  // Doctors
  const doctors = [
    {
      id: "33333333-3333-4333-8333-333333333301",
      userId: "22222222-2222-4222-8222-222222222202",
      deptId: "11111111-1111-4111-8111-111111111101",
      name: "Dr. Ananya Sharma",
      email: "dr.sharma@medintake.demo",
      specialty: "Internal Medicine",
      license: "MCI-DL-48291",
      phone: "+91-98100-11223",
    },
    {
      id: "33333333-3333-4333-8333-333333333302",
      userId: "22222222-2222-4222-8222-222222222203",
      deptId: "11111111-1111-4111-8111-111111111102",
      name: "Dr. Rajesh Iyer",
      email: "dr.iyer@medintake.demo",
      specialty: "Interventional Cardiology",
      license: "MCI-MH-77314",
      phone: "+91-98201-44556",
    },
    {
      id: "33333333-3333-4333-8333-333333333303",
      userId: "22222222-2222-4222-8222-222222222204",
      deptId: "11111111-1111-4111-8111-111111111103",
      name: "Dr. Kavita Menon",
      email: "dr.menon@medintake.demo",
      specialty: "Pulmonology & Sleep Medicine",
      license: "MCI-KA-61905",
      phone: "+91-98450-77889",
    },
  ];

  for (const doc of doctors) {
    await db.execute(
      `INSERT INTO doctors (id, user_id, department_id, full_name, email, specialty, license_number, phone, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, $9, $10)`,
      [doc.id, doc.userId, doc.deptId, doc.name, doc.email, doc.specialty, doc.license, doc.phone, isoNow, isoNow]
    );
  }

  // Patients (synthetic demo profiles)
  const patients = [
    {
      id: "55555555-5555-4555-8555-555555555501",
      userId: "22222222-2222-4222-8222-222222222205",
      code: "PAT-1001",
      name: "Aarav Mehta",
      dob: "1986-04-12",
      gender: "Male",
      phone: "+91-98111-22001",
      email: "patient@medintake.demo",
    },
    {
      id: "55555555-5555-4555-8555-555555555502",
      userId: "22222222-2222-4222-8222-222222222206",
      code: "PAT-1002",
      name: "Priya Nair",
      dob: "1974-09-25",
      gender: "Female",
      phone: "+91-98222-33002",
      email: "priya.nair@medintake.demo",
    },
    {
      id: "55555555-5555-4555-8555-555555555503",
      userId: "22222222-2222-4222-8222-222222222207",
      code: "PAT-1003",
      name: "Rohan Kulkarni",
      dob: "1992-11-08",
      gender: "Male",
      phone: "+91-98333-44003",
      email: "rohan.k@medintake.demo",
    },
    {
      id: "55555555-5555-4555-8555-555555555504",
      userId: "22222222-2222-4222-8222-222222222208",
      code: "PAT-1004",
      name: "Sneha Deshmukh",
      dob: "1981-01-19",
      gender: "Female",
      phone: "+91-98444-55004",
      email: "sneha.d@medintake.demo",
    },
  ];

  for (const p of patients) {
    await db.execute(
      `INSERT INTO patients (id, user_id, patient_code, full_name, date_of_birth, gender, phone, email, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [p.id, p.userId, p.code, p.name, p.dob, p.gender, p.phone, p.email, isoNow, isoNow]
    );
  }

  // Triage Rules
  const rules = [
    {
      id: "44444444-4444-4444-8444-444444444401",
      name: "Severe Symptom Intensity Reported",
      description: "Flags cases where patient-reported symptom severity is 8 or higher on a 1-10 scale.",
      matchField: "symptoms.severity",
      matchOperator: "gte",
      matchValue: JSON.stringify(8),
      severityStatus: "urgent_attention_indicated",
      template: "Patient reported high symptom severity ({{value}}/10) — clinician review prioritized.",
      approvedBy: "Dr. Ananya Sharma (Clinical Governance Lead)",
    },
    {
      id: "44444444-4444-4444-8444-444444444402",
      name: "Cardiopulmonary Warning Keywords",
      description: "Clinician-configured keyword rule highlighting chest pain, shortness of breath, or fainting.",
      matchField: "symptoms.text",
      matchOperator: "contains_any",
      matchValue: JSON.stringify(["chest pain", "shortness of breath", "difficulty breathing", "fainting", "syncope"]),
      severityStatus: "urgent_attention_indicated",
      template: 'Configured clinical warning symptom mentioned: "{{matched}}".',
      approvedBy: "Dr. Rajesh Iyer (Cardiology Lead)",
    },
    {
      id: "44444444-4444-4444-8444-444444444403",
      name: "Persistent Fever or Red-Flag Respiratory Phrase",
      description: "Flags high fever or persistent respiratory warning terms for clinician assessment.",
      matchField: "symptoms.text",
      matchOperator: "contains_any",
      matchValue: JSON.stringify(["high fever", "persistent fever", "blood in sputum", "unexplained weight loss"]),
      severityStatus: "needs_clinician_review",
      template: 'Configured review symptom reported: "{{matched}}".',
      approvedBy: "Dr. Ananya Sharma (Clinical Governance Lead)",
    },
    {
      id: "44444444-4444-4444-8444-444444444404",
      name: "Medication Side Effects Reported",
      description: "Flags active medication side effects reported by the patient.",
      matchField: "medications.side_effects",
      matchOperator: "contains_any",
      matchValue: JSON.stringify(["rash", "swelling", "dizziness", "nausea", "palpitations", "bleeding"]),
      severityStatus: "needs_clinician_review",
      template: 'Patient reported possible medication side effect: "{{matched}}".',
      approvedBy: "Dr. Ananya Sharma (Clinical Governance Lead)",
    },
  ];

  for (const r of rules) {
    await db.execute(
      `INSERT INTO triage_rules (id, name, description, department_id, match_field, match_operator, match_value, severity_status, flag_reason_template, approved_by, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, $8, $9, TRUE, $10, $11)`,
      [r.id, r.name, r.description, r.matchField, r.matchOperator, r.matchValue, r.severityStatus, r.template, r.approvedBy, isoNow, isoNow]
    );
  }

  // Appointments
  const appointments = [
    {
      id: "66666666-6666-4666-8666-666666666601",
      patientId: "55555555-5555-4555-8555-555555555501",
      doctorId: "33333333-3333-4333-8333-333333333301",
      deptId: "11111111-1111-4111-8111-111111111101",
      date: `${todayStr}T10:30:00.000Z`,
      status: "checked_in",
      intakeStatus: "submitted",
      reviewStatus: "needs_clinician_review",
      reviewed: 0,
    },
    {
      id: "66666666-6666-4666-8666-666666666602",
      patientId: "55555555-5555-4555-8555-555555555502",
      doctorId: "33333333-3333-4333-8333-333333333301",
      deptId: "11111111-1111-4111-8111-111111111101",
      date: `${todayStr}T11:15:00.000Z`,
      status: "scheduled",
      intakeStatus: "submitted",
      reviewStatus: "urgent_attention_indicated",
      reviewed: 0,
    },
    {
      id: "66666666-6666-4666-8666-666666666603",
      patientId: "55555555-5555-4555-8555-555555555503",
      doctorId: "33333333-3333-4333-8333-333333333301",
      deptId: "11111111-1111-4111-8111-111111111101",
      date: `${todayStr}T14:00:00.000Z`,
      status: "completed",
      intakeStatus: "submitted",
      reviewStatus: "routine_review",
      reviewed: 1,
    },
    {
      id: "66666666-6666-4666-8666-666666666604",
      patientId: "55555555-5555-4555-8555-555555555504",
      doctorId: "33333333-3333-4333-8333-333333333302",
      deptId: "11111111-1111-4111-8111-111111111102",
      date: `${tomorrow}T09:30:00.000Z`,
      status: "scheduled",
      intakeStatus: "pending",
      reviewStatus: "routine_review",
      reviewed: 0,
    },
  ];

  for (const a of appointments) {
    await db.execute(
      `INSERT INTO appointments (id, patient_id, doctor_id, department_id, appointment_date, status, intake_status, review_status, reviewed_by_doctor, reviewed_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        a.id,
        a.patientId,
        a.doctorId,
        a.deptId,
        a.date,
        a.status,
        a.intakeStatus,
        a.reviewStatus,
        Boolean(a.reviewed),
        a.reviewed ? isoNow : null,
        isoNow,
        isoNow,
      ]
    );
  }

  // Submitted Intake Forms for PAT-1001, PAT-1002, PAT-1003
  const intake1Id = "77777777-7777-4777-8777-777777777701";
  const intake2Id = "77777777-7777-4777-8777-777777777702";
  const intake3Id = "77777777-7777-4777-8777-777777777703";

  await db.execute(
    `INSERT INTO intake_forms (id, appointment_id, patient_id, schema_version, submission_status, chief_complaint, symptoms, additional_info, raw_responses, missing_fields, inconsistencies, completion_duration_seconds, submitted_at, created_at, updated_at)
     VALUES ($1, $2, $3, 1, 'submitted', $4, $5, $6, $7, $8, $9, 285, $10, $11, $12)`,
    [
      intake1Id,
      "66666666-6666-4666-8666-666666666601",
      "55555555-5555-4555-8555-555555555501",
      JSON.stringify({
        primaryReason: "Persistent fatigue and intermittent evening fever",
        mainConcern: "Feeling unusually tired during work for 10 days with low-grade evening fever",
        consultationGoals: "Understand which blood tests are needed and review current Metformin dosage",
      }),
      JSON.stringify([
        {
          name: "High fever episodes in evening",
          onsetDate: "10 days ago",
          duration: "10 days",
          severity: 6,
          frequency: "Daily in the evenings",
          associatedSymptoms: "Mild body ache and night sweats",
          aggravatingFactors: "Long work hours",
          relievingFactors: "Rest and hydration",
          status: "reported",
        },
      ]),
      JSON.stringify({
        smokingStatus: "Non-smoker",
        alcoholUse: "Occasional",
        exerciseLevel: "Light walking 2x/week",
        sleepQuality: "Disturbed due to night sweats",
        otherConcerns: "Appetite has decreased slightly",
        questionsForDoctor: "Should I continue my current diabetes medication if my appetite is low?",
      }),
      JSON.stringify({ source: "synthetic_demo_seed" }),
      JSON.stringify(["Family medical history not specified"]),
      JSON.stringify([]),
      isoNow,
      isoNow,
      isoNow,
    ]
  );

  await db.execute(
    `INSERT INTO medical_histories (id, intake_form_id, patient_id, diagnosed_conditions, previous_hospitalizations, previous_surgeries, family_medical_history, unknown_status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      "88888888-8888-4888-8888-888888888801",
      intake1Id,
      "55555555-5555-4555-8555-555555555501",
      JSON.stringify(["Type 2 Diabetes Mellitus (diagnosed 2021)"]),
      JSON.stringify([]),
      JSON.stringify(["Appendectomy (2014)"]),
      "",
      JSON.stringify({ familyMedicalHistory: "unknown" }),
      isoNow,
      isoNow,
    ]
  );

  await db.execute(
    `INSERT INTO medications (id, intake_form_id, patient_id, medication_name, dosage, frequency, reason, adherence, side_effects, is_unknown, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, FALSE, $10, $11)`,
    [
      "99999999-9999-4999-8999-999999999901",
      intake1Id,
      "55555555-5555-4555-8555-555555555501",
      "Metformin",
      "500 mg",
      "Twice daily after meals",
      "Blood sugar control",
      "Takes regularly most days",
      "Mild nausea if taken on empty stomach",
      isoNow,
      isoNow,
    ]
  );

  await db.execute(
    `INSERT INTO allergies (id, intake_form_id, patient_id, allergen, allergy_type, reaction, allergy_status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'known', $7, $8)`,
    [
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      intake1Id,
      "55555555-5555-4555-8555-555555555501",
      "Sulfa drugs",
      "Medication",
      "Skin rash",
      isoNow,
      isoNow,
    ]
  );

  // Intake 2 (Urgent attention indicated)
  await db.execute(
    `INSERT INTO intake_forms (id, appointment_id, patient_id, schema_version, submission_status, chief_complaint, symptoms, additional_info, raw_responses, missing_fields, inconsistencies, completion_duration_seconds, submitted_at, created_at, updated_at)
     VALUES ($1, $2, $3, 1, 'submitted', $4, $5, $6, $7, $8, $9, 310, $10, $11, $12)`,
    [
      intake2Id,
      "66666666-6666-4666-8666-666666666602",
      "55555555-5555-4555-8555-555555555502",
      JSON.stringify({
        primaryReason: "Exertional chest tightness and shortness of breath",
        mainConcern: "Chest discomfort while climbing stairs over the last 3 days",
        consultationGoals: "Evaluate chest pain and review blood pressure medication",
      }),
      JSON.stringify([
        {
          name: "Chest pain and shortness of breath on exertion",
          onsetDate: "3 days ago",
          duration: "Episodes lasting 10-15 minutes",
          severity: 8,
          frequency: "Triggered daily by climbing stairs",
          associatedSymptoms: "Lightheadedness and mild sweating",
          aggravatingFactors: "Physical exertion and walking uphill",
          relievingFactors: "Sitting down and resting",
          status: "reported",
        },
      ]),
      JSON.stringify({
        smokingStatus: "Never smoked",
        alcoholUse: "None",
        exerciseLevel: "Sedentary recently due to discomfort",
        sleepQuality: "Fair",
        otherConcerns: "Missed two doses of blood pressure tablet last week",
        questionsForDoctor: "Do I need an ECG or stress test today?",
      }),
      JSON.stringify({ source: "synthetic_demo_seed" }),
      JSON.stringify([]),
      JSON.stringify([]),
      isoNow,
      isoNow,
      isoNow,
    ]
  );

  await db.execute(
    `INSERT INTO medical_histories (id, intake_form_id, patient_id, diagnosed_conditions, previous_hospitalizations, previous_surgeries, family_medical_history, unknown_status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      "88888888-8888-4888-8888-888888888802",
      intake2Id,
      "55555555-5555-4555-8555-555555555502",
      JSON.stringify(["Hypertension (diagnosed 2018)", "Dyslipidemia"]),
      JSON.stringify([]),
      JSON.stringify(["Cesarean section (2004)"]),
      "Father had coronary artery disease at age 58",
      JSON.stringify({}),
      isoNow,
      isoNow,
    ]
  );

  await db.execute(
    `INSERT INTO medications (id, intake_form_id, patient_id, medication_name, dosage, frequency, reason, adherence, side_effects, is_unknown, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, FALSE, $10, $11)`,
    [
      "99999999-9999-4999-8999-999999999902",
      intake2Id,
      "55555555-5555-4555-8555-555555555502",
      "Amlodipine",
      "5 mg",
      "Once daily in morning",
      "Hypertension",
      "Missed 2 doses last week",
      "Mild ankle swelling",
      isoNow,
      isoNow,
    ]
  );

  await db.execute(
    `INSERT INTO allergies (id, intake_form_id, patient_id, allergen, allergy_type, reaction, allergy_status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'none_known', $7, $8)`,
    [
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      intake2Id,
      "55555555-5555-4555-8555-555555555502",
      "No known allergies",
      "None",
      "None reported",
      isoNow,
      isoNow,
    ]
  );

  // Intake 3 (Routine & Approved Brief)
  await db.execute(
    `INSERT INTO intake_forms (id, appointment_id, patient_id, schema_version, submission_status, chief_complaint, symptoms, additional_info, raw_responses, missing_fields, inconsistencies, completion_duration_seconds, submitted_at, created_at, updated_at)
     VALUES ($1, $2, $3, 1, 'submitted', $4, $5, $6, $7, $8, $9, 210, $10, $11, $12)`,
    [
      intake3Id,
      "66666666-6666-4666-8666-666666666603",
      "55555555-5555-4555-8555-555555555503",
      JSON.stringify({
        primaryReason: "Annual preventive health check-up",
        mainConcern: "Routine wellness review and cholesterol lab discussion",
        consultationGoals: "Confirm healthy lifestyle targets and preventive screening schedule",
      }),
      JSON.stringify([
        {
          name: "Mild seasonal nasal congestion",
          onsetDate: "1 week ago",
          duration: "7 days",
          severity: 2,
          frequency: "Morning only",
          associatedSymptoms: "Occasional sneezing",
          aggravatingFactors: "Dust exposure",
          relievingFactors: "Saline rinse",
          status: "reported",
        },
      ]),
      JSON.stringify({
        smokingStatus: "Non-smoker",
        alcoholUse: "None",
        exerciseLevel: "Runs 4x/week",
        sleepQuality: "Good (7-8 hours)",
        otherConcerns: "None",
        questionsForDoctor: "Are annual lipid panels recommended at my age?",
      }),
      JSON.stringify({ source: "synthetic_demo_seed" }),
      JSON.stringify([]),
      JSON.stringify([]),
      isoNow,
      isoNow,
      isoNow,
    ]
  );

  await db.execute(
    `INSERT INTO medical_histories (id, intake_form_id, patient_id, diagnosed_conditions, previous_hospitalizations, previous_surgeries, family_medical_history, unknown_status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      "88888888-8888-4888-8888-888888888803",
      intake3Id,
      "55555555-5555-4555-8555-555555555503",
      JSON.stringify([]),
      JSON.stringify([]),
      JSON.stringify([]),
      "Mother has hypothyroidism",
      JSON.stringify({ diagnosedConditions: "none" }),
      isoNow,
      isoNow,
    ]
  );

  await db.execute(
    `INSERT INTO allergies (id, intake_form_id, patient_id, allergen, allergy_type, reaction, allergy_status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'none_known', $7, $8)`,
    [
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
      intake3Id,
      "55555555-5555-4555-8555-555555555503",
      "No known allergies",
      "None",
      "None reported",
      isoNow,
      isoNow,
    ]
  );

  // Triage Flags for Intake 1 & Intake 2
  const flags = [
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
      apptId: "66666666-6666-4666-8666-666666666601",
      intakeId: intake1Id,
      ruleId: "44444444-4444-4444-8444-444444444403",
      type: "clinical_rule",
      severity: "needs_clinician_review",
      reason: 'Configured review symptom reported: "high fever".',
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
      apptId: "66666666-6666-4666-8666-666666666601",
      intakeId: intake1Id,
      ruleId: "44444444-4444-4444-8444-444444444404",
      type: "clinical_rule",
      severity: "needs_clinician_review",
      reason: 'Patient reported possible medication side effect: "nausea".',
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
      apptId: "66666666-6666-4666-8666-666666666602",
      intakeId: intake2Id,
      ruleId: "44444444-4444-4444-8444-444444444401",
      type: "clinical_rule",
      severity: "urgent_attention_indicated",
      reason: "Patient reported high symptom severity (8/10) — clinician review prioritized.",
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4",
      apptId: "66666666-6666-4666-8666-666666666602",
      intakeId: intake2Id,
      ruleId: "44444444-4444-4444-8444-444444444402",
      type: "clinical_rule",
      severity: "urgent_attention_indicated",
      reason: 'Configured clinical warning symptom mentioned: "chest pain, shortness of breath".',
    },
  ];

  for (const f of flags) {
    await db.execute(
      `INSERT INTO triage_flags (id, appointment_id, intake_form_id, rule_id, flag_type, severity_status, reason, details, is_resolved, resolved_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, '{}', FALSE, NULL, $8, $9)`,
      [f.id, f.apptId, f.intakeId, f.ruleId, f.type, f.severity, f.reason, isoNow, isoNow]
    );
  }

  // Approved Brief for PAT-1003
  await db.execute(
    `INSERT INTO patient_briefs (id, appointment_id, intake_form_id, doctor_id, version, status, provider_name, model_name, is_demo_fallback, structured_content, clinician_notes, generated_at, approved_at, approved_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 1, 'approved', 'demo_synthesizer', 'structured-template-v1', TRUE, $5, $6, $7, $8, $9, $10, $11)`,
    [
      "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
      "66666666-6666-4666-8666-666666666603",
      intake3Id,
      "33333333-3333-4333-8333-333333333301",
      JSON.stringify({
        label: "AI Draft Brief (Approved by Clinician)",
        generatedAt: isoNow,
        patientInformation: {
          patientCode: "PAT-1003",
          fullName: "Rohan Kulkarni",
          dateOfBirth: "1992-11-08",
          gender: "Male",
          contact: "+91-98333-44003 | rohan.k@medintake.demo",
          sourceNote: "Patient-reported demographics; verify identity at check-in.",
        },
        appointmentInformation: {
          appointmentId: "66666666-6666-4666-8666-666666666603",
          appointmentDate: `${todayStr}T14:00:00.000Z`,
          department: "General Medicine",
          assignedDoctor: "Dr. Ananya Sharma",
        },
        chiefComplaint: "Annual preventive health check-up; routine wellness review and cholesterol lab discussion.",
        presentingSymptoms: [
          "Mild seasonal nasal congestion (severity 2/10, morning only, associated with occasional sneezing)",
        ],
        symptomOnsetAndDuration: "Started 1 week ago; duration 7 days.",
        symptomSeverityAsReported: "2/10 (patient-reported).",
        relevantMedicalHistory: [
          "Diagnosed conditions: None reported",
          "Previous hospitalizations: None reported",
          "Family medical history: Mother has hypothyroidism (patient-reported)",
        ],
        currentMedications: ["None reported"],
        knownAllergiesAndReactions: ["No known allergies (patient-reported)"],
        previousSurgeries: ["None reported"],
        missingOrInconsistentInformation: ["None identified"],
        configuredClinicalWarningFlags: ["None triggered"],
        consultationGoalsAndQuestions: [
          "Goal: Confirm healthy lifestyle targets and preventive screening schedule",
          "Question: Are annual lipid panels recommended at my age?",
        ],
        clinicalDisclaimer:
          "AI-assisted pre-visit brief generated strictly from patient-reported responses. Not a diagnosis or treatment recommendation. Clinician verification required.",
      }),
      "Reviewed and verified with patient during preventive consultation.",
      isoNow,
      isoNow,
      "33333333-3333-4333-8333-333333333301",
      isoNow,
      isoNow,
    ]
  );

  // Consents
  const consents = [
    ["dddddddd-dddd-4ddd-8ddd-ddddddddddd1", "55555555-5555-4555-8555-555555555501", intake1Id],
    ["dddddddd-dddd-4ddd-8ddd-ddddddddddd2", "55555555-5555-4555-8555-555555555502", intake2Id],
    ["dddddddd-dddd-4ddd-8ddd-ddddddddddd3", "55555555-5555-4555-8555-555555555503", intake3Id],
  ];
  for (const [cid, pid, iid] of consents) {
    await db.execute(
      `INSERT INTO consents (id, patient_id, intake_form_id, consent_type, consent_version, consent_given, consent_text, ip_address, user_agent, consented_at, created_at, updated_at)
       VALUES ($1, $2, $3, 'dpdp_previsit_intake_and_ai_brief', '1.0', TRUE, $4, '127.0.0.1', 'MedIntake Seed', $5, $6, $7)`,
      [
        cid,
        pid,
        iid,
        "I consent to MedIntake processing my submitted health responses to prepare a clinician-reviewed pre-visit summary.",
        isoNow,
        isoNow,
        isoNow,
      ]
    );
  }

  // Questionnaire config
  await db.execute(
    `INSERT INTO questionnaire_configs (id, department_id, version, title, steps_config, is_active, created_at, updated_at)
     VALUES ($1, NULL, 1, 'Standard Outpatient Pre-Visit Intake (v1)', $2, TRUE, $3, $4)`,
    [
      "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1",
      JSON.stringify(DEFAULT_QUESTIONNAIRE_STEPS),
      isoNow,
      isoNow,
    ]
  );

  // Initial Audit Log
  await db.execute(
    `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, entity_type, entity_id, details, created_at, updated_at)
     VALUES ($1, $2, 'admin', 'SYSTEM_SEED_INITIALIZED', 'system', NULL, $3, $4, $5)`,
    [
      "ffffffff-ffff-4fff-8fff-fffffffffff1",
      "22222222-2222-4222-8222-222222222201",
      JSON.stringify({ note: "Synthetic demo environment initialized" }),
      isoNow,
      isoNow,
    ]
  );
}
