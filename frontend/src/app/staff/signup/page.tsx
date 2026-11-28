"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, ShieldCheck, Stethoscope } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiError } from "@/lib/api";
import { Department } from "@/lib/types";

export default function StaffSignupPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [departments, setDepartments] = useState<Department[]>([]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace(user.role === "doctor" ? "/doctor" : user.role === "admin" ? "/admin" : "/patient");
    }
  }, [loading, user, router]);

  useEffect(() => {
    apiFetch<{ departments: Department[] }>("/public/departments", { token: null })
      .then((res) => setDepartments(res.departments))
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Could not load departments.");
      });
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      const result = await apiFetch<{ message: string }>("/auth/register-doctor", {
        method: "POST",
        token: null,
        body: {
          fullName,
          email,
          password,
          departmentId,
          specialty,
          licenseNumber,
          phone,
        },
      });
      setSuccess(result.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Doctor signup failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-12">
        <section className="card-surface p-6 sm:p-8 border-t-4 border-t-[#0F2942]">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#0F2942]">
                Clinician & Administration Portal
              </span>
              <h1 className="text-2xl font-bold text-[#0F2942] mt-1">Doctor Staff Signup</h1>
              <p className="text-sm text-slate-600 mt-2">
                Submit your professional details to request a MedIntake doctor account.
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#0F2942]/10 flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5 text-[#0F2942]" />
            </div>
          </div>

          <div className="mb-6 p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-sm text-amber-900">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <p>
              Accounts remain inactive until an administrator reviews and approves the request.
              Administrator accounts cannot be created through public signup.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-sm text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <p>{error}</p>
            </div>
          )}

          {success ? (
            <div className="p-5 rounded-lg bg-teal-50 border border-teal-200 text-sm text-teal-900 space-y-3">
              <p className="font-semibold">{success}</p>
              <Link href="/staff/login" className="inline-block font-semibold underline">
                Go to Staff Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full name</label>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  autoComplete="name"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email address</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
                <input
                  required
                  type="password"
                  minLength={8}
                  maxLength={100}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Department</label>
                <select
                  required
                  value={departmentId}
                  onChange={(event) => setDepartmentId(event.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                >
                  <option value="">Select department</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Specialty</label>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={specialty}
                  onChange={(event) => setSpecialty(event.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Medical license number</label>
                <input
                  required
                  minLength={3}
                  maxLength={80}
                  value={licenseNumber}
                  onChange={(event) => setLicenseNumber(event.target.value)}
                  autoComplete="off"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">Phone (optional)</label>
                <input
                  type="tel"
                  maxLength={30}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  autoComplete="tel"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting || departments.length === 0}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0F2942] hover:bg-[#163a5c] disabled:opacity-60 text-white font-semibold text-sm transition-colors shadow-sm"
                >
                  {submitting ? "Submitting request..." : "Request Doctor Account"}
                </button>
              </div>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-slate-100 text-sm text-slate-600">
            Already approved?{" "}
            <Link href="/staff/login" className="font-semibold text-teal-700 hover:underline">
              Sign in to Staff Portal
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
