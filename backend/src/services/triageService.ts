import { DbClient } from "../db/types";
import { safeJsonParse } from "../middleware/errorHandler";
import {
  AllergyInput,
  ChiefComplaintData,
  MedicalHistoryInput,
  MedicationInput,
  ReviewStatus,
  SymptomEntry,
  TriageRuleRecord,
} from "../types/domain";
import { newUuid } from "../utils/crypto";

export interface TriageEvaluationPayload {
  appointmentId: string;
  intakeFormId: string;
  departmentId: string;
  chiefComplaint: ChiefComplaintData;
  symptoms: SymptomEntry[];
  medicalHistory: MedicalHistoryInput;
  medications: MedicationInput[];
  allergies: AllergyInput[];
}

export interface GeneratedFlag {
  ruleId: string | null;
  flagType: "clinical_rule" | "incomplete_info" | "inconsistent_response";
  severityStatus: ReviewStatus;
  reason: string;
  details: Record<string, unknown>;
}

const SEVERITY_RANK: Record<ReviewStatus, number> = {
  routine_review: 1,
  needs_clinician_review: 2,
  urgent_attention_indicated: 3,
};

function maxSeverity(a: ReviewStatus, b: ReviewStatus): ReviewStatus {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

export function detectMissingAndInconsistent(payload: TriageEvaluationPayload): {
  missingFields: string[];
  inconsistencies: string[];
} {
  const missingFields: string[] = [];
  const inconsistencies: string[] = [];

  if (!payload.chiefComplaint.primaryReason?.trim()) {
    missingFields.push("Primary reason for consultation not provided");
  }
  if (!payload.chiefComplaint.consultationGoals?.trim()) {
    missingFields.push("Patient consultation goals not provided");
  }

  if (payload.symptoms.length === 0) {
    missingFields.push("No symptoms reported or confirmed absent");
  } else {
    payload.symptoms.forEach((sym, idx) => {
      const label = sym.name?.trim() || `Symptom #${idx + 1}`;
      if (sym.status !== "unknown") {
        if (!sym.onsetDate?.trim()) {
          missingFields.push(`${label}: onset date not provided`);
        }
        if (sym.severity === null || sym.severity === undefined) {
          missingFields.push(`${label}: severity rating not provided`);
        }
      }
      if (sym.severity !== null && sym.severity >= 7 && !sym.aggravatingFactors?.trim() && !sym.relievingFactors?.trim()) {
        missingFields.push(`${label}: aggravating/relieving factors not provided for high severity (${sym.severity}/10)`);
      }
    });
  }

  // Medical history distinction: explicit 'unknown' or 'none' is NOT treated as unanswered
  const histUnknown = payload.medicalHistory.unknownStatus || {};
  if (
    payload.medicalHistory.diagnosedConditions.length === 0 &&
    histUnknown.diagnosedConditions !== "none" &&
    histUnknown.diagnosedConditions !== "unknown"
  ) {
    missingFields.push("Diagnosed conditions unanswered (not marked as None or Unknown)");
  }
  if (
    !payload.medicalHistory.familyMedicalHistory?.trim() &&
    histUnknown.familyMedicalHistory !== "none" &&
    histUnknown.familyMedicalHistory !== "unknown"
  ) {
    missingFields.push("Family medical history not specified");
  }

  // Allergies checks & inconsistency detection
  if (payload.allergies.length === 0) {
    missingFields.push("Allergy status not provided");
  } else {
    const hasNoneKnown = payload.allergies.some((a) => a.allergyStatus === "none_known");
    const hasKnownWithSubstance = payload.allergies.some(
      (a) =>
        a.allergyStatus === "known" &&
        a.allergen.trim() !== "" &&
        a.allergen.toLowerCase() !== "no known allergies"
    );
    if (hasNoneKnown && hasKnownWithSubstance) {
      inconsistencies.push(
        "Conflicting allergy responses: marked 'No known allergies' while also listing specific allergen(s)"
      );
    }
    payload.allergies.forEach((a) => {
      if (a.allergyStatus === "known" && a.allergen.trim() && !a.reaction?.trim()) {
        missingFields.push(`Allergy reaction not provided for "${a.allergen}"`);
      }
    });
  }

  // Medication consistency check
  const hasUnknownMed = payload.medications.some((m) => m.isUnknown);
  const hasNamedMed = payload.medications.some((m) => !m.isUnknown && m.medicationName.trim().length > 0);
  if (hasUnknownMed && hasNamedMed) {
    inconsistencies.push(
      "Conflicting medication responses: marked medication list as unknown while also naming active medication(s)"
    );
  }
  payload.medications.forEach((m) => {
    if (!m.isUnknown && m.medicationName.trim() && !m.dosage?.trim()) {
      missingFields.push(`Dosage not provided for medication "${m.medicationName}"`);
    }
  });

  // Chief complaint vs symptom severity inconsistency
  const ccLower = `${payload.chiefComplaint.primaryReason} ${payload.chiefComplaint.mainConcern}`.toLowerCase();
  if (
    (ccLower.includes("severe") || ccLower.includes("intense")) &&
    payload.symptoms.some((s) => s.severity !== null && s.severity <= 2)
  ) {
    inconsistencies.push(
      'Chief complaint describes "severe/intense" discomfort, while reported symptom severity is <= 2/10'
    );
  }

  return { missingFields, inconsistencies };
}

export async function evaluateAndPersistTriage(
  db: DbClient,
  payload: TriageEvaluationPayload
): Promise<{
  reviewStatus: ReviewStatus;
  flags: GeneratedFlag[];
  missingFields: string[];
  inconsistencies: string[];
}> {
  const { missingFields, inconsistencies } = detectMissingAndInconsistent(payload);
  const flags: GeneratedFlag[] = [];
  let overallStatus: ReviewStatus = "routine_review";

  // Load clinician-approved active rules for this department or global (department_id IS NULL)
  const rawRules = await db.query<Record<string, unknown>>(
    `SELECT * FROM triage_rules WHERE is_active = TRUE AND (department_id IS NULL OR department_id = $1)`,
    [payload.departmentId]
  );

  const rules: TriageRuleRecord[] = rawRules.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description),
    department_id: r.department_id ? String(r.department_id) : null,
    match_field: String(r.match_field),
    match_operator: r.match_operator as TriageRuleRecord["match_operator"],
    match_value: safeJsonParse(r.match_value, r.match_value),
    severity_status: r.severity_status as ReviewStatus,
    flag_reason_template: String(r.flag_reason_template),
    approved_by: String(r.approved_by),
    is_active: Boolean(r.is_active),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  }));

  const combinedSymptomText = [
    payload.chiefComplaint.primaryReason,
    payload.chiefComplaint.mainConcern,
    ...payload.symptoms.flatMap((s) => [s.name, s.associatedSymptoms, s.aggravatingFactors]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const maxReportedSeverity = payload.symptoms.reduce<number>(
    (acc, s) => (s.severity !== null && s.severity > acc ? s.severity : acc),
    0
  );

  const combinedSideEffects = payload.medications
    .map((m) => m.sideEffects)
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  for (const rule of rules) {
    if (rule.match_field === "symptoms.severity" && rule.match_operator === "gte") {
      const threshold = Number(rule.match_value);
      if (!Number.isNaN(threshold) && maxReportedSeverity >= threshold) {
        const reason = rule.flag_reason_template.replace("{{value}}", String(maxReportedSeverity));
        flags.push({
          ruleId: rule.id,
          flagType: "clinical_rule",
          severityStatus: rule.severity_status,
          reason,
          details: { ruleName: rule.name, approvedBy: rule.approved_by, observedSeverity: maxReportedSeverity },
        });
        overallStatus = maxSeverity(overallStatus, rule.severity_status);
      }
    } else if (rule.match_field === "symptoms.text" && rule.match_operator === "contains_any") {
      const keywords = Array.isArray(rule.match_value)
        ? rule.match_value.map((k) => String(k).toLowerCase())
        : [];
      const matched = keywords.filter((kw) => combinedSymptomText.includes(kw));
      if (matched.length > 0) {
        const reason = rule.flag_reason_template.replace("{{matched}}", matched.join(", "));
        flags.push({
          ruleId: rule.id,
          flagType: "clinical_rule",
          severityStatus: rule.severity_status,
          reason,
          details: { ruleName: rule.name, approvedBy: rule.approved_by, matchedKeywords: matched },
        });
        overallStatus = maxSeverity(overallStatus, rule.severity_status);
      }
    } else if (rule.match_field === "medications.side_effects" && rule.match_operator === "contains_any") {
      const keywords = Array.isArray(rule.match_value)
        ? rule.match_value.map((k) => String(k).toLowerCase())
        : [];
      const matched = keywords.filter((kw) => combinedSideEffects.includes(kw));
      if (matched.length > 0) {
        const reason = rule.flag_reason_template.replace("{{matched}}", matched.join(", "));
        flags.push({
          ruleId: rule.id,
          flagType: "clinical_rule",
          severityStatus: rule.severity_status,
          reason,
          details: { ruleName: rule.name, approvedBy: rule.approved_by, matchedKeywords: matched },
        });
        overallStatus = maxSeverity(overallStatus, rule.severity_status);
      }
    }
  }

  for (const inc of inconsistencies) {
    flags.push({
      ruleId: null,
      flagType: "inconsistent_response",
      severityStatus: "needs_clinician_review",
      reason: inc,
      details: { source: "consistency_validator" },
    });
    overallStatus = maxSeverity(overallStatus, "needs_clinician_review");
  }

  if (missingFields.length > 0) {
    flags.push({
      ruleId: null,
      flagType: "incomplete_info",
      severityStatus: "needs_clinician_review",
      reason: `Incomplete intake fields (${missingFields.length}): ${missingFields.slice(0, 3).join("; ")}${missingFields.length > 3 ? "..." : ""}`,
      details: { missingFields },
    });
    overallStatus = maxSeverity(overallStatus, "needs_clinician_review");
  }

  // Replace existing unresolved flags for this intake so re-evaluation is clean
  await db.execute(`DELETE FROM triage_flags WHERE intake_form_id = $1`, [payload.intakeFormId]);

  const now = new Date().toISOString();
  for (const f of flags) {
    await db.execute(
      `INSERT INTO triage_flags (id, appointment_id, intake_form_id, rule_id, flag_type, severity_status, reason, details, is_resolved, resolved_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, NULL, $9, $10)`,
      [
        newUuid(),
        payload.appointmentId,
        payload.intakeFormId,
        f.ruleId,
        f.flagType,
        f.severityStatus,
        f.reason,
        JSON.stringify(f.details),
        now,
        now,
      ]
    );
  }

  await db.execute(
    `UPDATE appointments SET review_status = $1, updated_at = $2 WHERE id = $3`,
    [overallStatus, now, payload.appointmentId]
  );

  await db.execute(
    `UPDATE intake_forms SET missing_fields = $1, inconsistencies = $2, updated_at = $3 WHERE id = $4`,
    [JSON.stringify(missingFields), JSON.stringify(inconsistencies), now, payload.intakeFormId]
  );

  return { reviewStatus: overallStatus, flags, missingFields, inconsistencies };
}
