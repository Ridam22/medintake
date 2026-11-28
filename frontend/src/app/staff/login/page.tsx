"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiError } from "@/lib/api";

interface DemoAccount {
  role: string;
  label: string;
  email: string;
  password: string;
}

export default function StaffLoginPage() {
  const { user, login, logout } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [staffDemoAccounts, setStaffDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    if (user) {
      if (user.role === "doctor") router.replace("/doctor");
      else if (user.role === "admin") router.replace("/admin");
      else router.replace("/patient");
    }
  }, [user, router]);

  useEffect(() => {
    apiFetch<{ accounts: DemoAccount[] }>("/auth/demo-accounts")
      .then((res) =>
        setStaffDemoAccounts(
          (res.accounts || []).filter((a) => a.role === "doctor" || a.role === "admin")
        )
      )
      .catch(() => setStaffDemoAccounts([]));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      if (loggedIn.role === "patient") {
        logout();
        setError(
          "This portal is restricted to Doctors and Administrators. Patients must sign in via the Patient Portal."
        );
        return;
      }
      router.push(loggedIn.role === "doctor" ? "/doctor" : "/admin");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Authentication failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 card-surface p-6 sm:p-8 border-t-4 border-t-[#0F2942]">
          <div className="flex items-center justify-between mb-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#0F2942]">
                Clinician & Administration Portal
              </span>
              <h1 className="text-2xl font-bold text-[#0F2942] mt-0.5">Staff Sign In</h1>
              <p className="text-sm text-slate-600 mt-1">
                Authorized access for Doctors and System Administrators. All clinical and admin actions are audit-logged.
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#0F2942]/10 flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5 text-[#0F2942]" />
            </div>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-sm text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <div className="space-y-1">
                <p>{error}</p>
                {error.includes("Patient Portal") && (
                  <Link href="/patient/login" className="inline-block font-semibold underline text-rose-900">
                    Go to Patient Login →
                  </Link>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Staff Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="dr.sharma@medintake.demo"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#0F2942] hover:bg-[#163a5c] disabled:opacity-60 text-white font-semibold text-sm transition-colors shadow-sm"
            >
              {submitting ? "Verifying Credentials..." : "Sign In to Staff Workspace"}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              Role-scoped backend authorization enforced
            </span>
            <Link href="/staff/signup" className="font-semibold text-[#0F2942] hover:underline">
              Doctor? Request an account →
            </Link>
            <Link href="/patient/login" className="font-semibold text-teal-700 hover:underline">
              Patient Login →
            </Link>
          </div>
        </div>

        {/* Synthetic Staff Demo Accounts */}
        <div className="lg:col-span-5 card-surface p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#0F2942]">
            <KeyRound className="w-5 h-5 text-teal-600" />
            <h2 className="text-base font-bold">Synthetic Staff Demo Accounts</h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Select a synthetic clinician or administrator account below to explore the Doctor Dashboard or Admin Console.
          </p>
          <div className="space-y-2.5">
            {staffDemoAccounts.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.password);
                  setError(null);
                }}
                className="w-full text-left p-3 rounded-lg border border-slate-200 hover:border-[#0F2942] hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0F2942]">{acc.label}</span>
                  <span
                    className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded ${
                      acc.role === "admin"
                        ? "bg-indigo-50 text-indigo-800"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {acc.role}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 font-mono">
                  {acc.email} / {acc.password}
                </p>
              </button>
            ))}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
