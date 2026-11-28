"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  ClipboardList,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import {
  IntakeStatusBadge,
  ReviewStatusBadge,
} from "@/components/StatusBadge";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiError } from "@/lib/api";

type AdminTab =
  | "overview"
  | "doctors"
  | "patients"
  | "appointments"
  | "departments"
  | "questionnaires"
  | "triage"
  | "audit";

export default function AdminDashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [tab, setTab] = useState<AdminTab>("overview");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<any>(null);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [questionnaires, setQuestionnaires] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Form states
  const [docForm, setDocForm] = useState({
    fullName: "",
    email: "",
    password: "DoctorDemo@2026",
    departmentId: "",
    specialty: "",
    licenseNumber: "",
    phone: "",
  });
  const [editingDocId, setEditingDocId] = useState<string | null>(null);

  const [deptForm, setDeptForm] = useState({ name: "", code: "", description: "" });
  const [apptForm, setApptForm] = useState({
    patientId: "",
    doctorId: "",
    departmentId: "",
    appointmentDate: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
  });
  const [ruleForm, setRuleForm] = useState({
    name: "",
    description: "",
    matchField: "symptoms.text" as "symptoms.text" | "symptoms.severity" | "medications.side_effects",
    matchOperator: "contains_any" as "contains_any" | "gte",
    keywordsText: "",
    threshold: 8,
    severityStatus: "needs_clinician_review" as
      | "routine_review"
      | "needs_clinician_review"
      | "urgent_attention_indicated",
    flagReasonTemplate: 'Configured clinical keyword matched: "{{matched}}".',
    approvedBy: "",
  });

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user && user.role !== "admin") {
      router.replace(user.role === "doctor" ? "/doctor" : "/patient");
    }
  }, [loading, user, router]);

  const loadAll = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    setError(null);
    try {
      const [ov, docRes, patRes, apptRes, depRes, qRes, ruleRes, usrRes, logRes] =
        await Promise.all([
          apiFetch<any>("/admin/overview"),
          apiFetch<{ doctors: any[] }>("/admin/doctors"),
          apiFetch<{ patients: any[] }>("/admin/patients"),
          apiFetch<{ appointments: any[] }>("/admin/appointments"),
          apiFetch<{ departments: any[] }>("/admin/departments"),
          apiFetch<{ questionnaires: any[] }>("/admin/questionnaires"),
          apiFetch<{ rules: any[] }>("/admin/triage-rules"),
          apiFetch<{ users: any[] }>("/admin/users"),
          apiFetch<{ logs: any[] }>("/admin/audit-logs?limit=60"),
        ]);

      setOverview(ov);
      setDoctors(docRes.doctors);
      setPatients(patRes.patients);
      setAppointments(apptRes.appointments);
      setDepartments(depRes.departments);
      setQuestionnaires(qRes.questionnaires);
      setRules(ruleRes.rules);
      setUsersList(usrRes.users);
      setAuditLogs(logRes.logs);

      setDocForm((prev) => ({
        ...prev,
        departmentId: prev.departmentId || depRes.departments[0]?.id || "",
      }));
      setApptForm((prev) => ({
        ...prev,
        patientId: prev.patientId || patRes.patients[0]?.id || "",
        doctorId: prev.doctorId || docRes.doctors[0]?.id || "",
        departmentId: prev.departmentId || depRes.departments[0]?.id || "",
      }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load admin data.");
    }
  }, [user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runAction = async (fn: () => Promise<void>, successMsg: string) => {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successMsg);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Operation failed.");
    }
  };

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingDocId) {
      await runAction(async () => {
        await apiFetch(`/admin/doctors/${editingDocId}`, {
          method: "PATCH",
          body: {
            fullName: docForm.fullName,
            departmentId: docForm.departmentId,
            specialty: docForm.specialty,
            licenseNumber: docForm.licenseNumber,
            phone: docForm.phone,
          },
        });
        setEditingDocId(null);
        setDocForm({
          fullName: "",
          email: "",
          password: "DoctorDemo@2026",
          departmentId: departments[0]?.id || "",
          specialty: "",
          licenseNumber: "",
          phone: "",
        });
      }, "Doctor profile updated.");
    } else {
      await runAction(async () => {
        await apiFetch("/admin/doctors", {
          method: "POST",
          body: docForm,
        });
        setDocForm({
          fullName: "",
          email: "",
          password: "DoctorDemo@2026",
          departmentId: departments[0]?.id || "",
          specialty: "",
          licenseNumber: "",
          phone: "",
        });
      }, "Doctor added successfully.");
    }
  };

  const handleToggleDoctorActive = async (doc: any) => {
    await runAction(async () => {
      await apiFetch(`/admin/doctors/${doc.id}`, {
        method: "PATCH",
        body: { isActive: !doc.isActive },
      });
    }, `Doctor ${doc.isActive ? "deactivated" : "activated"}.`);
  };

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(async () => {
      await apiFetch("/admin/departments", { method: "POST", body: deptForm });
      setDeptForm({ name: "", code: "", description: "" });
    }, "Department created.");
  };

  const handleCreateAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(async () => {
      await apiFetch("/admin/appointments", {
        method: "POST",
        body: {
          ...apptForm,
          appointmentDate: new Date(apptForm.appointmentDate).toISOString(),
        },
      });
    }, "Appointment scheduled.");
  };

  const handleUpdateApptStatus = async (apptId: string, status: string) => {
    await runAction(async () => {
      await apiFetch(`/admin/appointments/${apptId}`, {
        method: "PATCH",
        body: { status },
      });
    }, "Appointment status updated.");
  };

  const handleToggleQuestionnaireStep = async (q: any, stepIdx: number) => {
    const nextSteps = q.stepsConfig.map((s: any, idx: number) =>
      idx === stepIdx ? { ...s, enabled: !s.enabled } : s
    );
    await runAction(async () => {
      await apiFetch(`/admin/questionnaires/${q.id}`, {
        method: "PUT",
        body: { title: q.title, stepsConfig: nextSteps },
      });
    }, "Questionnaire configuration updated.");
  };

  const handleCreateTriageRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const matchValue =
      ruleForm.matchOperator === "gte"
        ? Number(ruleForm.threshold)
        : ruleForm.keywordsText
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean);

    await runAction(async () => {
      await apiFetch("/admin/triage-rules", {
        method: "POST",
        body: {
          name: ruleForm.name,
          description: ruleForm.description,
          matchField: ruleForm.matchField,
          matchOperator: ruleForm.matchOperator,
          matchValue,
          severityStatus: ruleForm.severityStatus,
          flagReasonTemplate: ruleForm.flagReasonTemplate,
          approvedBy: ruleForm.approvedBy,
        },
      });
      setRuleForm({
        name: "",
        description: "",
        matchField: "symptoms.text",
        matchOperator: "contains_any",
        keywordsText: "",
        threshold: 8,
        severityStatus: "needs_clinician_review",
        flagReasonTemplate: 'Configured clinical keyword matched: "{{matched}}".',
        approvedBy: "",
      });
    }, "Clinician-approved triage rule added.");
  };

  const handleToggleRule = async (rule: any) => {
    await runAction(async () => {
      await apiFetch(`/admin/triage-rules/${rule.id}`, {
        method: "PATCH",
        body: { isActive: !rule.isActive },
      });
    }, `Triage rule ${rule.isActive ? "disabled" : "enabled"}.`);
  };

  const handleRoleChange = async (userId: string, role: string, isActive: boolean) => {
    await runAction(async () => {
      await apiFetch(`/admin/users/${userId}/role`, {
        method: "PATCH",
        body: { role, isActive },
      });
    }, "User role/status updated.");
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<any> }> = [
    { id: "overview", label: "Overview", icon: Activity },
    { id: "doctors", label: "Doctors", icon: Stethoscope },
    { id: "patients", label: "Patients", icon: Users },
    { id: "appointments", label: "Appointments", icon: Calendar },
    { id: "departments", label: "Departments", icon: Building2 },
    { id: "questionnaires", label: "Questionnaires", icon: ClipboardList },
    { id: "triage", label: "Triage Rules", icon: ShieldAlert },
    { id: "audit", label: "Users & Audit Logs", icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
              System Administration
            </span>
            <h1 className="text-2xl font-bold text-[#0F2942]">MedIntake Admin Console</h1>
          </div>
          <span className="text-xs px-3 py-1 rounded-full bg-[#0F2942]/10 text-[#0F2942] font-semibold self-start sm:self-auto">
            Scope: {user?.adminScope || "admin"}
          </span>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id
                  ? "bg-[#0F2942] text-white shadow-sm"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-sm text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-sm text-teal-900 font-medium">
            {notice}
          </div>
        )}

        {/* OVERVIEW TAB */}
        {tab === "overview" && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                { label: "Total Patients", value: overview.stats.totalPatients },
                { label: "Active Doctors", value: overview.stats.totalDoctors },
                { label: "Total Appointments", value: overview.stats.totalAppointments },
                { label: "Pending Submissions", value: overview.stats.pendingSubmissions },
                { label: "Approved Briefs", value: overview.stats.approvedBriefs },
              ].map((s) => (
                <div key={s.label} className="card-surface p-4 space-y-1">
                  <p className="text-xs text-slate-500 font-medium">{s.label}</p>
                  <p className="text-2xl font-bold text-[#0F2942]">{s.value}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 card-surface p-5">
                <h2 className="text-sm font-bold text-[#0F2942] mb-4">
                  Appointments by Department
                </h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.departmentCounts}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="appointments" fill="#0D9488" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-6 card-surface p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#0F2942]">Recent System Activity</h2>
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
                  {overview.recentActivity.map((act: any) => (
                    <div key={act.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#0F2942]">{act.action}</span>
                        <span className="text-slate-500">
                          {" "}
                          • {act.actorName} ({act.actorRole})
                        </span>
                      </div>
                      <span className="text-slate-400 shrink-0">
                        {new Date(act.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DOCTORS TAB */}
        {tab === "doctors" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleSaveDoctor} className="lg:col-span-4 card-surface p-5 space-y-3">
              <h2 className="text-base font-bold text-[#0F2942]">
                {editingDocId ? "Edit Doctor Profile" : "Add New Doctor"}
              </h2>
              <input
                required
                placeholder="Full Name (e.g., Dr. Meera Rao)"
                value={docForm.fullName}
                onChange={(e) => setDocForm({ ...docForm, fullName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              {!editingDocId && (
                <>
                  <input
                    required
                    type="email"
                    placeholder="Email Address"
                    value={docForm.email}
                    onChange={(e) => setDocForm({ ...docForm, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    required
                    type="password"
                    placeholder="Initial Password"
                    value={docForm.password}
                    onChange={(e) => setDocForm({ ...docForm, password: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </>
              )}
              <select
                required
                value={docForm.departmentId}
                onChange={(e) => setDocForm({ ...docForm, departmentId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Specialty (e.g., Endocrinology)"
                value={docForm.specialty}
                onChange={(e) => setDocForm({ ...docForm, specialty: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                required
                placeholder="Medical License Number"
                value={docForm.licenseNumber}
                onChange={(e) => setDocForm({ ...docForm, licenseNumber: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                placeholder="Phone"
                value={docForm.phone}
                onChange={(e) => setDocForm({ ...docForm, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
                >
                  {editingDocId ? "Save Changes" : "Add Doctor"}
                </button>
                {editingDocId && (
                  <button
                    type="button"
                    onClick={() => setEditingDocId(null)}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <div className="lg:col-span-8 card-surface p-5 overflow-x-auto">
              <h2 className="text-base font-bold text-[#0F2942] mb-3">Registered Doctors</h2>
              <p className="text-xs text-slate-500 mb-3">
                New doctor signup requests stay inactive until an administrator activates them.
              </p>
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 px-2">Doctor</th>
                    <th className="py-2 px-2">Department</th>
                    <th className="py-2 px-2">License</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {doctors.map((doc) => (
                    <tr key={doc.id}>
                      <td className="py-3 px-2">
                        <p className="font-semibold text-[#0F2942]">{doc.fullName}</p>
                        <p className="text-xs text-slate-500">{doc.email}</p>
                      </td>
                      <td className="py-3 px-2 text-xs">
                        {doc.departmentName}
                        <span className="block text-slate-500">{doc.specialty}</span>
                      </td>
                      <td className="py-3 px-2 font-mono text-xs">{doc.licenseNumber}</td>
                      <td className="py-3 px-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            doc.isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {doc.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDocId(doc.id);
                            setDocForm({
                              fullName: doc.fullName,
                              email: doc.email,
                              password: "",
                              departmentId: doc.departmentId,
                              specialty: doc.specialty,
                              licenseNumber: doc.licenseNumber,
                              phone: doc.phone,
                            });
                          }}
                          className="text-xs font-semibold text-[#0F2942] hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleDoctorActive(doc)}
                          className="text-xs font-semibold text-rose-700 hover:underline"
                        >
                          {doc.isActive ? "Deactivate" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* PATIENTS TAB */}
        {tab === "patients" && (
          <div className="card-surface p-5 overflow-x-auto">
            <h2 className="text-base font-bold text-[#0F2942] mb-3">Registered Patients</h2>
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 px-2">Patient ID</th>
                  <th className="py-2 px-2">Name</th>
                  <th className="py-2 px-2">DOB / Gender</th>
                  <th className="py-2 px-2">Contact</th>
                  <th className="py-2 px-2">Appointments</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patients.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-2 font-mono text-xs font-semibold">{p.patientCode}</td>
                    <td className="py-3 px-2 font-semibold text-[#0F2942]">{p.fullName}</td>
                    <td className="py-3 px-2 text-xs text-slate-600">
                      {p.dateOfBirth} • {p.gender}
                    </td>
                    <td className="py-3 px-2 text-xs text-slate-600">
                      {p.phone} • {p.email}
                    </td>
                    <td className="py-3 px-2 text-xs font-semibold">{p.appointmentCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* APPOINTMENTS TAB */}
        {tab === "appointments" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleCreateAppointment} className="lg:col-span-4 card-surface p-5 space-y-3">
              <h2 className="text-base font-bold text-[#0F2942]">Schedule Appointment</h2>
              <select
                required
                value={apptForm.patientId}
                onChange={(e) => setApptForm({ ...apptForm, patientId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.patientCode})
                  </option>
                ))}
              </select>
              <select
                required
                value={apptForm.departmentId}
                onChange={(e) => setApptForm({ ...apptForm, departmentId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={apptForm.doctorId}
                onChange={(e) => setApptForm({ ...apptForm, doctorId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {doctors
                  .filter((d) => d.isActive)
                  .map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.fullName} ({doc.departmentName})
                    </option>
                  ))}
              </select>
              <input
                type="datetime-local"
                required
                value={apptForm.appointmentDate}
                onChange={(e) => setApptForm({ ...apptForm, appointmentDate: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-[#0F2942] text-white text-sm font-semibold"
              >
                Create Appointment
              </button>
            </form>

            <div className="lg:col-span-8 card-surface p-5 overflow-x-auto">
              <h2 className="text-base font-bold text-[#0F2942] mb-3">All Appointments</h2>
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 px-2">Patient</th>
                    <th className="py-2 px-2">Doctor & Dept</th>
                    <th className="py-2 px-2">Date</th>
                    <th className="py-2 px-2">Intake</th>
                    <th className="py-2 px-2">Review</th>
                    <th className="py-2 px-2">Visit Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointments.map((a) => (
                    <tr key={a.id}>
                      <td className="py-3 px-2">
                        <p className="font-semibold text-[#0F2942]">{a.patientName}</p>
                        <p className="font-mono text-xs text-slate-500">{a.patientCode}</p>
                      </td>
                      <td className="py-3 px-2 text-xs">
                        {a.doctorName}
                        <span className="block text-slate-500">{a.departmentName}</span>
                      </td>
                      <td className="py-3 px-2 text-xs">
                        {new Date(a.appointmentDate).toLocaleString()}
                      </td>
                      <td className="py-3 px-2">
                        <IntakeStatusBadge status={a.intakeStatus} />
                      </td>
                      <td className="py-3 px-2">
                        <ReviewStatusBadge status={a.reviewStatus} />
                      </td>
                      <td className="py-3 px-2">
                        <select
                          value={a.status}
                          onChange={(e) => handleUpdateApptStatus(a.id, e.target.value)}
                          className="px-2 py-1 rounded border border-slate-300 text-xs bg-white"
                        >
                          <option value="scheduled">scheduled</option>
                          <option value="checked_in">checked_in</option>
                          <option value="completed">completed</option>
                          <option value="cancelled">cancelled</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DEPARTMENTS TAB */}
        {tab === "departments" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleCreateDepartment} className="lg:col-span-4 card-surface p-5 space-y-3">
              <h2 className="text-base font-bold text-[#0F2942]">Add Department</h2>
              <input
                required
                placeholder="Department Name (e.g., Dermatology)"
                value={deptForm.name}
                onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                required
                placeholder="Code (e.g., DERM)"
                value={deptForm.code}
                onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <textarea
                rows={2}
                placeholder="Description"
                value={deptForm.description}
                onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold"
              >
                Create Department
              </button>
            </form>

            <div className="lg:col-span-8 card-surface p-5 space-y-3">
              <h2 className="text-base font-bold text-[#0F2942]">Clinic Departments</h2>
              <div className="divide-y divide-slate-100">
                {departments.map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-[#0F2942]">
                        {d.name}{" "}
                        <span className="font-mono text-xs text-slate-500">({d.code})</span>
                      </p>
                      <p className="text-xs text-slate-600">{d.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        runAction(async () => {
                          await apiFetch(`/admin/departments/${d.id}`, {
                            method: "PATCH",
                            body: { isActive: !d.isActive },
                          });
                        }, "Department status updated.")
                      }
                      className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        d.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {d.isActive ? "Active" : "Inactive"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* QUESTIONNAIRES TAB */}
        {tab === "questionnaires" && (
          <div className="space-y-4">
            {questionnaires.map((q) => (
              <div key={q.id} className="card-surface p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-[#0F2942]">{q.title}</h2>
                    <p className="text-xs text-slate-500">
                      Schema Version {q.version} • Updated {new Date(q.updatedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {q.stepsConfig.map((stepCfg: any, idx: number) => (
                    <div
                      key={stepCfg.key}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#0F2942]">
                          Step {stepCfg.stepNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleQuestionnaireStep(q, idx)}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            stepCfg.enabled
                              ? "bg-teal-100 text-teal-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {stepCfg.enabled ? "Enabled" : "Disabled"}
                        </button>
                      </div>
                      <p className="font-semibold text-sm text-slate-800">{stepCfg.title}</p>
                      <p className="text-xs text-slate-600">{stepCfg.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TRIAGE RULES TAB */}
        {tab === "triage" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleCreateTriageRule} className="lg:col-span-5 card-surface p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-teal-600" />
                <h2 className="text-base font-bold text-[#0F2942]">
                  Add Clinician-Approved Flagging Rule
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Only rules approved by qualified clinical leads may be activated.
              </p>
              <input
                required
                placeholder="Rule Name"
                value={ruleForm.name}
                onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <textarea
                required
                rows={2}
                placeholder="Clinical rationale / description"
                value={ruleForm.description}
                onChange={(e) => setRuleForm({ ...ruleForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={ruleForm.matchField}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      matchField: e.target.value as any,
                      matchOperator: e.target.value === "symptoms.severity" ? "gte" : "contains_any",
                    })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="symptoms.text">Symptom / Complaint Text</option>
                  <option value="symptoms.severity">Symptom Severity (≥)</option>
                  <option value="medications.side_effects">Medication Side Effects</option>
                </select>
                <select
                  value={ruleForm.severityStatus}
                  onChange={(e) => setRuleForm({ ...ruleForm, severityStatus: e.target.value as any })}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="needs_clinician_review">Needs clinician review</option>
                  <option value="urgent_attention_indicated">Urgent attention indicated</option>
                  <option value="routine_review">Routine review</option>
                </select>
              </div>
              {ruleForm.matchOperator === "gte" ? (
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={ruleForm.threshold}
                  onChange={(e) => setRuleForm({ ...ruleForm, threshold: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              ) : (
                <input
                  required
                  placeholder="Comma-separated keywords (e.g., blurred vision, numbness)"
                  value={ruleForm.keywordsText}
                  onChange={(e) => setRuleForm({ ...ruleForm, keywordsText: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              )}
              <input
                required
                placeholder="Flag reason template (use {{matched}} or {{value}})"
                value={ruleForm.flagReasonTemplate}
                onChange={(e) => setRuleForm({ ...ruleForm, flagReasonTemplate: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                required
                placeholder="Approved By (Clinician Name & Role)"
                value={ruleForm.approvedBy}
                onChange={(e) => setRuleForm({ ...ruleForm, approvedBy: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-[#0F2942] text-white text-sm font-semibold"
              >
                Save Approved Rule
              </button>
            </form>

            <div className="lg:col-span-7 card-surface p-5 space-y-3">
              <h2 className="text-base font-bold text-[#0F2942]">Active & Configured Flagging Rules</h2>
              <div className="space-y-3">
                {rules.map((r) => (
                  <div key={r.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-sm text-[#0F2942]">{r.name}</h3>
                      <div className="flex items-center gap-2">
                        <ReviewStatusBadge status={r.severityStatus} />
                        <button
                          type="button"
                          onClick={() => handleToggleRule(r)}
                          className={`px-2.5 py-0.5 rounded text-xs font-semibold ${
                            r.isActive ? "bg-teal-100 text-teal-800" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {r.isActive ? "Active" : "Disabled"}
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600">{r.description}</p>
                    <p className="text-xs font-mono text-slate-700">
                      {r.matchField} {r.matchOperator} {JSON.stringify(r.matchValue)}
                    </p>
                    <p className="text-[11px] text-slate-500">Approved by: {r.approvedBy}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* USERS & AUDIT LOGS TAB */}
        {tab === "audit" && (
          <div className="space-y-6">
            <div className="card-surface p-5 overflow-x-auto">
              <h2 className="text-base font-bold text-[#0F2942] mb-3">User Role Management</h2>
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 px-2">User</th>
                    <th className="py-2 px-2">Role</th>
                    <th className="py-2 px-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 px-2">
                        <p className="font-semibold text-[#0F2942]">{u.fullName}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-2.5 px-2">
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value, u.isActive)}
                          className="px-2 py-1 rounded border border-slate-300 text-xs bg-white"
                        >
                          <option value="patient">patient</option>
                          <option value="doctor">doctor</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-2">
                        <button
                          type="button"
                          onClick={() => handleRoleChange(u.id, u.role, !u.isActive)}
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            u.isActive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {u.isActive ? "Active" : "Suspended"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card-surface p-5 overflow-x-auto">
              <h2 className="text-base font-bold text-[#0F2942] mb-3">Audit Logs</h2>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
                    <th className="py-2 px-2">Timestamp</th>
                    <th className="py-2 px-2">Actor</th>
                    <th className="py-2 px-2">Action</th>
                    <th className="py-2 px-2">Entity</th>
                    <th className="py-2 px-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-2 text-slate-500 whitespace-nowrap">
                        {new Date(l.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="font-semibold text-slate-800">{l.actorName}</span>{" "}
                        <span className="text-slate-500">({l.actorRole})</span>
                      </td>
                      <td className="py-2.5 px-2 font-mono font-semibold text-[#0F2942]">
                        {l.action}
                      </td>
                      <td className="py-2.5 px-2 text-slate-600">
                        {l.entityType} {l.entityId ? `(${String(l.entityId).slice(0, 8)}...)` : ""}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500 max-w-xs truncate">
                        {JSON.stringify(l.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
