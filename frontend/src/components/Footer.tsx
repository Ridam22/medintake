import React from "react";
import Link from "next/link";
import { Activity, ShieldAlert } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-auto bg-[#0B1F33] text-slate-300 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-600/20 border border-teal-500/30 flex items-center justify-center">
                <Activity className="w-4 h-4 text-teal-400" />
              </div>
              <span className="text-lg font-bold text-white">MedIntake</span>
            </div>
            <p className="text-sm text-slate-400 max-w-md leading-relaxed">
              Pre-visit patient intake, clinician-governed warning flags, and AI-assisted clinical brief preparation. Built to streamline consultation readiness.
            </p>
            <div className="inline-flex items-start gap-2 rounded-lg bg-slate-900/70 border border-slate-700/80 px-3 py-2 text-xs text-slate-300 max-w-lg">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Clinical workflow assistance tool only. MedIntake is not an autonomous diagnostic, treatment, or emergency dispatch system.
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white mb-3">
              Portals
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/intake" className="hover:text-teal-400 transition-colors">
                  Start Patient Intake
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-teal-400 transition-colors">
                  Doctor Login
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-teal-400 transition-colors">
                  Admin Console
                </Link>
              </li>
              <li>
                <Link href="/patient" className="hover:text-teal-400 transition-colors">
                  Patient Submissions
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white mb-3">
              Privacy & Governance
            </h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>Explicit Pre-Visit Consent</li>
              <li>Role-Based Access Control</li>
              <li>Clinician-Approved Flag Rules</li>
              <li>DPDP Readiness Baseline</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} MedIntake HealthTech MVP. Synthetic demo data only.</p>
          <p>Requires qualified legal & clinical governance review prior to production deployment.</p>
        </div>
      </div>
    </footer>
  );
}
