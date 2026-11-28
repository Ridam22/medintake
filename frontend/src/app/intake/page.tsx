"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { TagListInput } from "@/components/intake/TagListInput";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { exportClinicalBriefPdf } from "@/lib/pdfExport";
import { Department, DoctorOption, IntakeFormPayload, PatientBrief } from "@/lib/types";

const STEPS = [
  "Personal Information",
  "Chief Complaint",
  "Symptoms",
  "Medical History",
  "Medications",
  "Allergies",
  "Additional Information",
  "Review & Submit",
];

const INITIAL_PAYLOAD: IntakeFormPayload = {
  personalInfo: {
    fullName: "",
    dateOfBirth: "",
    gender: "",
    phone: "",
    email: "",
    appointmentDate: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    departmentId: "",
    doctorId: "",
  },
  chiefComplaint: {
    primaryReason: "",
    mainConcern: "",
    consultationGoals: "",
  },
  symptoms: [
    {
      name: "",
      onsetDate: "",
      duration: "",
      severity: 5,
      frequency: "",
      associatedSymptoms: "",
      aggravatingFactors: "",
      relievingFactors: "",
      status: "reported",
    },
  ],
  medicalHistory: {
    diagnosedConditions: [],
    previousHospitalizations: [],
    previousSurgeries: [],
    familyMedicalHistory: "",
    unknownStatus: {},
  },
  medications: [
    {
      medicationName: "",
      dosage: "",
      frequency: "",
      reason: "",
      adherence: "",
      sideEffects: "",
      isUnknown: false,
    },
  ],
  allergies: [
    {
      allergen: "",
      allergyType: "Medication",
      reaction: "",
      allergyStatus: "known",
    },
  ],
  additionalInfo: {
    smokingStatus: "",
    alcoholUse: "",
    exerciseLevel: "",
    sleepQuality: "",
    otherConcerns: "",
    questionsForDoctor: "",
  },
  consentGiven: false,
};

type BriefGenerationState =
  | { status: "generated"; brief: PatientBrief }
  | { status: "failed"; message: string }
  | { status: "unavailable"; message: string };

