"use client";

import React, { useState } from "react";
import { Plus, X } from "lucide-react";

interface TagListInputProps {
  label: string;
  placeholder: string;
  items: string[];
  onChange: (items: string[]) => void;
  statusChoice?: "known" | "none" | "unknown";
  onStatusChange?: (status: "known" | "none" | "unknown") => void;
}

export function TagListInput({
  label,
  placeholder,
  items,
  onChange,
  statusChoice,
  onStatusChange,
}: TagListInputProps) {
  const [draft, setDraft] = useState("");

  const addItem = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (onStatusChange) onStatusChange("known");
    onChange([...items, trimmed]);
    setDraft("");
  };

  const removeItem = (idx: number) => {
    const next = items.filter((_, i) => i !== idx);
    onChange(next);
  };

  return (
    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <label className="text-sm font-semibold text-[#0F2942]">{label}</label>
        {onStatusChange && (
          <div className="flex items-center gap-1.5 text-xs">
            {(
              [
                { id: "known", label: "Provide details" },
                { id: "none", label: "None" },
                { id: "unknown", label: "Unknown" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onStatusChange(opt.id);
                  if (opt.id !== "known") onChange([]);
                }}
                className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${
                  statusChoice === opt.id
                    ? "bg-[#0F2942] text-white border-[#0F2942]"
                    : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {statusChoice === "none" ? (
        <p className="text-xs text-slate-500 italic">Marked explicitly as None.</p>
      ) : statusChoice === "unknown" ? (
        <p className="text-xs text-amber-700 italic">Marked explicitly as Unknown.</p>
      ) : (
        <>
          <div className="flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addItem();
                }
              }}
              placeholder={placeholder}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>
          {items.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {items.map((item, idx) => (
                <span
                  key={`${item}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-300 text-xs font-medium text-slate-800"
                >
                  {item}
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    aria-label={`Remove ${item}`}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
