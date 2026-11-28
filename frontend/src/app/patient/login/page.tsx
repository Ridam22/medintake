"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  ClipboardList,
  KeyRound,
  Lock,
  Mail,
  User,
  UserPlus,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiError } from "@/lib/api";
import { AuthUser } from "@/lib/types";

interface DemoAccount {
  role: string;
  label: string;
  email: string;
  password: string;
}

export default function PatientLoginPage() {
  const { user, login, logout, setSession } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [dob, setDob] = useState("");
  const [phone, setPhone] = useState("");
  const [gender, setGender] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [patientDemoAccounts, setPatientDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    if (user) {
      if (user.role === "patient") router.replace("/patient");
      else if (user.role === "doctor") router.replace("/doctor");
      else router.replace("/admin");
    }
  }, [user, router]);

  useEffect(() => {
    apiFetch<{ accounts: DemoAccount[] }>("/auth/demo-accounts")
      .then((res) =>
        setPatientDemoAccounts((res.accounts || []).filter((a) => a.role === "patient"))
      )
      .catch(() => setPatientDemoAccounts([]));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        const loggedIn = await login(email, password);
        if (loggedIn.role !== "patient") {
          logout();
          setError(
            "This login page is for patients only. Doctors and administrators must sign in through the Staff Portal."
          );
          return;
        }
        router.push("/patient");
      } else {
        const res = await apiFetch<{ token: string; user: AuthUser }>(
          "/auth/register-patient",
          {
            method: "POST",
            body: { fullName, email, password, dateOfBirth: dob, phone, gender },
            token: null,
          }
        );
        setSession(res.token, res.user);
        router.push("/patient");
      }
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
        <div className="lg:col-span-7 card-surface p-6 sm:p-8 border-t-4 border-t-teal-600">
          <div className="flex items-center justify-between mb-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                Patient Portal
              </span>
              <h1 className="text-2xl font-bold text-[#0F2942] mt-0.5">
                {mode === "login" ? "Patient Sign In" : "Create Patient Account"}
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                {mode === "login"
                  ? "View your upcoming appointments, consent records, and submitted pre-visit intakes."
                  : "Register to track your pre-visit questionnaires and appointment schedule."}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
              {mode === "login" ? (
                <User className="w-5 h-5 text-teal-700" />
              ) : (
                <UserPlus className="w-5 h-5 text-teal-700" />
              )}
            </div>
          </div>

          <div className="flex rounded-lg bg-slate-100 p-1 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors ${
                mode === "login" ? "bg-white text-[#0F2942] shadow-sm" : "text-slate-600"
              }`}
            >
              Patient Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors ${
                mode === "register" ? "bg-white text-[#0F2942] shadow-sm" : "text-slate-600"
              }`}
            >
              New Patient Registration
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-sm text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <div className="space-y-1">
                <p>{error}</p>
                {error.includes("Staff Portal") && (
                  <Link href="/staff/login" className="inline-block font-semibold underline text-rose-900">
                    Go to Staff Login →
                  </Link>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Anjali Verma"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      required
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91-98..."
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Gender (Optional)
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      <option value="">Prefer not to say</option>
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="patient@medintake.demo"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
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
                  minLength={mode === "register" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors shadow-sm"
            >
              {submitting
                ? "Please wait..."
                : mode === "login"
                  ? "Sign In to Patient Dashboard"
                  : "Register & Continue"}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Want to submit a form without logging in?{" "}
              <Link href="/intake" className="font-semibold text-teal-700 hover:underline">
                Start Intake directly
              </Link>
            </span>
            <Link href="/staff/login" className="font-semibold text-[#0F2942] hover:underline">
              Doctor / Admin? Staff Login →
            </Link>
          </div>
        </div>

        {/* Side Panel: Quick Intake + Patient Demo Account */}
        <div className="lg:col-span-5 space-y-4">
          <div className="card-surface p-6 space-y-3 bg-gradient-to-br from-teal-50/80 to-white border-teal-200">
            <div className="flex items-center gap-2 text-teal-800">
              <ClipboardList className="w-5 h-5" />
              <h2 className="text-base font-bold">Quick Pre-Visit Intake</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Have an upcoming appointment? You can complete the 8-step pre-visit health questionnaire right away without creating a password first.
            </p>
            <Link
              href="/intake"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
            >
              Start Patient Intake <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {patientDemoAccounts.length > 0 && (
            <div className="card-surface p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#0F2942]">
                <KeyRound className="w-5 h-5 text-teal-600" />
                <h2 className="text-base font-bold">Synthetic Patient Demo Login</h2>
              </div>
              <p className="text-xs text-slate-600">
                Click below to autofill the synthetic demo patient credentials.
              </p>
              {patientDemoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setEmail(acc.email);
                    setPassword(acc.password);
                    setError(null);
                  }}
                  className="w-full text-left p-3 rounded-lg border border-slate-200 hover:border-teal-500 hover:bg-teal-50/40 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0F2942]">{acc.label}</span>
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-800">
                      patient
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 font-mono">
                    {acc.email} / {acc.password}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
