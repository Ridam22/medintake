import { z } from "zod";
import { env } from "../config/env";
import { AppError } from "../middleware/errorHandler";
import {
  AdditionalInfoData,
  AllergyInput,
  ChiefComplaintData,
  MedicalHistoryInput,
  MedicationInput,
  StructuredClinicalBrief,
  SymptomEntry,
} from "../types/domain";

export const StructuredClinicalBriefSchema = z.object({
  label: z.string().min(1),
  generatedAt: z.string().min(1),
  patientInformation: z.object({
    patientCode: z.string(),
    fullName: z.string(),
    dateOfBirth: z.string(),
    gender: z.string(),
    contact: z.string(),
    sourceNote: z.string(),
  }),
  appointmentInformation: z.object({
    appointmentId: z.string(),
    appointmentDate: z.string(),
    department: z.string(),
    assignedDoctor: z.string(),
  }),
  chiefComplaint: z.string(),
  presentingSymptoms: z.array(z.string()),
  symptomOnsetAndDuration: z.string(),
  symptomSeverityAsReported: z.string(),
  relevantMedicalHistory: z.array(z.string()),
  currentMedications: z.array(z.string()),
  knownAllergiesAndReactions: z.array(z.string()),
  previousSurgeries: z.array(z.string()),
  missingOrInconsistentInformation: z.array(z.string()),
  configuredClinicalWarningFlags: z.array(z.string()),
  consultationGoalsAndQuestions: z.array(z.string()),
  clinicalDisclaimer: z.string(),
});

export interface BriefGenerationInput {
  patient: {
    patientCode: string;
    fullName: string;
    dateOfBirth: string;
    gender: string | null;
    phone: string;
    email: string;
  };
  appointment: {
    id: string;
    appointmentDate: string;
    departmentName: string;
    doctorName: string;
  };
  chiefComplaint: ChiefComplaintData;
  symptoms: SymptomEntry[];
  medicalHistory: MedicalHistoryInput;
  medications: MedicationInput[];
  allergies: AllergyInput[];
  additionalInfo: AdditionalInfoData;
  missingFields: string[];
  inconsistencies: string[];
  triageFlags: Array<{ severityStatus: string; reason: string }>;
}

export interface BriefGenerationResult {
  structuredContent: StructuredClinicalBrief;
  providerName: string;
  modelName: string;
  isDemoFallback: boolean;
}

export interface AIProvider {
  name: string;
  generateBrief(input: BriefGenerationInput): Promise<BriefGenerationResult>;
}

