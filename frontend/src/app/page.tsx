import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Lock,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#0B1F33] via-[#0F2942] to-[#133859] text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-span-7 space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full bg-teal-500/15 border border-teal-400/30 px-3.5 py-1.5 text-xs font-semibold text-teal-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  AI-Assisted Pre-Visit Triage & Clinical Brief Platform
                </div>
                <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.12] text-white">
                  Your Health Story, Ready Before Your Visit.
                </h1>
                <p className="text-lg text-slate-200 max-w-2xl leading-relaxed">
                  Complete your pre-visit information online and help your doctor prepare for a more informed consultation.
                </p>

                <div className="flex flex-col sm:flex-row gap-4 pt-2">
                  <Link
                    href="/intake"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#0B1F33] font-bold text-base shadow-lg transition-colors"
                  >
                    Start Patient Intake
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    href="/patient/login"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/25 font-semibold text-base transition-colors"
                  >
                    <UserCheck className="w-4 h-4 text-teal-300" />
                    Patient Login
                  </Link>
                  <Link
                    href="/staff/login"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/25 font-semibold text-base transition-colors"
                  >
                    <Stethoscope className="w-4 h-4 text-teal-300" />
                    Staff Login
                  </Link>
                </div>

                <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-teal-400" /> Role-Based Access Control
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-400" /> Explicit Patient Consent
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" /> Clinician-Verified Briefs
                  </span>
                </div>
              </div>

              {/* Clinical Brief Preview Card */}
              <div className="lg:col-span-5">
                <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200/80 p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                        Clinician Preview
                      </span>
                      <h2 className="text-base font-bold text-[#0F2942]">
                        Pre-Visit Clinical Brief (AI Draft)
                      </h2>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                      Needs clinician review
                    </span>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
                      <p className="font-semibold text-[#0F2942]">Chief Complaint</p>
                      <p className="text-slate-600 mt-0.5">
                        Persistent fatigue and evening fever for 10 days (patient-reported).
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200/80 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-rose-900">Configured Clinical Flag</p>
                        <p className="text-rose-800 mt-0.5">
                          Possible medication side effect mentioned; family history not specified.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                        <p className="font-semibold text-slate-700">Allergies</p>
                        <p className="text-slate-600">Sulfa drugs (Rash)</p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70">
                        <p className="font-semibold text-slate-700">Medications</p>
                        <p className="text-slate-600">Metformin 500 mg BD</p>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-2.5">
                    Every generated brief is labeled as an AI draft and retains full access to original patient responses.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Product Introduction */}
        <section className="py-16 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mx-auto text-center space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                Built for Modern Outpatient Care
              </span>
              <h2 className="text-3xl font-bold text-[#0F2942]">
                Less Paperwork, More Meaningful Consultation Time
              </h2>
              <p className="text-slate-600 leading-relaxed">
                MedIntake digitizes pre-visit patient questionnaires, applies clinician-approved review rules to surface missing details or warning signs, and prepares a concise, editable brief for the doctor—without ever making autonomous diagnoses or treatment decisions.
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="py-16 bg-slate-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-12">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2942]">How MedIntake Works</h2>
              <p className="text-slate-600 mt-2">A structured three-step workflow connecting patients and clinicians.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  step: "01",
                  icon: ClipboardCheck,
                  title: "Patient Completes Guided Intake",
                  desc: "On any phone or computer, patients answer an 8-step questionnaire covering symptoms, history, medications, allergies, and visit questions—with draft saving and explicit consent.",
                },
                {
                  step: "02",
                  icon: ShieldCheck,
                  title: "Rule-Based Flagging & AI Brief",
                  desc: "Clinician-approved rules flag warning keywords, high severity, missing fields, or conflicting answers. Authorized doctors generate a structured AI draft brief in one click.",
                },
                {
                  step: "03",
                  icon: FileText,
                  title: "Doctor Reviews, Approves & Exports",
                  desc: "Doctors verify the brief alongside original patient responses, edit clinical notes, approve the final brief, mark the case reviewed, and export a formatted PDF.",
                },
              ].map((item) => (
                <div key={item.step} className="card-surface p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center">
                      <item.icon className="w-5 h-5 text-teal-700" />
                    </div>
                    <span className="text-sm font-bold text-slate-300">STEP {item.step}</span>
                  </div>
                  <h3 className="text-lg font-bold text-[#0F2942]">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features & Benefits */}
        <section className="py-16 bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
              <div className="space-y-6">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                    Core Capabilities
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2942] mt-1">
                    Designed Around Clinical Safety & Clarity
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    {
                      icon: Sparkles,
                      title: "13-Section AI Briefs",
                      desc: "Never fabricates missing data; marks unavailable fields clearly as Not provided.",
                    },
                    {
                      icon: AlertTriangle,
                      title: "Configurable Triage Rules",
                      desc: "Clinician-approved flags explain exact reasons and never assure patients of medical safety.",
                    },
                    {
                      icon: Clock,
                      title: "Save Draft & Resume",
                      desc: "Mobile-first 8-step intake distinguishes explicitly unknown answers from unanswered ones.",
                    },
                    {
                      icon: Lock,
                      title: "Strict Backend RBAC",
                      desc: "Doctors see only assigned patients; sensitive clinical and admin actions are audit-logged.",
                    },
                  ].map((f) => (
                    <div key={f.title} className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                      <f.icon className="w-5 h-5 text-teal-700" />
                      <h3 className="font-bold text-sm text-[#0F2942]">{f.title}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{f.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Entry Points */}
              <div className="space-y-6">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                    Get Started
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2942] mt-1">
                    Role-Specific Entry Points
                  </h2>
                </div>
                <div className="space-y-4">
                  <div className="card-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-l-4 border-l-teal-600">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-teal-700 font-semibold text-xs uppercase">
                        <UserCheck className="w-4 h-4" /> For Patients
                      </div>
                      <h3 className="text-lg font-bold text-[#0F2942]">Pre-Visit Health Questionnaire</h3>
                      <p className="text-sm text-slate-600">
                        Share symptoms, medications, allergies, and questions in under 5 minutes.
                      </p>
                    </div>
                    <Link
                      href="/intake"
                      className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors"
                    >
                      Start Intake <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>

                  <div className="card-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-l-4 border-l-[#0F2942]">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-[#0F2942] font-semibold text-xs uppercase">
                        <Stethoscope className="w-4 h-4" /> For Doctors & Admins
                      </div>
                      <h3 className="text-lg font-bold text-[#0F2942]">Clinician & Admin Portal</h3>
                      <p className="text-sm text-slate-600">
                        Review assigned patients, generate/approve AI briefs, or manage triage rules and staff.
                      </p>
                    </div>
                    <Link
                      href="/login"
                      className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0F2942] hover:bg-[#163a5c] text-white text-sm font-semibold transition-colors"
                    >
                      Portal Login <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
