"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileCheck,
  Search,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import {
  BriefStatusBadge,
  IntakeStatusBadge,
  ReviewStatusBadge,
} from "@/components/StatusBadge";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiError } from "@/lib/api";
import { Department } from "@/lib/types";

interface DashboardResponse {
  stats: {
    totalAssignedPatients: number;
    todaysAppointments: number;
    pendingIntakeForms: number;
    briefsAwaitingApproval: number;
    casesNeedingClinicianReview: number;
  };
  analytics: {
    reviewBreakdown: Array<{ name: string; value: number }>;
    intakeBreakdown: Array<{ name: string; value: number }>;
  };
  pagination: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
  };
  items: Array<{
    appointmentId: string;
    patientId: string;
    patientCode: string;
    patientName: string;
    appointmentDate: string;
    departmentId: string;
    departmentName: string;
    doctorName: string;
    intakeStatus: string;
    briefStatus: string;
    reviewStatus: string;
    reviewedByDoctor: boolean;
    activeFlagCount: number;
  }>;
}

const PIE_COLORS = ["#0D9488", "#D97706", "#E11D48"];

export default function DoctorDashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [intakeStatus, setIntakeStatus] = useState("");
  const [briefStatus, setBriefStatus] = useState("");
  const [reviewStatus, setReviewStatus] = useState("");
  const [sortBy, setSortBy] = useState("appointment_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && user.role !== "doctor" && user.role !== "admin") {
      router.replace("/patient");
    }
  }, [loading, user, router]);

  useEffect(() => {
    apiFetch<{ departments: Department[] }>("/public/departments")
      .then((res) => setDepartments(res.departments))
      .catch(() => {});
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!user || (user.role !== "doctor" && user.role !== "admin")) return;
    setFetching(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        search,
        departmentId,
        intakeStatus,
        briefStatus,
        reviewStatus,
        sortBy,
        sortDir,
        page: String(page),
        pageSize: "8",
      });
      const res = await apiFetch<DashboardResponse>(`/doctor/dashboard?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load dashboard.");
    } finally {
      setFetching(false);
    }
  }, [user, search, departmentId, intakeStatus, briefStatus, reviewStatus, sortBy, sortDir, page]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
              Clinician Workspace
            </span>
            <h1 className="text-2xl font-bold text-[#0F2942]">
              Welcome, {user?.fullName || "Doctor"}
            </h1>
          </div>
          <p className="text-xs text-slate-500">
            Showing only appointments authorized for your clinical access scope.
          </p>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
            {error}
          </div>
        )}

        {/* Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            {
              label: "Total Assigned Patients",
              value: data?.stats.totalAssignedPatients ?? "—",
              icon: Users,
              accent: "text-[#0F2942] bg-[#0F2942]/10",
            },
            {
              label: "Today's Appointments",
              value: data?.stats.todaysAppointments ?? "—",
              icon: Calendar,
              accent: "text-teal-700 bg-teal-50",
            },
            {
              label: "Pending Intake Forms",
              value: data?.stats.pendingIntakeForms ?? "—",
              icon: Clock,
              accent: "text-sky-700 bg-sky-50",
            },
            {
              label: "Briefs Awaiting Approval",
              value: data?.stats.briefsAwaitingApproval ?? "—",
              icon: FileCheck,
              accent: "text-indigo-700 bg-indigo-50",
            },
            {
              label: "Needs Clinician Review",
              value: data?.stats.casesNeedingClinicianReview ?? "—",
              icon: AlertTriangle,
              accent: "text-amber-700 bg-amber-50",
            },
          ].map((stat) => (
            <div key={stat.label} className="card-surface p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{stat.label}</span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${stat.accent}`}>
                  <stat.icon className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-bold text-[#0F2942]">{stat.value}</p>
            </div>
          ))}
        </div>

        {/* Analytics Charts */}
        {data && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card-surface p-5">
              <h2 className="text-sm font-bold text-[#0F2942] mb-3">
                Clinical Review Status Distribution
              </h2>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.analytics.reviewBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={78}
                      paddingAngle={3}
                    >
                      {data.analytics.reviewBreakdown.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap justify-center gap-4 text-xs text-slate-600">
                {data.analytics.reviewBreakdown.map((item, idx) => (
                  <span key={item.name} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                    />
                    {item.name}: <strong>{item.value}</strong>
                  </span>
                ))}
              </div>
            </div>

            <div className="card-surface p-5">
              <h2 className="text-sm font-bold text-[#0F2942] mb-3">
                Intake Submission Progress
              </h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.analytics.intakeBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="value" fill="#0F2942" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* Filters & Table */}
        <div className="card-surface p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by patient name, ID, or department..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>

            <select
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={intakeStatus}
              onChange={(e) => {
                setIntakeStatus(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Intake Statuses</option>
              <option value="submitted">Submitted</option>
              <option value="draft">Draft</option>
              <option value="pending">Pending</option>
            </select>

            <select
              value={reviewStatus}
              onChange={(e) => {
                setReviewStatus(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Review Statuses</option>
              <option value="urgent_attention_indicated">Urgent attention indicated</option>
              <option value="needs_clinician_review">Needs clinician review</option>
              <option value="routine_review">Routine review</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 bg-slate-50">
                  <th className="py-3 px-3 font-semibold">Patient ID</th>
                  <th className="py-3 px-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort("patient_name")}
                      className="inline-flex items-center gap-1 hover:text-[#0F2942]"
                    >
                      Patient Name <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort("appointment_date")}
                      className="inline-flex items-center gap-1 hover:text-[#0F2942]"
                    >
                      Appointment Date <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-3 font-semibold">Department</th>
                  <th className="py-3 px-3 font-semibold">Intake Status</th>
                  <th className="py-3 px-3 font-semibold">Brief Status</th>
                  <th className="py-3 px-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => toggleSort("review_status")}
                      className="inline-flex items-center gap-1 hover:text-[#0F2942]"
                    >
                      Review Status <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fetching ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      Loading patient queue...
                    </td>
                  </tr>
                ) : !data || data.items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      No matching patient appointments found.
                    </td>
                  </tr>
                ) : (
                  data.items.map((row) => (
                    <tr key={row.appointmentId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-3 font-mono text-xs font-semibold text-slate-700">
                        {row.patientCode}
                      </td>
                      <td className="py-3.5 px-3 font-semibold text-[#0F2942]">
                        {row.patientName}
                        {row.reviewedByDoctor && (
                          <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Reviewed
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 text-xs">
                        {new Date(row.appointmentDate).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3 text-slate-700 text-xs">{row.departmentName}</td>
                      <td className="py-3.5 px-3">
                        <IntakeStatusBadge status={row.intakeStatus} />
                      </td>
                      <td className="py-3.5 px-3">
                        <BriefStatusBadge status={row.briefStatus} />
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <ReviewStatusBadge status={row.reviewStatus} />
                          {row.activeFlagCount > 0 && (
                            <span className="text-[11px] font-bold text-rose-700">
                              ({row.activeFlagCount})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <Link
                          href={`/doctor/patients/${row.appointmentId}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F2942] hover:bg-[#163a5c] text-white text-xs font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {data && data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-600">
              <span>
                Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.totalCount} total)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