function buildDemoFallbackBrief(input: BriefGenerationInput): BriefGenerationResult {
  const now = new Date().toISOString();
  const orNotProvided = (val?: string | null) => (val && val.trim() ? val.trim() : "Not provided");

  const symptomsList =
    input.symptoms.length > 0
      ? input.symptoms.map((s) => {
          const parts = [
            s.name || "Unspecified symptom",
            s.frequency ? `frequency: ${s.frequency}` : null,
            s.associatedSymptoms ? `associated: ${s.associatedSymptoms}` : null,
            s.aggravatingFactors ? `worsened by: ${s.aggravatingFactors}` : null,
            s.relievingFactors ? `improved by: ${s.relievingFactors}` : null,
          ].filter(Boolean);
          return `${parts.join("; ")} (patient-reported)`;
        })
      : ["Not provided"];

  const onsetParts = input.symptoms
    .map((s) =>
      `${orNotProvided(s.name)}: onset ${orNotProvided(s.onsetDate)}, duration ${orNotProvided(s.duration)}`
    )
    .join(" | ");

  const severityParts = input.symptoms
    .map((s) =>
      `${orNotProvided(s.name)}: ${s.severity !== null && s.severity !== undefined ? `${s.severity}/10 (patient-reported)` : "Not provided"}`
    )
    .join(" | ");

  const historyLines: string[] = [];
  if (input.medicalHistory.diagnosedConditions.length > 0) {
    historyLines.push(
      `Diagnosed conditions (patient-reported): ${input.medicalHistory.diagnosedConditions.join(", ")}`
    );
  } else {
    const status = input.medicalHistory.unknownStatus?.diagnosedConditions;
    historyLines.push(
      `Diagnosed conditions: ${status === "none" ? "None reported" : status === "unknown" ? "Patient selected Unknown" : "Not provided"}`
    );
  }

  if (input.medicalHistory.previousHospitalizations.length > 0) {
    historyLines.push(
      `Previous hospitalizations (patient-reported): ${input.medicalHistory.previousHospitalizations.join(", ")}`
    );
  } else {
    const status = input.medicalHistory.unknownStatus?.previousHospitalizations;
    historyLines.push(
      `Previous hospitalizations: ${status === "none" ? "None reported" : status === "unknown" ? "Patient selected Unknown" : "Not provided"}`
    );
  }

  historyLines.push(
    `Family medical history: ${
      input.medicalHistory.familyMedicalHistory?.trim()
        ? `${input.medicalHistory.familyMedicalHistory.trim()} (patient-reported)`
        : input.medicalHistory.unknownStatus?.familyMedicalHistory === "unknown"
          ? "Patient selected Unknown"
          : "Not provided"
    }`
  );

  const medsList =
    input.medications.length > 0
      ? input.medications.map((m) =>
          m.isUnknown
            ? "Patient indicated current medications are unknown"
            : `${m.medicationName} — ${orNotProvided(m.dosage)}, ${orNotProvided(m.frequency)} | Reason: ${orNotProvided(m.reason)} | Adherence: ${orNotProvided(m.adherence)} | Side effects: ${orNotProvided(m.sideEffects)} (patient-reported)`
        )
      : ["Not provided"];

  const allergyList =
    input.allergies.length > 0
      ? input.allergies.map((a) => {
          if (a.allergyStatus === "none_known") return "No known allergies (patient-reported)";
          if (a.allergyStatus === "unknown") return "Allergy status marked Unknown by patient";
          return `${a.allergen} (${orNotProvided(a.allergyType)}) — Reaction: ${orNotProvided(a.reaction)} (patient-reported)`;
        })
      : ["Not provided"];

  const surgeriesList =
    input.medicalHistory.previousSurgeries.length > 0
      ? input.medicalHistory.previousSurgeries.map((s) => `${s} (patient-reported)`)
      : [
          input.medicalHistory.unknownStatus?.previousSurgeries === "none"
            ? "None reported"
            : input.medicalHistory.unknownStatus?.previousSurgeries === "unknown"
              ? "Patient selected Unknown"
              : "Not provided",
        ];

  const missingAndInconsistent = [...input.inconsistencies, ...input.missingFields];

  const flagsList =
    input.triageFlags.length > 0
      ? input.triageFlags.map((f) => `[${f.severityStatus}] ${f.reason}`)
      : ["No configured clinical warning flags triggered"];

  const goalsAndQuestions: string[] = [];
  if (input.chiefComplaint.consultationGoals?.trim()) {
    goalsAndQuestions.push(`Goal: ${input.chiefComplaint.consultationGoals.trim()}`);
  }
  if (input.additionalInfo.questionsForDoctor?.trim()) {
    goalsAndQuestions.push(`Question: ${input.additionalInfo.questionsForDoctor.trim()}`);
  }
  if (input.additionalInfo.otherConcerns?.trim()) {
    goalsAndQuestions.push(`Other concerns: ${input.additionalInfo.otherConcerns.trim()}`);
  }

  const structuredContent: StructuredClinicalBrief = {
    label: "Structured Fallback Brief (Not generated by live AI; clinician review required)",
    generatedAt: now,
    patientInformation: {
      patientCode: input.patient.patientCode,
      fullName: input.patient.fullName,
      dateOfBirth: input.patient.dateOfBirth,
      gender: orNotProvided(input.patient.gender),
      contact: `${input.patient.phone} | ${input.patient.email}`,
      sourceNote: "Patient-reported information; requires clinical verification.",
    },
    appointmentInformation: {
      appointmentId: input.appointment.id,
      appointmentDate: input.appointment.appointmentDate,
      department: input.appointment.departmentName,
      assignedDoctor: input.appointment.doctorName,
    },
    chiefComplaint: `${orNotProvided(input.chiefComplaint.primaryReason)}${
      input.chiefComplaint.mainConcern?.trim() ? ` — ${input.chiefComplaint.mainConcern.trim()}` : ""
    }`,
    presentingSymptoms: symptomsList,
    symptomOnsetAndDuration: onsetParts || "Not provided",
    symptomSeverityAsReported: severityParts || "Not provided",
    relevantMedicalHistory: historyLines,
    currentMedications: medsList,
    knownAllergiesAndReactions: allergyList,
    previousSurgeries: surgeriesList,
    missingOrInconsistentInformation:
      missingAndInconsistent.length > 0 ? missingAndInconsistent : ["None identified"],
    configuredClinicalWarningFlags: flagsList,
    consultationGoalsAndQuestions:
      goalsAndQuestions.length > 0 ? goalsAndQuestions : ["Not provided"],
    clinicalDisclaimer:
      "Structured fallback generated because live AI was unavailable. This report only organizes patient-reported information and does not constitute a diagnosis, prescription, or treatment recommendation. Verify against original patient questionnaire responses.",
  };

  return {
    structuredContent,
    providerName: "demo_synthesizer",
    modelName: "structured-template-v1",
    isDemoFallback: true,
  };
}

