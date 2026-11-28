import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../app";
import { createTestDb, DbClient } from "../db";
import { env } from "../config/env";

let server: http.Server;
let baseUrl: string;
let db: DbClient;

async function api(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: Record<string, any> }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as Record<string, any>;
  return { status: res.status, data };
}

describe("MedIntake Backend API Integration Tests", () => {
  before(async () => {
    db = await createTestDb();
    const app = createApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("health check returns ok", async () => {
    const res = await api("/api/health");
    assert.equal(res.status, 200);
    assert.equal(res.data.status, "ok");
  });

  it("enforces RBAC: rejects unauthenticated doctor and admin endpoints", async () => {
    const docRes = await api("/api/doctor/dashboard");
    assert.equal(docRes.status, 401);

    const adminRes = await api("/api/admin/overview");
    assert.equal(adminRes.status, 401);
  });

  it("patient cannot access doctor or admin endpoints", async () => {
    const login = await api("/api/auth/login", {
      method: "POST",
      body: { email: "patient@medintake.demo", password: "PatientDemo@2026" },
    });
    assert.equal(login.status, 200);
    const patientToken = login.data.token;

    const docRes = await api("/api/doctor/dashboard", { token: patientToken });
    assert.equal(docRes.status, 403);

    const mineRes = await api("/api/intakes/mine", { token: patientToken });
    assert.equal(mineRes.status, 200);
    assert.ok(Array.isArray(mineRes.data.submissions));
    assert.ok(mineRes.data.submissions.length >= 1);
  });

  it("doctor can only access assigned patients (prevents cross-doctor IDOR)", async () => {
    const login = await api("/api/auth/login", {
      method: "POST",
      body: { email: "dr.sharma@medintake.demo", password: "DoctorDemo@2026" },
    });
    assert.equal(login.status, 200);
    const sharmaToken = login.data.token;

    // Appointment 6666...04 is assigned to Dr. Iyer (Cardiology), NOT Dr. Sharma
    const forbiddenRes = await api(
      "/api/doctor/patients/66666666-6666-4666-8666-666666666604",
      { token: sharmaToken }
    );
    assert.equal(forbiddenRes.status, 403);

    // Appointment 6666...01 is assigned to Dr. Sharma
    const allowedRes = await api(
      "/api/doctor/patients/66666666-6666-4666-8666-666666666601",
      { token: sharmaToken }
    );
    assert.equal(allowedRes.status, 200);
    assert.equal(allowedRes.data.patient.fullName, "Aarav Mehta");
  });

  it("rejects intake submission without consent and preserves data on valid submit with triage flagging", async () => {
    const noConsent = await api("/api/intakes/submit", {
      method: "POST",
      body: {
        personalInfo: {
          fullName: "Test Patient",
          dateOfBirth: "1990-05-10",
          phone: "+91-99000-12345",
          email: "new.patient@example.com",
          appointmentDate: new Date().toISOString(),
          departmentId: "11111111-1111-4111-8111-111111111101",
          doctorId: "33333333-3333-4333-8333-333333333301",
        },
        chiefComplaint: {
          primaryReason: "Chest pain since morning",
          mainConcern: "Sharp chest discomfort",
          consultationGoals: "Evaluation",
        },
        symptoms: [],
        medicalHistory: {
          diagnosedConditions: [],
          previousHospitalizations: [],
          previousSurgeries: [],
          familyMedicalHistory: "",
          unknownStatus: { diagnosedConditions: "none", familyMedicalHistory: "unknown" },
        },
        medications: [],
        allergies: [{ allergen: "", allergyType: "", reaction: "", allergyStatus: "unknown" }],
        additionalInfo: {},
        consentGiven: false,
      },
    });
    assert.equal(noConsent.status, 400);
    assert.equal(noConsent.data.error.code, "CONSENT_REQUIRED");

    const validSubmit = await api("/api/intakes/submit", {
      method: "POST",
      body: {
        personalInfo: {
          fullName: "Kavya Joshi",
          dateOfBirth: "1989-07-22",
          gender: "Female",
          phone: "+91-99000-88776",
          email: "kavya.joshi@example.com",
          appointmentDate: new Date().toISOString(),
          departmentId: "11111111-1111-4111-8111-111111111101",
          doctorId: "33333333-3333-4333-8333-333333333301",
        },
        chiefComplaint: {
          primaryReason: "Chest pain and breathlessness",
          mainConcern: "Started yesterday evening",
          consultationGoals: "Urgent evaluation",
        },
        symptoms: [
          {
            name: "Chest pain",
            onsetDate: "Yesterday",
            duration: "12 hours",
            severity: 8,
            frequency: "Intermittent",
            associatedSymptoms: "Shortness of breath",
            aggravatingFactors: "Walking",
            relievingFactors: "Rest",
          },
        ],
        medicalHistory: {
          diagnosedConditions: [],
          previousHospitalizations: [],
          previousSurgeries: [],
          familyMedicalHistory: "",
          unknownStatus: { diagnosedConditions: "none", familyMedicalHistory: "unknown" },
        },
        medications: [],
        allergies: [
          { allergen: "No known allergies", allergyType: "None", reaction: "None", allergyStatus: "none_known" },
          { allergen: "Penicillin", allergyType: "Medication", reaction: "", allergyStatus: "known" },
        ],
        additionalInfo: {
          questionsForDoctor: "Do I need an ECG?",
        },
        consentGiven: true,
      },
    });

    assert.equal(validSubmit.status, 201);
    const apptId = validSubmit.data.appointmentId;
    assert.ok(apptId);

    // Doctor generates, edits, approves brief, and verifies triage flags + inconsistency detection
    const docLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: "dr.sharma@medintake.demo", password: "DoctorDemo@2026" },
    });
    const docToken = docLogin.data.token;

    const detail = await api(`/api/doctor/patients/${apptId}`, { token: docToken });
    assert.equal(detail.status, 200);
    assert.equal(detail.data.appointment.reviewStatus, "urgent_attention_indicated");
    assert.ok(detail.data.triageFlags.length >= 2);
    assert.ok(detail.data.intakeForm.inconsistencies.length >= 1);

    // Verify AI failure in 'live' mode without key preserves submitted intake
    const prevMode = env.aiMode;
    const prevOpenAiKey = env.aiApiKey;
    const prevGeminiKey = env.geminiApiKey;
    env.aiMode = "live";
    env.aiApiKey = "";
    env.geminiApiKey = "";
    const failBrief = await api(`/api/doctor/patients/${apptId}/brief/generate`, {
      method: "POST",
      token: docToken,
    });
    assert.equal(failBrief.status, 503);
    assert.equal(failBrief.data.error.code, "AI_PROVIDER_NOT_CONFIGURED");
    env.aiMode = prevMode;
    env.aiApiKey = prevOpenAiKey;
    env.geminiApiKey = prevGeminiKey;

    // Intake still intact after AI failure
    const detailAfterFail = await api(`/api/doctor/patients/${apptId}`, { token: docToken });
    assert.equal(detailAfterFail.status, 200);
    assert.equal(detailAfterFail.data.intakeForm.submissionStatus, "submitted");

    // Generate with demo fallback, edit, and approve
    env.aiApiKey = "";
    env.geminiApiKey = "";
    env.aiMode = "demo_fallback";
    const genBrief = await api(`/api/doctor/patients/${apptId}/brief/generate`, {
      method: "POST",
      token: docToken,
    });
    env.aiMode = prevMode;
    env.aiApiKey = prevOpenAiKey;
    env.geminiApiKey = prevGeminiKey;
    assert.equal(genBrief.status, 201);
    const briefId = genBrief.data.brief.id;
    assert.equal(genBrief.data.brief.status, "ai_draft");

    const updatedContent = {
      ...genBrief.data.brief.structuredContent,
      chiefComplaint: "Chest pain and breathlessness (verified with patient at intake desk)",
    };
    const editRes = await api(`/api/doctor/briefs/${briefId}`, {
      method: "PATCH",
      token: docToken,
      body: { structuredContent: updatedContent, clinicianNotes: "ECG ordered." },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.brief.status, "edited");

    const approveRes = await api(`/api/doctor/briefs/${briefId}/approve`, {
      method: "POST",
      token: docToken,
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.status, "approved");

    const markReviewed = await api(`/api/doctor/patients/${apptId}/mark-reviewed`, {
      method: "POST",
      token: docToken,
    });
    assert.equal(markReviewed.status, 200);
    assert.equal(markReviewed.data.reviewedByDoctor, true);
  });

  it("admin can manage doctors, triage rules, and view audit logs", async () => {
    const adminLogin = await api("/api/auth/login", {
      method: "POST",
      body: { email: "admin@medintake.demo", password: "AdminDemo@2026" },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const overview = await api("/api/admin/overview", { token: adminToken });
    assert.equal(overview.status, 200);
    assert.ok(overview.data.stats.totalDoctors >= 3);

    const newRule = await api("/api/admin/triage-rules", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Blurred Vision Check",
        description: "Flags blurred vision for clinician review",
        matchField: "symptoms.text",
        matchOperator: "contains_any",
        matchValue: ["blurred vision"],
        severityStatus: "needs_clinician_review",
        flagReasonTemplate: 'Visual symptom reported: "{{matched}}".',
        approvedBy: "Dr. Ananya Sharma",
      },
    });
    assert.equal(newRule.status, 201);

    const logs = await api("/api/admin/audit-logs?limit=20", { token: adminToken });
    assert.equal(logs.status, 200);
    assert.ok(logs.data.logs.some((l: any) => l.action === "TRIAGE_RULE_CREATED"));
  });
});
