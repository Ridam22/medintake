"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ShieldCheck, Stethoscope, User } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/lib/auth-context";

export default function PortalLoginChooserPage() {
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user) {
      if (user.role === "doctor") router.replace("/doctor");
      else if (user.role === "admin") router.replace("/admin");
      else router.replace("/patient");
    }
  }, [user, router]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-14 space-y-8">
        <div className="text-center space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
            MedIntake Portals
          </span>
          <h1 className="text-3xl font-bold text-[#0F2942]">Select Your Login Portal</h1>
          <p className="text-sm text-slate-600 max-w-xl mx-auto">
            Patients and healthcare staff have dedicated login portals and role-specific dashboards.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="card-surface p-7 border-t-4 border-t-teal-600 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center">
                <User className="w-6 h-6 text-teal-700" />
              </div>
              <h2 className="text-xl font-bold text-[#0F2942]">Patient Portal</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Sign in or register as a patient to view upcoming visits, track submitted intake questionnaires, and review recorded consent details.
              </p>
            </div>
            <div className="space-y-2.5">
              <Link
                href="/patient/login"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors"
              >
                Patient Login / Register <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/intake"
                className="w-full inline-flex items-center justify-center px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
              >
                Or Start Pre-Visit Intake Directly
              </Link>
            </div>
          </div>

          <div className="card-surface p-7 border-t-4 border-t-[#0F2942] flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-xl bg-[#0F2942]/10 flex items-center justify-center">
                <Stethoscope className="w-6 h-6 text-[#0F2942]" />
              </div>
              <h2 className="text-xl font-bold text-[#0F2942]">Staff Portal (Doctor & Admin)</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Authorized login for doctors to review assigned patients, generate/approve AI clinical briefs, and for administrators to manage clinic operations.
              </p>
            </div>
            <div className="space-y-2.5">
              <Link
                href="/staff/login"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#0F2942] hover:bg-[#163a5c] text-white text-sm font-semibold transition-colors"
              >
                Staff Login <ArrowRight className="w-4 h-4" />
              </Link>
              <p className="text-[11px] text-slate-500 text-center inline-flex items-center justify-center gap-1 w-full">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
                Protected by role-based backend authorization
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