export class OpenAICompatibleProvider implements AIProvider {
  name = "openai-compatible";

  async generateBrief(input: BriefGenerationInput): Promise<BriefGenerationResult> {
    if (!env.aiApiKey) {
      throw new AppError(
        503,
        "AI_PROVIDER_NOT_CONFIGURED",
        "AI API key is not configured on the server (set AI_API_KEY in backend/.env). Original intake responses remain preserved."
      );
    }

    const systemPrompt = `You are a clinical intake summarization assistant for MedIntake.
STRICT RULES:
1. Use concise, professional clinical English.
2. NEVER invent, infer, or fabricate any patient information.
3. NEVER infer a diagnosis, prescribe medication, or recommend treatment.
4. Preserve the exact meaning of patient-reported responses and explicitly distinguish patient-reported data from verified clinical data.
5. Mark unavailable values as "Not provided".
6. Identify conflicting answers without guessing which is correct.
7. Label the brief as an AI Draft and return ONLY valid JSON matching the requested schema.`;

    const userPrompt = JSON.stringify({
      task: "Generate a structured clinical brief from the following pre-visit patient intake payload.",
      requiredSchemaKeys: [
        "label",
        "generatedAt",
        "patientInformation",
        "appointmentInformation",
        "chiefComplaint",
        "presentingSymptoms",
        "symptomOnsetAndDuration",
        "symptomSeverityAsReported",
        "relevantMedicalHistory",
        "currentMedications",
        "knownAllergiesAndReactions",
        "previousSurgeries",
        "missingOrInconsistentInformation",
        "configuredClinicalWarningFlags",
        "consultationGoalsAndQuestions",
        "clinicalDisclaimer",
      ],
      intakePayload: input,
    });

    let lastError: unknown = null;
    for (let attempt = 0; attempt <= env.aiMaxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), env.aiTimeoutMs);

      try {
        const response = await fetch(`${env.aiBaseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${env.aiApiKey}`,
          },
          body: JSON.stringify({
            model: env.aiModel,
            temperature: 0.1,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
          }),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (!response.ok) {
          const text = await response.text();
          throw new Error(`Upstream AI HTTP ${response.status}: ${text.slice(0, 200)}`);
        }

        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const rawContent = data.choices?.[0]?.message?.content;
        if (!rawContent) {
          throw new Error("Empty response from AI provider.");
        }

        const parsedJson = JSON.parse(rawContent);
        const validated = StructuredClinicalBriefSchema.parse({
          ...parsedJson,
          label: "AI Draft Brief (Clinician Review Required)",
          generatedAt: new Date().toISOString(),
        });

        return {
          structuredContent: validated,
          providerName: this.name,
          modelName: env.aiModel,
          isDemoFallback: false,
        };
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
      }
    }

    throw new AppError(
      502,
      "AI_GENERATION_FAILED",
      `AI brief generation failed after ${env.aiMaxRetries + 1} attempt(s). Your patient intake data is safely retained and you may retry.`,
      { reason: lastError instanceof Error ? lastError.message : "Unknown AI error" }
    );
  }
}