export default function PatientIntakePage() {
  const { user, setSession } = useAuth();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<IntakeFormPayload>(INITIAL_PAYLOAD);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [retryingBrief, setRetryingBrief] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    appointmentId: string;
    intakeFormId: string;
    patientCode: string;
    submittedAt: string;
    confirmationMessage: string;
    briefGeneration: BriefGenerationState;
  } | null>(null);

  const startedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    Promise.all([
      apiFetch<{ departments: Department[] }>("/public/departments"),
      apiFetch<{ doctors: DoctorOption[] }>("/public/doctors"),
    ])
      .then(([depRes, docRes]) => {
        setDepartments(depRes.departments);
        setDoctors(docRes.doctors);
        setForm((prev) => {
          if (prev.personalInfo.departmentId) return prev;
          const firstDept = depRes.departments[0]?.id || "";
          const firstDoc =
            docRes.doctors.find((d) => d.department_id === firstDept)?.id ||
            docRes.doctors[0]?.id ||
            "";
          return {
            ...prev,
            personalInfo: {
              ...prev.personalInfo,
              departmentId: firstDept,
              doctorId: firstDoc,
            },
          };
        });
      })
      .catch(() => {
        setBannerError("Could not load clinic departments and doctors. Please refresh.");
      });
  }, []);

  useEffect(() => {
    if (user?.role === "patient" && !form.personalInfo.email) {
      setForm((prev) => ({
        ...prev,
        personalInfo: {
          ...prev.personalInfo,
          fullName: prev.personalInfo.fullName || user.fullName,
          email: prev.personalInfo.email || user.email,
        },
      }));
    }
  }, [user, form.personalInfo.email]);

  useEffect(() => {
    const saved = localStorage.getItem("medintake_intake_draft_v1");
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as IntakeFormPayload;
        setForm((prev) => ({ ...prev, ...parsed }));
      } catch {
        // ignore corrupt local draft
      }
    }
  }, []);

  const filteredDoctors = useMemo(() => {
    if (!form.personalInfo.departmentId) return doctors;
    const matches = doctors.filter((d) => d.department_id === form.personalInfo.departmentId);
    return matches.length > 0 ? matches : doctors;
  }, [doctors, form.personalInfo.departmentId]);

  const validateStep = (targetStep: number): boolean => {
    const errs: Record<string, string> = {};
    if (targetStep === 0) {
      if (form.personalInfo.fullName.trim().length < 2) errs.fullName = "Full name is required.";
      if (!form.personalInfo.dateOfBirth) errs.dateOfBirth = "Date of birth is required.";
      if (form.personalInfo.phone.trim().length < 6) errs.phone = "Valid phone number is required.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.personalInfo.email))
        errs.email = "Valid email address is required.";
      if (!form.personalInfo.appointmentDate)
        errs.appointmentDate = "Appointment date & time is required.";
      if (!form.personalInfo.departmentId) errs.departmentId = "Select a department.";
      if (!form.personalInfo.doctorId) errs.doctorId = "Select an assigned doctor.";
    } else if (targetStep === 1) {
      if (!form.chiefComplaint.primaryReason.trim()) {
        errs.primaryReason = "Please describe your primary reason for consultation.";
      }
    } else if (targetStep === 7) {
      if (!form.consentGiven) {
        errs.consentGiven = "You must confirm consent before submitting your health intake.";
      }
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNext = () => {
    setBannerError(null);
    if (!validateStep(step)) return;
    localStorage.setItem("medintake_intake_draft_v1", JSON.stringify(form));
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleBack = () => {
    setBannerError(null);
    setStep((s) => Math.max(0, s - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveDraft = async () => {
    setBannerError(null);
    setDraftStatus(null);
    localStorage.setItem("medintake_intake_draft_v1", JSON.stringify(form));

    if (!validateStep(0)) {
      setDraftStatus("Saved locally in browser. Complete Step 1 fields to sync draft to server.");
      return;
    }

    setSavingDraft(true);
    try {
      const res = await apiFetch<{ appointmentId: string; savedAt: string }>("/intakes/draft", {
        method: "POST",
        body: {
          ...form,
          personalInfo: {
            ...form.personalInfo,
            appointmentDate: new Date(form.personalInfo.appointmentDate).toISOString(),
          },
        },
      });
      setForm((prev) => ({ ...prev, appointmentId: res.appointmentId }));
      setDraftStatus(`Draft saved to server at ${new Date(res.savedAt).toLocaleTimeString()}.`);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : "Could not save draft to server.");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async () => {
    setBannerError(null);
    if (!validateStep(0) || !validateStep(1) || !validateStep(7)) {
      setBannerError("Please complete all required fields and consent before submitting.");
      return;
    }
    setSubmitting(true);
    try {
      const durationSec = Math.round((Date.now() - startedAtRef.current) / 1000);
      const res = await apiFetch<{
        appointmentId: string;
        intakeFormId: string;
        patientCode: string;
        submittedAt: string;
        confirmationMessage: string;
        briefGeneration?: Exclude<BriefGenerationState, { status: "unavailable" }>;
        portalToken: string | null;
      }>("/intakes/submit", {
        method: "POST",
        body: {
          ...form,
          completionDurationSeconds: durationSec,
          personalInfo: {
            ...form.personalInfo,
            appointmentDate: new Date(form.personalInfo.appointmentDate).toISOString(),
          },
        },
      });
      localStorage.removeItem("medintake_intake_draft_v1");
      if (res.portalToken && !user) {
        setSession(res.portalToken, {
          id: "portal-patient",
          email: form.personalInfo.email,
          fullName: form.personalInfo.fullName,
          role: "patient",
          adminScope: null,
          doctorId: null,
          patientId: res.patientCode,
        });
      }
      setSubmittedResult({
        ...res,
        briefGeneration:
          res.briefGeneration ?? {
            status: "unavailable",
            message:
              "The intake was recorded, but this backend did not return report status. Restart the backend to enable automatic report generation; your care team can still generate the brief.",
          },
      });
    } catch (err) {
      setBannerError(
        err instanceof ApiError
          ? err.message
          : "Submission failed. Your entered responses are preserved locally — please retry."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectedDeptName =
    departments.find((d) => d.id === form.personalInfo.departmentId)?.name || "Not selected";
  const selectedDoctorName =
    doctors.find((d) => d.id === form.personalInfo.doctorId)?.full_name || "Not selected";

  const downloadSubmittedBrief = () => {
    if (!submittedResult || submittedResult.briefGeneration.status !== "generated") return;
    try {
      exportClinicalBriefPdf(
        submittedResult.briefGeneration.brief,
        form.personalInfo.fullName,
        submittedResult.patientCode
      );
    } catch {
      setBannerError("PDF export failed. Please try again from My Submissions.");
    }
  };

  const retrySubmittedBrief = async () => {
    if (!submittedResult) return;
    setRetryingBrief(true);
    setBannerError(null);
    try {
      const response = await apiFetch<{ brief: PatientBrief }>(
        `/intakes/${submittedResult.appointmentId}/brief/retry`,
        { method: "POST" }
      );
      setSubmittedResult((current) =>
        current
          ? {
              ...current,
              briefGeneration: { status: "generated", brief: response.brief },
            }
          : current
      );
    } catch (err) {
      setBannerError(
        err instanceof ApiError
          ? err.message
          : "Report generation failed. Your submitted intake remains saved; please retry."
      );
    } finally {
      setRetryingBrief(false);
    }
  };

  if (submittedResult) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50">
        <Navbar />
        <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-12">
          <div className="card-surface p-8 space-y-6 text-center">
            <div className="w-14 h-14 mx-auto rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-teal-600" />
            </div>
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                Pre-Visit Intake Recorded
              </span>
              <h1 className="text-2xl font-bold text-[#0F2942]">Thank You, {form.personalInfo.fullName}</h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {submittedResult.confirmationMessage}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
              <div>
                <p className="text-slate-500">Patient Reference Code</p>
                <p className="font-bold text-[#0F2942] text-sm">{submittedResult.patientCode}</p>
              </div>
              <div>
                <p className="text-slate-500">Submitted At</p>
                <p className="font-semibold text-slate-800">
                  {new Date(submittedResult.submittedAt).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Department</p>
                <p className="font-semibold text-slate-800">{selectedDeptName}</p>
              </div>
              <div>
                <p className="text-slate-500">Assigned Doctor</p>
                <p className="font-semibold text-slate-800">{selectedDoctorName}</p>
              </div>
            </div>

            {submittedResult.briefGeneration.status === "generated" ? (
              <div className="p-4 rounded-lg bg-teal-50 border border-teal-200 text-left space-y-3">
                <p className="text-sm font-semibold text-teal-900">
                  {submittedResult.briefGeneration.brief.isDemoFallback
                    ? "Gemini could not generate the report; a clearly labeled structured fallback is ready."
                    : "Your AI-generated pre-visit draft is ready."}{" "}
                  A copy is also available in My Submissions.
                </p>
                <button
                  type="button"
                  onClick={downloadSubmittedBrief}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download report PDF
                </button>
              </div>
            ) : submittedResult.briefGeneration.status === "failed" ? (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-left text-sm text-amber-900 space-y-3">
                <p>
                  Intake was submitted, but the AI draft could not be generated:{" "}
                  {submittedResult.briefGeneration.message} You can retry without resubmitting.
                </p>
                <button
                  type="button"
                  onClick={retrySubmittedBrief}
                  disabled={retryingBrief}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  <RefreshCw className={`w-4 h-4 ${retryingBrief ? "animate-spin" : ""}`} />
                  {retryingBrief ? "Generating report..." : "Retry report generation"}
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-left text-sm text-amber-900 space-y-3">
                <p>{submittedResult.briefGeneration.message}</p>
                <button
                  type="button"
                  onClick={retrySubmittedBrief}
                  disabled={retryingBrief}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  <RefreshCw className={`w-4 h-4 ${retryingBrief ? "animate-spin" : ""}`} />
                  {retryingBrief ? "Generating report..." : "Retry report generation"}
                </button>
              </div>
            )}

            {bannerError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
                {bannerError}
              </div>
            )}

            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-left flex items-start gap-2.5 text-xs text-amber-900">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                This confirmation does not indicate a medical clearance or routine assessment. Your clinician will review your responses before or during your visit.
              </span>
            </div>

            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
              <Link
                href="/patient"
                className="px-5 py-2.5 rounded-lg bg-[#0F2942] hover:bg-[#163a5c] text-white text-sm font-semibold"
              >
                View My Submissions
              </Link>
              <Link
                href="/"
                className="px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold"
              >
                Return Home
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header & Progress */}
        <div className="card-surface p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                Step {step + 1} of {STEPS.length}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold text-[#0F2942]">{STEPS[step]}</h1>
            </div>
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={savingDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 self-start sm:self-auto"
            >
              <Save className="w-4 h-4 text-teal-600" />
              {savingDraft ? "Saving..." : "Save Draft"}
            </button>
          </div>

          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
            <div
              className="bg-teal-600 h-2 transition-all duration-300"
              style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
            />
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {STEPS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  if (idx <= step) setStep(idx);
                }}
                className={`text-[11px] py-1 px-1.5 rounded text-center truncate border ${
                  idx === step
                    ? "bg-[#0F2942] text-white border-[#0F2942] font-semibold"
                    : idx < step
                      ? "bg-teal-50 text-teal-800 border-teal-200 font-medium cursor-pointer"
                      : "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
                }`}
                title={label}
              >
                {idx + 1}. {label.split(" ")[0]}
              </button>
            ))}
          </div>

          {draftStatus && (
            <div className="text-xs text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
              {draftStatus}
            </div>
          )}
          {bannerError && (
            <div className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{bannerError}</span>
            </div>
          )}
        </div>

        {/* Step Content */}
        <div className="card-surface p-5 sm:p-7 space-y-5">
          {step === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="fullName" className="block text-sm font-medium text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  id="fullName"
                  type="text"
                  value={form.personalInfo.fullName}
                  onChange={(e) =>
                    setForm({ ...form, personalInfo: { ...form.personalInfo, fullName: e.target.value } })
                  }
                  placeholder="Enter patient's full legal name"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
                {fieldErrors.fullName && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.fullName}</p>
                )}
              </div>

              <div>
                <label htmlFor="dob" className="block text-sm font-medium text-slate-700 mb-1">
                  Date of Birth *
                </label>
                <input
                  id="dob"
                  type="date"
                  value={form.personalInfo.dateOfBirth}
                  onChange={(e) =>
                    setForm({ ...form, personalInfo: { ...form.personalInfo, dateOfBirth: e.target.value } })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
                {fieldErrors.dateOfBirth && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.dateOfBirth}</p>
                )}
              </div>

              <div>
                <label htmlFor="gender" className="block text-sm font-medium text-slate-700 mb-1">
                  Gender (Optional)
                </label>
                <select
                  id="gender"
                  value={form.personalInfo.gender}
                  onChange={(e) =>
                    setForm({ ...form, personalInfo: { ...form.personalInfo, gender: e.target.value } })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
                >
                  <option value="">Not specified</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Non-binary">Non-binary</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-slate-700 mb-1">
                  Phone Number *
                </label>
                <input
                  id="phone"
                  type="tel"
                  value={form.personalInfo.phone}
                  onChange={(e) =>
                    setForm({ ...form, personalInfo: { ...form.personalInfo, phone: e.target.value } })
                  }
                  placeholder="+91-98..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
                {fieldErrors.phone && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.phone}</p>
                )}
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">
                  Email Address *
                </label>
                <input
                  id="email"
                  type="email"
                  value={form.personalInfo.email}
                  onChange={(e) =>
                    setForm({ ...form, personalInfo: { ...form.personalInfo, email: e.target.value } })
                  }
                  placeholder="patient@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
                {fieldErrors.email && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.email}</p>
                )}
              </div>

              <div>
                <label htmlFor="dept" className="block text-sm font-medium text-slate-700 mb-1">
                  Department *
                </label>
                <select
                  id="dept"
                  value={form.personalInfo.departmentId}
                  onChange={(e) => {
                    const deptId = e.target.value;
                    const firstDoc =
                      doctors.find((d) => d.department_id === deptId)?.id || doctors[0]?.id || "";
                    setForm({
                      ...form,
                      personalInfo: {
                        ...form.personalInfo,
                        departmentId: deptId,
                        doctorId: firstDoc,
                      },
                    });
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
                >
                  <option value="">Select department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.departmentId && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.departmentId}</p>
                )}
              </div>

              <div>
                <label htmlFor="doctor" className="block text-sm font-medium text-slate-700 mb-1">
                  Assigned Doctor *
                </label>
                <select
                  id="doctor"
                  value={form.personalInfo.doctorId}
                  onChange={(e) =>
                    setForm({ ...form, personalInfo: { ...form.personalInfo, doctorId: e.target.value } })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
                >
                  <option value="">Select doctor</option>
                  {filteredDoctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.full_name} ({doc.specialty})
                    </option>
                  ))}
                </select>
                {fieldErrors.doctorId && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.doctorId}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="apptDate" className="block text-sm font-medium text-slate-700 mb-1">
                  Preferred Appointment Date & Time *
                </label>
                <input
                  id="apptDate"
                  type="datetime-local"
                  value={form.personalInfo.appointmentDate}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      personalInfo: { ...form.personalInfo, appointmentDate: e.target.value },
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
                {fieldErrors.appointmentDate && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.appointmentDate}</p>
                )}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label htmlFor="primaryReason" className="block text-sm font-medium text-slate-700 mb-1">
                  Primary Reason for Consultation *
                </label>
                <input
                  id="primaryReason"
                  type="text"
                  value={form.chiefComplaint.primaryReason}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      chiefComplaint: { ...form.chiefComplaint, primaryReason: e.target.value },
                    })
                  }
                  placeholder="e.g., Persistent evening fever, follow-up for hypertension"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
                {fieldErrors.primaryReason && (
                  <p className="text-xs text-rose-600 mt-1">{fieldErrors.primaryReason}</p>
                )}
              </div>

              <div>
                <label htmlFor="mainConcern" className="block text-sm font-medium text-slate-700 mb-1">
                  Main Health Concern (in your own words)
                </label>
                <textarea
                  id="mainConcern"
                  rows={3}
                  value={form.chiefComplaint.mainConcern}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      chiefComplaint: { ...form.chiefComplaint, mainConcern: e.target.value },
                    })
                  }
                  placeholder="Describe what prompted this visit and how it affects your daily routine"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="goals" className="block text-sm font-medium text-slate-700 mb-1">
                  Your Consultation Goals
                </label>
                <textarea
                  id="goals"
                  rows={2}
                  value={form.chiefComplaint.consultationGoals}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      chiefComplaint: { ...form.chiefComplaint, consultationGoals: e.target.value },
                    })
                  }
                  placeholder="What would you like to clarify or achieve during this appointment?"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600">
                  Add each symptom you are currently experiencing. Leave blank or remove if none.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      symptoms: [
                        ...form.symptoms,
                        {
                          name: "",
                          onsetDate: "",
                          duration: "",
                          severity: 5,
                          frequency: "",
                          associatedSymptoms: "",
                          aggravatingFactors: "",
                          relievingFactors: "",
                          status: "reported",
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" /> Add Symptom
                </button>
              </div>

              {form.symptoms.map((sym, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-[#0F2942]">
                      Symptom #{idx + 1}
                    </span>
                    {form.symptoms.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            symptoms: form.symptoms.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-xs text-rose-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Symptom Name or Description
                      </label>
                      <input
                        type="text"
                        value={sym.name}
                        onChange={(e) => {
                          const next = [...form.symptoms];
                          next[idx] = { ...sym, name: e.target.value };
                          setForm({ ...form, symptoms: next });
                        }}
                        placeholder="e.g., Fatigue, headache, cough, chest tightness"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        When did it start?
                      </label>
                      <input
                        type="text"
                        value={sym.onsetDate}
                        onChange={(e) => {
                          const next = [...form.symptoms];
                          next[idx] = { ...sym, onsetDate: e.target.value };
                          setForm({ ...form, symptoms: next });
                        }}
                        placeholder="e.g., 5 days ago / Nov 20"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Duration</label>
                      <input
                        type="text"
                        value={sym.duration}
                        onChange={(e) => {
                          const next = [...form.symptoms];
                          next[idx] = { ...sym, duration: e.target.value };
                          setForm({ ...form, symptoms: next });
                        }}
                        placeholder="e.g., 10-15 mins, all day"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Severity (1–10 as reported):{" "}
                        <span className="font-bold text-[#0F2942]">{sym.severity ?? "Not set"}</span>
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        value={sym.severity ?? 5}
                        onChange={(e) => {
                          const next = [...form.symptoms];
                          next[idx] = { ...sym, severity: Number(e.target.value) };
                          setForm({ ...form, symptoms: next });
                        }}
                        className="w-full accent-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Frequency</label>
                      <input
                        type="text"
                        value={sym.frequency}
                        onChange={(e) => {
                          const next = [...form.symptoms];
                          next[idx] = { ...sym, frequency: e.target.value };
                          setForm({ ...form, symptoms: next });
                        }}
                        placeholder="e.g., Constant, intermittent, evening only"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Associated Symptoms
                      </label>
                      <input
                        type="text"
                        value={sym.associatedSymptoms}
                        onChange={(e) => {
                          const next = [...form.symptoms];
                          next[idx] = { ...sym, associatedSymptoms: e.target.value };
                          setForm({ ...form, symptoms: next });
                        }}
                        placeholder="e.g., Sweating, nausea, body ache"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        What makes it worse?{" "}
                        {(sym.severity ?? 0) >= 7 && (
                          <span className="text-amber-700 font-semibold">(Recommended for severity ≥ 7)</span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={sym.aggravatingFactors}
                        onChange={(e) => {
                          const next = [...form.symptoms];
                          next[idx] = { ...sym, aggravatingFactors: e.target.value };
                          setForm({ ...form, symptoms: next });
                        }}
                        placeholder="e.g., Climbing stairs, cold air"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        What improves it?
                      </label>
                      <input
                        type="text"
                        value={sym.relievingFactors}
                        onChange={(e) => {
                          const next = [...form.symptoms];
                          next[idx] = { ...sym, relievingFactors: e.target.value };
                          setForm({ ...form, symptoms: next });
                        }}
                        placeholder="e.g., Rest, hydration"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600">
                Please distinguish between conditions you know you do not have (<strong>None</strong>) and details you are unsure about (<strong>Unknown</strong>).
              </p>
              <TagListInput
                label="Previously Diagnosed Conditions"
                placeholder="e.g., Type 2 Diabetes (2020), Hypertension"
                items={form.medicalHistory.diagnosedConditions}
                onChange={(items) =>
                  setForm({
                    ...form,
                    medicalHistory: { ...form.medicalHistory, diagnosedConditions: items },
                  })
                }
                statusChoice={form.medicalHistory.unknownStatus.diagnosedConditions || "known"}
                onStatusChange={(s) =>
                  setForm({
                    ...form,
                    medicalHistory: {
                      ...form.medicalHistory,
                      unknownStatus: { ...form.medicalHistory.unknownStatus, diagnosedConditions: s },
                    },
                  })
                }
              />

              <TagListInput
                label="Previous Hospitalizations"
                placeholder="e.g., Dengue admission (2022)"
                items={form.medicalHistory.previousHospitalizations}
                onChange={(items) =>
                  setForm({
                    ...form,
                    medicalHistory: { ...form.medicalHistory, previousHospitalizations: items },
                  })
                }
                statusChoice={form.medicalHistory.unknownStatus.previousHospitalizations || "known"}
                onStatusChange={(s) =>
                  setForm({
                    ...form,
                    medicalHistory: {
                      ...form.medicalHistory,
                      unknownStatus: {
                        ...form.medicalHistory.unknownStatus,
                        previousHospitalizations: s,
                      },
                    },
                  })
                }
              />

              <TagListInput
                label="Previous Surgeries"
                placeholder="e.g., Appendectomy (2015)"
                items={form.medicalHistory.previousSurgeries}
                onChange={(items) =>
                  setForm({
                    ...form,
                    medicalHistory: { ...form.medicalHistory, previousSurgeries: items },
                  })
                }
                statusChoice={form.medicalHistory.unknownStatus.previousSurgeries || "known"}
                onStatusChange={(s) =>
                  setForm({
                    ...form,
                    medicalHistory: {
                      ...form.medicalHistory,
                      unknownStatus: { ...form.medicalHistory.unknownStatus, previousSurgeries: s },
                    },
                  })
                }
              />

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-semibold text-[#0F2942]">
                    Relevant Family Medical History
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        medicalHistory: {
                          ...form.medicalHistory,
                          familyMedicalHistory: "",
                          unknownStatus: {
                            ...form.medicalHistory.unknownStatus,
                            familyMedicalHistory:
                              form.medicalHistory.unknownStatus.familyMedicalHistory === "unknown"
                                ? "known"
                                : "unknown",
                          },
                        },
                      })
                    }
                    className={`px-2.5 py-1 rounded text-xs font-medium border ${
                      form.medicalHistory.unknownStatus.familyMedicalHistory === "unknown"
                        ? "bg-[#0F2942] text-white border-[#0F2942]"
                        : "bg-white text-slate-600 border-slate-300"
                    }`}
                  >
                    Mark as Unknown
                  </button>
                </div>
                {form.medicalHistory.unknownStatus.familyMedicalHistory !== "unknown" && (
                  <textarea
                    rows={2}
                    value={form.medicalHistory.familyMedicalHistory}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        medicalHistory: {
                          ...form.medicalHistory,
                          familyMedicalHistory: e.target.value,
                        },
                      })
                    }
                    placeholder="e.g., Father has diabetes, Mother has hypertension"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                  />
                )}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">
                  List prescription, over-the-counter, or herbal medications you currently take.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        medications: [
                          {
                            medicationName: "Unknown",
                            dosage: "",
                            frequency: "",
                            reason: "",
                            adherence: "",
                            sideEffects: "",
                            isUnknown: true,
                          },
                        ],
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold"
                  >
                    Medications Unknown
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        medications: [
                          ...form.medications.filter((m) => !m.isUnknown),
                          {
                            medicationName: "",
                            dosage: "",
                            frequency: "",
                            reason: "",
                            adherence: "",
                            sideEffects: "",
                            isUnknown: false,
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-4 h-4" /> Add Medication
                  </button>
                </div>
              </div>

              {form.medications.map((med, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-[#0F2942]">
                      {med.isUnknown ? "Medication Status: Unknown" : `Medication #${idx + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          medications: form.medications.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-xs text-rose-600 hover:underline inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>

                  {!med.isUnknown && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Medication Name
                        </label>
                        <input
                          type="text"
                          value={med.medicationName}
                          onChange={(e) => {
                            const next = [...form.medications];
                            next[idx] = { ...med, medicationName: e.target.value };
                            setForm({ ...form, medications: next });
                          }}
                          placeholder="e.g., Metformin"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Dosage (as reported)
                        </label>
                        <input
                          type="text"
                          value={med.dosage}
                          onChange={(e) => {
                            const next = [...form.medications];
                            next[idx] = { ...med, dosage: e.target.value };
                            setForm({ ...form, medications: next });
                          }}
                          placeholder="e.g., 500 mg"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Frequency</label>
                        <input
                          type="text"
                          value={med.frequency}
                          onChange={(e) => {
                            const next = [...form.medications];
                            next[idx] = { ...med, frequency: e.target.value };
                            setForm({ ...form, medications: next });
                          }}
                          placeholder="e.g., Twice daily"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Reason for taking
                        </label>
                        <input
                          type="text"
                          value={med.reason}
                          onChange={(e) => {
                            const next = [...form.medications];
                            next[idx] = { ...med, reason: e.target.value };
                            setForm({ ...form, medications: next });
                          }}
                          placeholder="e.g., Blood sugar"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Adherence
                        </label>
                        <input
                          type="text"
                          value={med.adherence}
                          onChange={(e) => {
                            const next = [...form.medications];
                            next[idx] = { ...med, adherence: e.target.value };
                            setForm({ ...form, medications: next });
                          }}
                          placeholder="e.g., Taken regularly / missed 2 doses"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Side effects experienced
                        </label>
                        <input
                          type="text"
                          value={med.sideEffects}
                          onChange={(e) => {
                            const next = [...form.medications];
                            next[idx] = { ...med, sideEffects: e.target.value };
                            setForm({ ...form, medications: next });
                          }}
                          placeholder="e.g., None, or nausea / dizziness"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">
                  Report known drug, food, or environmental allergies—or select an explicit status.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        allergies: [
                          {
                            allergen: "No known allergies",
                            allergyType: "None",
                            reaction: "None",
                            allergyStatus: "none_known",
                          },
                        ],
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    No Known Allergies
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        allergies: [
                          {
                            allergen: "Allergy status unknown",
                            allergyType: "",
                            reaction: "",
                            allergyStatus: "unknown",
                          },
                        ],
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800"
                  >
                    Allergy Status Unknown
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        allergies: [
                          ...form.allergies.filter((a) => a.allergyStatus === "known"),
                          { allergen: "", allergyType: "Medication", reaction: "", allergyStatus: "known" },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                  >
                    <Plus className="w-4 h-4" /> Add Allergy
                  </button>
                </div>
              </div>

              {form.allergies.map((alg, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-[#0F2942]">
                      {alg.allergyStatus === "none_known"
                        ? "Explicitly Marked: No Known Allergies"
                        : alg.allergyStatus === "unknown"
                          ? "Explicitly Marked: Unknown Allergy Status"
                          : `Known Allergy #${idx + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          allergies: form.allergies.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-xs text-rose-600 hover:underline inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>

                  {alg.allergyStatus === "known" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Allergen
                        </label>
                        <input
                          type="text"
                          value={alg.allergen}
                          onChange={(e) => {
                            const next = [...form.allergies];
                            next[idx] = { ...alg, allergen: e.target.value };
                            setForm({ ...form, allergies: next });
                          }}
                          placeholder="e.g., Penicillin, Peanuts"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Allergy Type
                        </label>
                        <select
                          value={alg.allergyType}
                          onChange={(e) => {
                            const next = [...form.allergies];
                            next[idx] = { ...alg, allergyType: e.target.value };
                            setForm({ ...form, allergies: next });
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        >
                          <option value="Medication">Medication</option>
                          <option value="Food">Food</option>
                          <option value="Environmental">Environmental</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Reported Reaction
                        </label>
                        <input
                          type="text"
                          value={alg.reaction}
                          onChange={(e) => {
                            const next = [...form.allergies];
                            next[idx] = { ...alg, reaction: e.target.value };
                            setForm({ ...form, allergies: next });
                          }}
                          placeholder="e.g., Hives, swelling, rash"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {step === 6 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Smoking / Tobacco Use
                </label>
                <select
                  value={form.additionalInfo.smokingStatus}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      additionalInfo: { ...form.additionalInfo, smokingStatus: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="">Not provided</option>
                  <option value="Non-smoker">Non-smoker</option>
                  <option value="Former smoker">Former smoker</option>
                  <option value="Current smoker">Current smoker</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Alcohol Use</label>
                <select
                  value={form.additionalInfo.alcoholUse}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      additionalInfo: { ...form.additionalInfo, alcoholUse: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="">Not provided</option>
                  <option value="None">None</option>
                  <option value="Occasional">Occasional</option>
                  <option value="Regular">Regular</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Physical Activity
                </label>
                <input
                  type="text"
                  value={form.additionalInfo.exerciseLevel}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      additionalInfo: { ...form.additionalInfo, exerciseLevel: e.target.value },
                    })
                  }
                  placeholder="e.g., Walks 30 mins daily"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sleep Quality</label>
                <input
                  type="text"
                  value={form.additionalInfo.sleepQuality}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      additionalInfo: { ...form.additionalInfo, sleepQuality: e.target.value },
                    })
                  }
                  placeholder="e.g., 6-7 hours, disturbed recently"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Other Health Concerns
                </label>
                <textarea
                  rows={2}
                  value={form.additionalInfo.otherConcerns}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      additionalInfo: { ...form.additionalInfo, otherConcerns: e.target.value },
                    })
                  }
                  placeholder="Any additional context you want your doctor to know"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Specific Questions for Your Doctor
                </label>
                <textarea
                  rows={2}
                  value={form.additionalInfo.questionsForDoctor}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      additionalInfo: { ...form.additionalInfo, questionsForDoctor: e.target.value },
                    })
                  }
                  placeholder="e.g., Should I do blood tests before my next visit?"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-[#0F2942]">Personal & Visit Details</h3>
                    <button
                      type="button"
                      onClick={() => setStep(0)}
                      className="text-xs text-teal-700 font-semibold inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                  <p>{form.personalInfo.fullName} ({form.personalInfo.dateOfBirth})</p>
                  <p className="text-xs text-slate-600">{form.personalInfo.phone} • {form.personalInfo.email}</p>
                  <p className="text-xs text-slate-600">{selectedDeptName} — {selectedDoctorName}</p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-[#0F2942]">Chief Complaint</h3>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-xs text-teal-700 font-semibold inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                  <p className="font-medium">{form.chiefComplaint.primaryReason || "Not provided"}</p>
                  <p className="text-xs text-slate-600">{form.chiefComplaint.mainConcern || "No extra description"}</p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-[#0F2942]">Symptoms ({form.symptoms.filter((s) => s.name).length})</h3>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="text-xs text-teal-700 font-semibold inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                  {form.symptoms.filter((s) => s.name).length === 0 ? (
                    <p className="text-xs text-slate-500">None entered</p>
                  ) : (
                    form.symptoms
                      .filter((s) => s.name)
                      .map((s, i) => (
                        <p key={i} className="text-xs text-slate-700">
                          • {s.name} (Severity {s.severity ?? "N/A"}/10, Onset: {s.onsetDate || "Not provided"})
                        </p>
                      ))
                  )}
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-[#0F2942]">History, Meds & Allergies</h3>
                    <button
                      type="button"
                      onClick={() => setStep(4)}
                      className="text-xs text-teal-700 font-semibold inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                  <p className="text-xs text-slate-700">
                    Conditions: {form.medicalHistory.diagnosedConditions.join(", ") || form.medicalHistory.unknownStatus.diagnosedConditions || "Not provided"}
                  </p>
                  <p className="text-xs text-slate-700">
                    Medications: {form.medications.map((m) => m.medicationName).filter(Boolean).join(", ") || "None entered"}
                  </p>
                  <p className="text-xs text-slate-700">
                    Allergies: {form.allergies.map((a) => a.allergen || a.allergyStatus).join(", ")}
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/60 space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.consentGiven}
                    onChange={(e) => setForm({ ...form, consentGiven: e.target.checked })}
                    className="mt-1 w-4 h-4 accent-teal-600"
                  />
                  <span className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                    <strong>Patient Consent:</strong> I confirm that the information provided above is accurate to the best of my knowledge, and I consent to MedIntake organizing these responses into a clinician-reviewed pre-visit brief for my scheduled consultation. I understand MedIntake is not an emergency or diagnostic service.
                  </span>
                </label>
                {fieldErrors.consentGiven && (
                  <p className="text-xs text-rose-600 font-medium">{fieldErrors.consentGiven}</p>
                )}
              </div>
            </div>
          )}

          {/* Navigation Controls */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={handleBack}
              disabled={step === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-sm font-semibold text-slate-700"
            >
              <ChevronLeft className="w-4 h-4" /> Previous
            </button>

            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#0F2942] hover:bg-[#163a5c] text-white text-sm font-semibold shadow-sm"
              >
                Continue <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? "Submitting..." : "Submit Pre-Visit Intake"}
              </button>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
