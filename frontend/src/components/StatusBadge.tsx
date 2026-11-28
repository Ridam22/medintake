import React from "react";

export function ReviewStatusBadge({ status }: { status: string }) {
  const styles: Record<string, { label: string; cls: string }> = {
    routine_review: {
      label: "Routine review",
      cls: "bg-slate-100 text-slate-700 border-slate-200",
    },
    needs_clinician_review: {
      label: "Needs clinician review",
      cls: "bg-amber-50 text-amber-800 border-amber-200",
    },
    urgent_attention_indicated: {
      label: "Urgent attention indicated",
      cls: "bg-rose-50 text-rose-800 border-rose-200",
    },
  };
  const cfg = styles[status] || styles.routine_review;
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function IntakeStatusBadge({ status }: { status: string }) {
  const styles: Record<string, { label: string; cls: string }> = {
    pending: { label: "Pending", cls: "bg-slate-100 text-slate-600 border-slate-200" },
    draft: { label: "Draft saved", cls: "bg-sky-50 text-sky-700 border-sky-200" },
    submitted: { label: "Submitted", cls: "bg-teal-50 text-teal-800 border-teal-200" },
  };
  const cfg = styles[status] || styles.pending;
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function BriefStatusBadge({ status }: { status: string }) {
  const styles: Record<string, { label: string; cls: string }> = {
    not_generated: { label: "Not generated", cls: "bg-slate-100 text-slate-600 border-slate-200" },
    ai_draft: { label: "AI Draft", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
    edited: { label: "Edited Draft", cls: "bg-amber-50 text-amber-800 border-amber-200" },
    approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  };
  const cfg = styles[status] || styles.not_generated;
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}
