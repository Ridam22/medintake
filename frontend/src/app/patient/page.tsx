"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileCheck2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { IntakeStatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiError } from "@/lib/api";
import { exportClinicalBriefPdf } from "@/lib/pdfExport";
import { PatientBrief } from "@/lib/types";

interface PatientSubmission {
  appointmentId: string;
  appointmentDate: string;
  appointmentStatus: string;
  intakeStatus: string;
  doctorName: string;
  departmentName: string;
  intakeFormId: string | null;
  submissionStatus: string | null;
  chiefComplaint: { primaryReason?: string; mainConcern?: string };
  submittedAt: string | null;
  consentedAt: string | null;
  brief: PatientBrief | null;
}

export default function PatientPortalPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [submissions, setSubmissions] = useState<PatientSubmission[]>([]);
  const [patientCode, setPatientCode] = useState<string>("");
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingAppointmentId, setRetryingAppointmentId] = useState<string | null>(null);

  const downloadBrief = (submission: PatientSubmission) => {
    if (!submission.brief || !patientCode) return;
    try {
      exportClinicalBriefPdf(submission.brief, user?.fullName || "Patient", patientCode);
    } catch {
      setError("PDF export failed. Please try again.");
    }
  };

  const retryBrief = async (submission: PatientSubmission) => {
    setError(null);
    setRetryingAppointmentId(submission.appointmentId);
    try {
      const response = await apiFetch<{ brief: PatientBrief }>(
        `/intakes/${submission.appointmentId}/brief/retry`,
        { method: "POST" }
      );
      setSubmissions((current) =>
        current.map((item) =>
          item.appointmentId === submission.appointmentId
            ? { ...item, brief: response.brief }
            : item
        )
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Report generation failed. Your submitted intake remains saved; please retry."
      );
    } finally {
      setRetryingAppointmentId(null);
    }
  };

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && user.role !== "patient") {
      router.replace(user.role === "doctor" ? "/doctor" : "/admin");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (user?.role === "patient") {
      apiFetch<{ patient: { patient_code: string } | null; submissions: PatientSubmission[] }>(
        "/intakes/mine"
      )
        .then((res) => {
          setPatientCode(res.patient?.patient_code || "");
          setSubmissions(res.submissions);
        })
        .catch((err) => setError(err.message))
        .finally(() => setFetching(false));
    }
  }, [user]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#0F2942]">My Pre-Visit Submissions</h1>
            <p className="text-sm text-slate-600 mt-1">
              {patientCode ? `Patient ID: ${patientCode} • ` : ""}
              View your submitted intake questionnaires and consent timestamps.
            </p>
          </div>
          <Link
            href="/intake"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold shadow-sm"
          >
            <ClipboardList className="w-4 h-4" />
            New Intake Form
          </Link>
        </div>

        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Submission status confirms receipt for your upcoming consultation only and is not a medical clearance. If you experience urgent or worsening symptoms, seek immediate in-person medical care or contact emergency services.
          </span>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
            {error}
          </div>
        )}

        {fetching ? (
          <div className="card-surface p-8 text-center text-sm text-slate-500">
            Loading your records...
          </div>
        ) : submissions.length === 0 ? (
          <div className="card-surface p-10 text-center space-y-3">
            <p className="text-slate-700 font-semibold">No intake submissions found yet.</p>
            <p className="text-sm text-slate-500">
              Complete your pre-visit health questionnaire before your upcoming appointment.
            </p>
            <Link
              href="/intake"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2942] text-white text-sm font-semibold"
            >
              Start Patient Intake
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {submissions.map((sub) => (
              <div key={sub.appointmentId} className="card-surface p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-[#0F2942]">
                      {sub.departmentName} — {sub.doctorName}
                    </h2>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Appointment: {new Date(sub.appointmentDate).toLocaleString()}
                    </div>
                  </div>
                  <IntakeStatusBadge status={sub.intakeStatus} />
                </div>

                {sub.chiefComplaint?.primaryReason && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70 text-sm">
                    <span className="font-semibold text-slate-700">Primary Reason: </span>
                    <span className="text-slate-600">{sub.chiefComplaint.primaryReason}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
                  {sub.submittedAt && (
                    <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Submitted {new Date(sub.submittedAt).toLocaleString()}
                    </span>
                  )}
                  {sub.consentedAt && (
                    <span className="inline-flex items-center gap-1">
                      <FileCheck2 className="w-3.5 h-3.5 text-slate-400" />
                      Consent recorded {new Date(sub.consentedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>

                {sub.brief ? (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => downloadBrief(sub)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#0F2942]/30 bg-white hover:bg-slate-50 text-[#0F2942] text-xs font-semibold"
                    >
                      <Download className="w-4 h-4" />
                      Download Clinical Brief PDF (v{sub.brief.version})
                    </button>
                    <p className="mt-2 text-xs text-slate-500">
                      {sub.brief.isDemoFallback
                        ? "Gemini was unavailable; this report uses a structured fallback and requires clinician review."
                        : sub.brief.status === "approved"
                          ? "Clinician-reviewed summary; it is not a diagnosis or treatment plan."
                          : "AI draft requires clinician review and is not a diagnosis or treatment plan."}
                    </p>
                  </div>
                ) : (
                  <div className="pt-2 space-y-2">
                    <p className="text-xs text-slate-500">
                      No AI draft is available for this submission yet. Retry generation without resubmitting your intake.
                    </p>
                    {sub.submissionStatus === "submitted" && (
                      <button
                        type="button"
                        onClick={() => retryBrief(sub)}
                        disabled={retryingAppointmentId === sub.appointmentId}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-semibold"
                      >
                        <RefreshCw
                          className={`w-4 h-4 ${
                            retryingAppointmentId === sub.appointmentId ? "animate-spin" : ""
                          }`}
                        />
                        {retryingAppointmentId === sub.appointmentId
                          ? "Generating report..."
                          : "Retry AI report"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