export class GeminiProvider implements AIProvider {
  name = "gemini";

  async generateBrief(input: BriefGenerationInput): Promise<BriefGenerationResult> {
    if (!env.geminiApiKey) {
      throw new AppError(
        503,
        "AI_PROVIDER_NOT_CONFIGURED",
        "Gemini API key is not configured on the server (set GEMINI_API_KEY in backend/.env). Original intake responses remain preserved."
      );
    }

    const model = env.aiModel || "gemini-2.0-flash";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;

    const systemInstruction = `You are a clinical intake summarization assistant for MedIntake.
STRICT RULES:
1. Use concise, professional clinical English.
2. NEVER invent, infer, or fabricate any patient information.
3. NEVER infer a diagnosis, prescribe medication, or recommend treatment.
4. Preserve the exact meaning of patient-reported responses and explicitly distinguish patient-reported data from verified clinical data.
5. Mark unavailable values as "Not provided".
6. Identify conflicting answers without guessing which is correct.
7. Label the brief as an AI Draft and return ONLY valid JSON matching the requested schema.`;

    const userPrompt = JSON.stringify({
      task: "Generate a structured clinical brief from the following pre-visit patient intake payload.",
      requiredSchemaKeys: [
        "label",
        "generatedAt",
        "patientInformation",
        "appointmentInformation",
        "chiefComplaint",
        "presentingSymptoms",
        "symptomOnsetAndDuration",
        "symptomSeverityAsReported",
        "relevantMedicalHistory",
        "currentMedications",
        "knownAllergiesAndReactions",
        "previousSurgeries",
        "missingOrInconsistentInformation",
        "configuredClinicalWarningFlags",
        "consultationGoalsAndQuestions",
        "clinicalDisclaimer",
      ],
      intakePayload: input,
    });

    let lastError: unknown = null;
    for (let attempt = 0; attempt <= env.aiMaxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), env.aiTimeoutMs);

      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json",
            },
          }),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (!response.ok) {
          const text = await response.text();
          throw new Error(`Gemini HTTP ${response.status}: ${text.slice(0, 200)}`);
        }

        const data = (await response.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const rawContent = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawContent) {
          throw new Error("Empty response from Gemini API.");
        }

        const parsedJson = JSON.parse(rawContent);
        const validated = StructuredClinicalBriefSchema.parse({
          ...parsedJson,
          label: "AI Draft Brief (Clinician Review Required)",
          generatedAt: new Date().toISOString(),
        });

        return {
          structuredContent: validated,
          providerName: this.name,
          modelName: model,
          isDemoFallback: false,
        };
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
      }
    }

    throw new AppError(
      502,
      "AI_GENERATION_FAILED",
      `Gemini AI brief generation failed after ${env.aiMaxRetries + 1} attempt(s). Your patient intake data is safely retained and you may retry.`,
      { reason: lastError instanceof Error ? lastError.message : "Unknown AI error" }
    );
  }
}

export class AIBriefService {
  private openAiProvider: AIProvider;
  private geminiProvider: AIProvider;

  constructor(provider?: AIProvider) {
    this.openAiProvider = provider ?? new OpenAICompatibleProvider();
    this.geminiProvider = provider ?? new GeminiProvider();
  }

  async generate(input: BriefGenerationInput): Promise<BriefGenerationResult> {
    const hasLiveKey = Boolean(env.aiApiKey || env.geminiApiKey);
    if (!hasLiveKey) {
      if (env.aiMode === "demo_fallback") {
        return buildDemoFallbackBrief(input);
      }
      throw new AppError(
        503,
        "AI_PROVIDER_NOT_CONFIGURED",
        "Live AI mode is active but neither AI_API_KEY nor GEMINI_API_KEY is configured. Original intake responses are preserved."
      );
    }

    const provider =
      env.aiProvider === "gemini" || (env.geminiApiKey && !env.aiApiKey)
        ? this.geminiProvider
        : this.openAiProvider;

    try {
      return await provider.generateBrief(input);
    } catch (err) {
      if (env.aiMode !== "demo_fallback") {
        throw err;
      }
      return buildDemoFallbackBrief(input);
    }
  }
}

export const aiBriefService = new AIBriefService();
