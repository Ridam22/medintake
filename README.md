# MedIntake — Patient Pre-Visit Triage & Clinical Brief Generator (MVP)

MedIntake is a full-stack HealthTech web application built with a **separate Express.js backend (`backend/`)** and **Next.js frontend (`frontend/`)**.

> **Clinical Safety Notice:** MedIntake is a clinical workflow assistance tool only. It is **not** an autonomous diagnostic, treatment, or emergency decision-making system.

---

## Project Structure

```text
├── backend/                          # Express.js + TypeScript API
│   ├── .env.example
│   ├── supabase/
│   │   ├── migrations/001_initial_schema.sql  # 14-table PostgreSQL + Supabase RLS schema
│   │   └── seed.sql                           # Synthetic demo data for PostgreSQL/Supabase
│   └── src/
│       ├── config/env.ts             # Environment variable config
│       ├── db/                       # Unified DB adapter (PostgreSQL/Supabase & zero-config SQLite)
│       ├── middleware/auth.ts        # JWT verification & backend RBAC guards
│       ├── services/                 # Triage rules engine, AI brief abstraction, audit logger
│       ├── routes/                   # Auth, public metadata, intakes, doctor, admin endpoints
│       └── __tests__/api.test.ts     # Automated backend integration tests
└── frontend/                         # Next.js 15 + TypeScript + Tailwind CSS
    ├── .env.example
    └── src/
        ├── app/
        │   ├── page.tsx              # Module A: Landing Page
        │   ├── login/page.tsx        # Portal chooser for patients and staff
        │   ├── patient/login/page.tsx # Patient sign-in and registration
        │   ├── staff/login/page.tsx   # Staff sign-in for doctors and administrators
        │   ├── intake/page.tsx       # Module B: 8-step Patient Intake Wizard
        │   ├── patient/page.tsx      # Patient dashboard and submission history
        │   ├── doctor/page.tsx       # Doctor dashboard (Recharts + Search/Filter/Sort)
        │   ├── doctor/patients/[id]/page.tsx # Module F: Patient Detail, AI Brief Editor, PDF Export
        │   └── admin/page.tsx        # Module G: Admin Console
        └── lib/                      # Typed API client, AuthContext, jsPDF export
```

---

## Setup & Local Run Instructions

### 1. Configure Environment Variables

**Backend (`backend/.env`):**
```bash
cp backend/.env.example backend/.env
```
- By default (`DB_MODE=sqlite`), the backend runs immediately using Node's built-in `node:sqlite` at `backend/data/medintake.db` and seeds synthetic demo users/records automatically.
- To connect **Supabase / PostgreSQL**, apply `backend/supabase/migrations/001_initial_schema.sql` to your Supabase project, set `DB_MODE=postgres` and `DATABASE_URL` (plus `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
- To enable Gemini for live brief generation, set `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `AI_MODEL=gemini-3.6-flash`, and `AI_MODE=live` in `backend/.env`. The OpenAI-compatible provider can instead be selected with `AI_PROVIDER=openai-compatible`, `AI_API_KEY`, and `AI_BASE_URL`. In `AI_MODE=demo_fallback`, the selected live provider is tried first; if it is unavailable or fails, a non-LLM structured summary from submitted responses is returned and clearly labeled as a fallback.

**Frontend (`frontend/.env.local`):**
```bash
cp frontend/.env.example frontend/.env.local
```

### 2. Install & Run Backend

```bash
cd backend
npm install
npm run dev
# Runs on http://localhost:4000
```

### 3. Install & Run Frontend

```bash
cd frontend
npm install
npm run dev
# Runs on http://localhost:3000
```

---

## Synthetic Demo Accounts

Patients use `/patient/login` and their dashboard at `/patient`. Doctors and administrators use `/staff/login`; doctors land at `/doctor`, and administrators land at `/admin`. Each portal checks the authenticated role and redirects users to the correct dashboard.

Doctors can request an account at `/staff/signup`. New accounts are inactive until an administrator activates them from the Admin Console's Doctors tab; public signup cannot create administrator accounts. After an intake is submitted, MedIntake automatically generates a clinician-review draft and makes its PDF downloadable to the patient and assigned clinical staff. Live generation requires the configured AI provider; demo mode uses the clearly labeled structured fallback.

All demo data is strictly synthetic. Never enter or expose real patient data in demo environments.

| Role | Email | Password |
| :--- | :--- | :--- |
| **Doctor (General Medicine)** | `dr.sharma@medintake.demo` | `DoctorDemo@2026` |
| **Doctor (Cardiology)** | `dr.iyer@medintake.demo` | `DoctorDemo@2026` |
| **Administrator** | `admin@medintake.demo` | `AdminDemo@2026` |
| **Patient Portal** | `patient@medintake.demo` | `PatientDemo@2026` |

---

## Running Tests & Production Builds

```bash
# Backend typecheck, integration tests, and build
cd backend
npm run typecheck
npm test
npm run build

# Frontend typecheck and production build
cd ../frontend
npm run typecheck
npm run build
```
