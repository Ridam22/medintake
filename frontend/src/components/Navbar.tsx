"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Stethoscope,
  User,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";

export function Navbar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    router.push("/");
  };

  const navLinkClass = (href: string) =>
    `px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      pathname === href
        ? "bg-[#0F2942]/10 text-[#0F2942]"
        : "text-slate-600 hover:text-[#0F2942] hover:bg-slate-100"
    }`;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#0F2942] flex items-center justify-center shadow-sm">
              <Activity className="w-5 h-5 text-teal-400" />
            </div>
            <div className="flex flex-col">
              <span className="text-lg font-bold tracking-tight text-[#0F2942] leading-none">
                MedIntake
              </span>
              <span className="text-[11px] font-medium text-teal-700 tracking-wide">
                Clinical Brief & Triage
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            <Link href="/" className={navLinkClass("/")}>
              Home
            </Link>
            <Link href="/intake" className={navLinkClass("/intake")}>
              Patient Intake
            </Link>
            {user?.role === "patient" && (
              <Link href="/patient" className={navLinkClass("/patient")}>
                My Submissions
              </Link>
            )}
            {(user?.role === "doctor" || user?.role === "admin") && (
              <Link href="/doctor" className={navLinkClass("/doctor")}>
                Doctor Dashboard
              </Link>
            )}
            {user?.role === "admin" && (
              <Link href="/admin" className={navLinkClass("/admin")}>
                Admin Console
              </Link>
            )}
          </nav>

          <div className="hidden md:flex items-center gap-3">
            {user ? (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-xs">
                  {user.role === "doctor" ? (
                    <Stethoscope className="w-3.5 h-3.5 text-teal-700" />
                  ) : user.role === "admin" ? (
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0F2942]" />
                  ) : (
                    <User className="w-3.5 h-3.5 text-teal-700" />
                  )}
                  <span className="font-semibold text-slate-800">{user.fullName}</span>
                  <span className="uppercase text-[10px] font-bold px-1.5 py-0.5 rounded bg-white text-slate-600 border border-slate-200">
                    {user.role}
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            ) : (
              <>
                <Link
                  href="/patient/login"
                  className="px-3.5 py-2 text-sm font-medium text-[#0F2942] hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Patient Login
                </Link>
                <Link
                  href="/staff/login"
                  className="px-3.5 py-2 text-sm font-medium text-[#0F2942] hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Staff Login
                </Link>
                <Link
                  href="/intake"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg shadow-sm transition-colors"
                >
                  <ClipboardList className="w-4 h-4" />
                  Start Intake
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
          <Link href="/" className="block py-2 text-sm font-medium text-slate-700" onClick={() => setMobileOpen(false)}>
            Home
          </Link>
          <Link href="/intake" className="block py-2 text-sm font-medium text-teal-700" onClick={() => setMobileOpen(false)}>
            Start Patient Intake
          </Link>
          {user?.role === "patient" && (
            <Link href="/patient" className="block py-2 text-sm font-medium text-slate-700" onClick={() => setMobileOpen(false)}>
              My Submissions
            </Link>
          )}
          {(user?.role === "doctor" || user?.role === "admin") && (
            <Link href="/doctor" className="flex items-center gap-2 py-2 text-sm font-medium text-[#0F2942]" onClick={() => setMobileOpen(false)}>
              <LayoutDashboard className="w-4 h-4" /> Doctor Dashboard
            </Link>
          )}
          {user?.role === "admin" && (
            <Link href="/admin" className="flex items-center gap-2 py-2 text-sm font-medium text-[#0F2942]" onClick={() => setMobileOpen(false)}>
              <ShieldCheck className="w-4 h-4" /> Admin Console
            </Link>
          )}
          <div className="pt-2 border-t border-slate-100">
            {user ? (
              <button
                onClick={() => {
                  setMobileOpen(false);
                  handleLogout();
                }}
                className="w-full text-left py-2 text-sm font-medium text-rose-700"
              >
                Sign out ({user.fullName})
              </button>
            ) : (
              <>
                <Link href="/patient/login" className="block py-2 text-sm font-semibold text-[#0F2942]" onClick={() => setMobileOpen(false)}>
                  Patient Login
                </Link>
                <Link href="/staff/login" className="block py-2 text-sm font-semibold text-[#0F2942]" onClick={() => setMobileOpen(false)}>
                  Staff Login
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
