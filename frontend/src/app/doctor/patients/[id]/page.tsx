"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  FileCheck2,
  RefreshCw,
  Save,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import {
  BriefStatusBadge,
  IntakeStatusBadge,
  ReviewStatusBadge,
} from "@/components/StatusBadge";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiError } from "@/lib/api";
import { exportClinicalBriefPdf } from "@/lib/pdfExport";
import {
  AllergyEntry,
  MedicationEntry,
  PatientBrief,
  ReviewStatus,
  StructuredClinicalBrief,
  SymptomEntry,
  TriageFlag,
} from "@/lib/types";

interface PatientDetailPayload {
  patient: {
    id: string;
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
    status: string;
    intakeStatus: string;
    reviewStatus: ReviewStatus;
    reviewedByDoctor: boolean;
    reviewedAt: string | null;
    departmentName: string;
    doctorName: string;
    doctorSpecialty: string;
  };
  intakeForm: {
    id: string;
    submissionStatus: string;
    chiefComplaint: {
      primaryReason: string;
      mainConcern: string;
      consultationGoals: string;
    };
    symptoms: SymptomEntry[];
    additionalInfo: {
      smokingStatus: string;
      alcoholUse: string;
      exerciseLevel: string;
      sleepQuality: string;
      otherConcerns: string;
      questionsForDoctor: string;
    };
    missingFields: string[];
    inconsistencies: string[];
    submittedAt: string | null;
  } | null;
  medicalHistory: {
    diagnosedConditions: string[];
    previousHospitalizations: string[];
    previousSurgeries: string[];
    familyMedicalHistory: string;
    unknownStatus: Record<string, string>;
  } | null;
  medications: Array<MedicationEntry & { id: string }>;
  allergies: Array<AllergyEntry & { id: string }>;
  consent: {
    consentType: string;
    consentVersion: string;
    consentGiven: boolean;
    consentedAt: string;
  } | null;
  triageFlags: TriageFlag[];
  briefs: PatientBrief[];
}

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();

  const [detail, setDetail] = useState<PatientDetailPayload | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [approving, setApproving] = useState(false);
  const [markingReviewed, setMarkingReviewed] = useState(false);

  const [draftBriefContent, setDraftBriefContent] = useState<StructuredClinicalBrief | null>(null);
  const [clinicianNotes, setClinicianNotes] = useState("");
  const [selectedReviewStatus, setSelectedReviewStatus] = useState<ReviewStatus>("routine_review");
  const [statusNote, setStatusNote] = useState("");

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && user.role !== "doctor" && user.role !== "admin") {
      router.replace("/patient");
    }
  }, [loading, user, router]);

  const loadDetail = useCallback(async () => {
    if (!id || !user) return;
    setFetching(true);
    setError(null);
    try {
      const res = await apiFetch<PatientDetailPayload>(`/doctor/patients/${id}`);
      setDetail(res);
      setSelectedReviewStatus(res.appointment.reviewStatus);
      const latest = res.briefs[0];
      if (latest) {
        setDraftBriefContent(latest.structuredContent);
        setClinicianNotes(latest.clinicianNotes || "");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load patient details.");
    } finally {
      setFetching(false);
    }
  }, [id, user]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const latestBrief = detail?.briefs[0] || null;

  const handleGenerateBrief = async () => {
    if (!detail) return;
    setGenerating(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await apiFetch<{ brief: PatientBrief }>(
        `/doctor/patients/${detail.appointment.id}/brief/generate`,
        { method: "POST" }
      );
      setActionMsg(
        res.brief.isDemoFallback
          ? `Generated structured fallback brief (v${res.brief.version}); live AI was unavailable.`
          : `Generated AI Draft Brief (v${res.brief.version}).`
      );
      await loadDetail();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "AI generation failed. Original patient responses remain intact."
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!latestBrief || !draftBriefContent) return;
    setSavingEdit(true);
    setError(null);
    setActionMsg(null);
    try {
      await apiFetch(`/doctor/briefs/${latestBrief.id}`, {
        method: "PATCH",
        body: { structuredContent: draftBriefContent, clinicianNotes },
      });
      setEditing(false);
      setActionMsg("Brief edits saved.");
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save brief changes.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleApproveBrief = async () => {
    if (!latestBrief) return;
    setApproving(true);
    setError(null);
    setActionMsg(null);
    try {
      await apiFetch(`/doctor/briefs/${latestBrief.id}/approve`, { method: "POST" });
      setActionMsg("Clinical brief approved and timestamped.");
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to approve brief.");
    } finally {
      setApproving(false);
    }
  };

  const handleUpdateReviewStatus = async () => {
    if (!detail) return;
    setError(null);
    setActionMsg(null);
    try {
      await apiFetch(`/doctor/patients/${detail.appointment.id}/review-status`, {
        method: "PATCH",
        body: {
          reviewStatus: selectedReviewStatus,
          note: statusNote,
          resolveFlags: selectedReviewStatus === "routine_review",
        },
      });
      setStatusNote("");
      setActionMsg("Clinical review status updated and logged.");
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update review status.");
    }
  };

  const handleMarkReviewed = async () => {
    if (!detail) return;
    setMarkingReviewed(true);
    setError(null);
    try {
      await apiFetch(`/doctor/patients/${detail.appointment.id}/mark-reviewed`, {
        method: "POST",
      });
      setActionMsg("Case marked as reviewed by clinician.");
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to mark case reviewed.");
    } finally {
      setMarkingReviewed(false);
    }
  };

  const handleExportPdf = () => {
    if (!latestBrief || !detail) return;
    try {
      exportClinicalBriefPdf(
        latestBrief,
        detail.patient.fullName,
        detail.patient.patientCode
      );
    } catch {
      setError("PDF export failed. Please retry.");
    }
  };

  if (fetching) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50">
        <Navbar />
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-12 text-center text-slate-500">
          Loading clinical record...
        </main>
        <Footer />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50">
        <Navbar />
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-12 space-y-4">
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error || "Patient record unavailable."}
          </div>
          <Link href="/doctor" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F2942]">
            <ArrowLeft className="w-4 h-4" /> Back to Doctor Dashboard
          </Link>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Top Action Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              href="/doctor"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold text-[#0F2942]">
                {detail.patient.fullName}
              </h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-200/80 text-slate-700 font-semibold">
                {detail.patient.patientCode}
              </span>
              <IntakeStatusBadge status={detail.appointment.intakeStatus} />
              <ReviewStatusBadge status={detail.appointment.reviewStatus} />
              {detail.appointment.reviewedByDoctor && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Case Reviewed
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              {detail.appointment.departmentName} • {detail.appointment.doctorName} • Appointment:{" "}
              {new Date(detail.appointment.appointmentDate).toLocaleString()}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleGenerateBrief}
              disabled={generating || detail.appointment.intakeStatus !== "submitted"}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm"
            >
              {generating ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {latestBrief ? "Regenerate AI Brief" : "Generate AI Brief"}
            </button>

            {latestBrief && (
              <>
                <button
                  type="button"
                  onClick={() => setEditing((e) => !e)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <Edit3 className="w-4 h-4" />
                  {editing ? "Cancel Edit" : "Edit Brief"}
                </button>

                {latestBrief.status !== "approved" && (
                  <button
                    type="button"
                    onClick={handleApproveBrief}
                    disabled={approving}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2942] hover:bg-[#163a5c] text-white text-xs font-semibold"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    {approving ? "Approving..." : "Approve Brief"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0F2942]/30 bg-white hover:bg-slate-50 text-[#0F2942] text-xs font-semibold"
                >
                  <Download className="w-4 h-4" /> Export PDF
                </button>
              </>
            )}

            {!detail.appointment.reviewedByDoctor && (
              <button
                type="button"
                onClick={handleMarkReviewed}
                disabled={markingReviewed}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" />
                {markingReviewed ? "Updating..." : "Mark Reviewed"}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start justify-between gap-3 text-sm text-rose-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
            {detail.appointment.intakeStatus === "submitted" && (
              <button
                type="button"
                onClick={handleGenerateBrief}
                className="shrink-0 px-3 py-1 rounded bg-rose-700 text-white text-xs font-semibold"
              >
                Retry AI Brief
              </button>
            )}
          </div>
        )}

        {actionMsg && (
          <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm text-teal-900 font-medium">
            {actionMsg}
          </div>
        )}

        {/* Triage Flags & Clinician Review Status Controls */}
        <div className="card-surface p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              <h2 className="text-base font-bold text-[#0F2942]">
                Clinical Review Flags & Status ({detail.triageFlags.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedReviewStatus}
                onChange={(e) => setSelectedReviewStatus(e.target.value as ReviewStatus)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-medium"
              >
                <option value="routine_review">Routine review</option>
                <option value="needs_clinician_review">Needs clinician review</option>
                <option value="urgent_attention_indicated">Urgent attention indicated</option>
              </select>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Audit note (optional)"
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={handleUpdateReviewStatus}
                className="px-3 py-1.5 rounded-lg bg-[#0F2942] text-white text-xs font-semibold"
              >
                Update Status
              </button>
            </div>
          </div>

          {detail.triageFlags.length === 0 ? (
            <p className="text-xs text-slate-500">
              No configured clinical flags, missing data alerts, or inconsistencies triggered.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {detail.triageFlags.map((flag) => (
                <div
                  key={flag.id}
                  className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                    flag.severityStatus === "urgent_attention_indicated"
                      ? "bg-rose-50/80 border-rose-200 text-rose-900"
                      : "bg-amber-50/80 border-amber-200 text-amber-900"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold uppercase tracking-wider text-[10px]">
                      {flag.flagType.replace("_", " ")}
                    </span>
                    <ReviewStatusBadge status={flag.severityStatus} />
                  </div>
                  <p className="font-medium leading-relaxed">{flag.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Split Clinical Workspace: AI Brief (Left) + Original Patient Responses (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* AI Clinical Brief Panel */}
          <div className="lg:col-span-7 card-surface p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                  Structured Clinical Brief
                </span>
                <h2 className="text-lg font-bold text-[#0F2942]">
                  {latestBrief ? `Brief Version ${latestBrief.version}` : "No Brief Generated Yet"}
                </h2>
              </div>
              {latestBrief && <BriefStatusBadge status={latestBrief.status} />}
            </div>

            {!latestBrief ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  {detail.appointment.intakeStatus === "submitted"
                    ? "Click 'Generate AI Brief' above to synthesize the patient's submitted responses into a structured 13-section pre-visit brief."
                    : "Waiting for the patient to complete and submit their intake questionnaire."}
                </p>
              </div>
            ) : editing && draftBriefContent ? (
              <div className="space-y-4 text-sm">
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Editing AI Draft. Preserve factual accuracy and verify against original patient responses on the right.
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Chief Complaint
                  </label>
                  <textarea
                    rows={2}
                    value={draftBriefContent.chiefComplaint}
                    onChange={(e) =>
                      setDraftBriefContent({ ...draftBriefContent, chiefComplaint: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Presenting Symptoms (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={draftBriefContent.presentingSymptoms.join("\n")}
                    onChange={(e) =>
                      setDraftBriefContent({
                        ...draftBriefContent,
                        presentingSymptoms: e.target.value.split("\n").filter(Boolean),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Onset & Duration
                    </label>
                    <input
                      type="text"
                      value={draftBriefContent.symptomOnsetAndDuration}
                      onChange={(e) =>
                        setDraftBriefContent({
                          ...draftBriefContent,
                          symptomOnsetAndDuration: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Reported Severity
                    </label>
                    <input
                      type="text"
                      value={draftBriefContent.symptomSeverityAsReported}
                      onChange={(e) =>
                        setDraftBriefContent({
                          ...draftBriefContent,
                          symptomSeverityAsReported: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Clinician Verification Notes
                  </label>
                  <textarea
                    rows={3}
                    value={clinicianNotes}
                    onChange={(e) => setClinicianNotes(e.target.value)}
                    placeholder="Add consultation preparation notes or clarifications..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    disabled={savingEdit}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white text-xs font-semibold"
                  >
                    <Save className="w-4 h-4" />
                    {savingEdit ? "Saving..." : "Save Brief Changes"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-sm">
                <div className="p-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{latestBrief.structuredContent.label}</span>
                  <span>
                    Generated: {new Date(latestBrief.generatedAt).toLocaleString()}
                    {latestBrief.approvedAt &&
                      ` • Approved: ${new Date(latestBrief.approvedAt).toLocaleString()}`}
                  </span>
                </div>

                {[
                  {
                    title: "1. Patient Information",
                    body: `${latestBrief.structuredContent.patientInformation.fullName} (${latestBrief.structuredContent.patientInformation.patientCode}) • DOB: ${latestBrief.structuredContent.patientInformation.dateOfBirth} • Gender: ${latestBrief.structuredContent.patientInformation.gender} • ${latestBrief.structuredContent.patientInformation.contact}`,
                  },
                  {
                    title: "2. Appointment Information",
                    body: `${latestBrief.structuredContent.appointmentInformation.department} with ${latestBrief.structuredContent.appointmentInformation.assignedDoctor} on ${new Date(latestBrief.structuredContent.appointmentInformation.appointmentDate).toLocaleString()}`,
                  },
                  {
                    title: "3. Chief Complaint",
                    body: latestBrief.structuredContent.chiefComplaint,
                  },
                ].map((sec) => (
                  <div key={sec.title} className="space-y-1">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F2942]">
                      {sec.title}
                    </h3>
                    <p className="text-slate-700 leading-relaxed">{sec.body}</p>
                  </div>
                ))}

                {[
                  { title: "4. Presenting Symptoms", items: latestBrief.structuredContent.presentingSymptoms },
                  { title: "7. Relevant Medical History", items: latestBrief.structuredContent.relevantMedicalHistory },
                  { title: "8. Current Medications", items: latestBrief.structuredContent.currentMedications },
                  { title: "9. Known Allergies & Reactions", items: latestBrief.structuredContent.knownAllergiesAndReactions },
                  { title: "10. Previous Surgeries", items: latestBrief.structuredContent.previousSurgeries },
                  { title: "11. Missing or Inconsistent Information", items: latestBrief.structuredContent.missingOrInconsistentInformation },
                  { title: "12. Configured Clinical Warning Flags", items: latestBrief.structuredContent.configuredClinicalWarningFlags },
                  { title: "13. Consultation Goals & Questions", items: latestBrief.structuredContent.consultationGoalsAndQuestions },
                ].map((sec) => (
                  <div key={sec.title} className="space-y-1">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F2942]">
                      {sec.title}
                    </h3>
                    <ul className="list-disc pl-5 space-y-0.5 text-slate-700 text-xs sm:text-sm">
                      {sec.items.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ))}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <h3 className="text-xs font-bold uppercase text-[#0F2942]">
                      5. Symptom Onset & Duration
                    </h3>
                    <p className="text-xs text-slate-700 mt-1">
                      {latestBrief.structuredContent.symptomOnsetAndDuration}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <h3 className="text-xs font-bold uppercase text-[#0F2942]">
                      6. Severity (Patient-Reported)
                    </h3>
                    <p className="text-xs text-slate-700 mt-1">
                      {latestBrief.structuredContent.symptomSeverityAsReported}
                    </p>
                  </div>
                </div>

                {latestBrief.clinicianNotes && (
                  <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200">
                    <h3 className="text-xs font-bold uppercase text-teal-900">
                      Clinician Verification Notes
                    </h3>
                    <p className="text-sm text-teal-950 mt-1">{latestBrief.clinicianNotes}</p>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-3 italic">
                  {latestBrief.structuredContent.clinicalDisclaimer}
                </p>
              </div>
            )}
          </div>

          {/* Original Patient Responses Panel (Always Accessible!) */}
          <div className="lg:col-span-5 card-surface p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
              <ClipboardList className="w-5 h-5 text-teal-600" />
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Source of Truth
                </span>
                <h2 className="text-lg font-bold text-[#0F2942]">
                  Original Questionnaire Responses
                </h2>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-bold text-[#0F2942]">Patient Demographics</p>
                <p>DOB: {detail.patient.dateOfBirth} • Gender: {detail.patient.gender || "Not provided"}</p>
                <p>Phone: {detail.patient.phone} • Email: {detail.patient.email}</p>
                {detail.consent && (
                  <p className="text-teal-700 font-medium pt-1">
                    Consent v{detail.consent.consentVersion} recorded:{" "}
                    {new Date(detail.consent.consentedAt).toLocaleString()}
                  </p>
                )}
              </div>

              {detail.intakeForm ? (
                <>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-bold text-[#0F2942]">Chief Complaint</p>
                    <p><strong>Primary Reason:</strong> {detail.intakeForm.chiefComplaint.primaryReason || "Not provided"}</p>
                    <p><strong>Main Concern:</strong> {detail.intakeForm.chiefComplaint.mainConcern || "Not provided"}</p>
                    <p><strong>Goals:</strong> {detail.intakeForm.chiefComplaint.consultationGoals || "Not provided"}</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <p className="font-bold text-[#0F2942]">
                      Symptoms ({detail.intakeForm.symptoms.length})
                    </p>
                    {detail.intakeForm.symptoms.length === 0 ? (
                      <p className="text-slate-500">No symptoms reported.</p>
                    ) : (
                      detail.intakeForm.symptoms.map((s, idx) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-0.5">
                          <p className="font-semibold text-[#0F2942]">
                            {s.name || "Unnamed symptom"} (Severity: {s.severity ?? "N/A"}/10)
                          </p>
                          <p>Onset: {s.onsetDate || "Not provided"} • Duration: {s.duration || "Not provided"}</p>
                          <p>Frequency: {s.frequency || "Not provided"}</p>
                          <p>Associated: {s.associatedSymptoms || "None reported"}</p>
                          <p>Worsened by: {s.aggravatingFactors || "Not provided"} • Relieved by: {s.relievingFactors || "Not provided"}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-bold text-[#0F2942]">Medical History</p>
                    <p>
                      <strong>Conditions:</strong>{" "}
                      {detail.medicalHistory?.diagnosedConditions.join(", ") ||
                        detail.medicalHistory?.unknownStatus?.diagnosedConditions ||
                        "Not provided"}
                    </p>
                    <p>
                      <strong>Hospitalizations:</strong>{" "}
                      {detail.medicalHistory?.previousHospitalizations.join(", ") ||
                        detail.medicalHistory?.unknownStatus?.previousHospitalizations ||
                        "Not provided"}
                    </p>
                    <p>
                      <strong>Surgeries:</strong>{" "}
                      {detail.medicalHistory?.previousSurgeries.join(", ") ||
                        detail.medicalHistory?.unknownStatus?.previousSurgeries ||
                        "Not provided"}
                    </p>
                    <p>
                      <strong>Family History:</strong>{" "}
                      {detail.medicalHistory?.familyMedicalHistory ||
                        detail.medicalHistory?.unknownStatus?.familyMedicalHistory ||
                        "Not provided"}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-bold text-[#0F2942]">Medications ({detail.medications.length})</p>
                    {detail.medications.length === 0 ? (
                      <p className="text-slate-500">None reported.</p>
                    ) : (
                      detail.medications.map((m) => (
                        <p key={m.id}>
                          • <strong>{m.medicationName}</strong> {m.dosage} {m.frequency} — Side effects:{" "}
                          {m.sideEffects || "None"}
                        </p>
                      ))
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-bold text-[#0F2942]">Allergies ({detail.allergies.length})</p>
                    {detail.allergies.length === 0 ? (
                      <p className="text-slate-500">Not provided.</p>
                    ) : (
                      detail.allergies.map((a) => (
                        <p key={a.id}>
                          • <strong>{a.allergen}</strong> ({a.allergyStatus}) — Reaction: {a.reaction || "N/A"}
                        </p>
                      ))
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-bold text-[#0F2942]">Lifestyle & Questions</p>
                    <p>Smoking: {detail.intakeForm.additionalInfo.smokingStatus || "Not provided"} • Alcohol: {detail.intakeForm.additionalInfo.alcoholUse || "Not provided"}</p>
                    <p>Exercise: {detail.intakeForm.additionalInfo.exerciseLevel || "Not provided"} • Sleep: {detail.intakeForm.additionalInfo.sleepQuality || "Not provided"}</p>
                    <p><strong>Questions for Doctor:</strong> {detail.intakeForm.additionalInfo.questionsForDoctor || "None"}</p>
                  </div>
                </>
              ) : (
                <p className="text-slate-500">No intake responses submitted yet.</p>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
