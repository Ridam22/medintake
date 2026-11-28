# MedIntake — Patient Pre-Visit Triage & Clinical Brief Generator (MVP)

MedIntake is a full-stack HealthTech web application built with a **separate Express.js backend (`backend/`)** and **Next.js frontend (`frontend/`)**.

> **Clinical Safety Notice:** MedIntake is a clinical workflow assistance tool only. It is **not** an autonomous diagnostic, treatment, or emergency decision-making system.

---

## Project Structure

```text
├── backend/                          # Express.js + TypeScript API
│   ├── .env.example
│   ├── migrations/001_render_schema.sql   # Plain PostgreSQL schema for custom JWT/RBAC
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
- To use PostgreSQL, apply `backend/migrations/001_render_schema.sql` and set `DB_MODE=postgres` and `DATABASE_URL`. The backend uses its own JWT/RBAC authorization; do not apply the legacy Supabase migration with `auth.uid()` policies to a plain PostgreSQL database. The `SUPABASE_*` variables are not used by the current backend.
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

## Production PostgreSQL Setup

Use a fresh PostgreSQL 13+ database for this schema. Apply it with a schema-owner/migration role; use a separate least-privilege runtime role for the backend. Existing databases, including databases created from the legacy Supabase migration, need a separately reviewed migration rather than this initial-schema file.

1. Create a fresh PostgreSQL 13+ database. Use a schema-owner/migration connection for setup; do not use that elevated connection as the running service's `DATABASE_URL`.
2. From the repository root, apply the schema once using the migration connection:

   ```bash
   psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/001_render_schema.sql
   ```

3. Grant the runtime role `CONNECT` on the database, `USAGE` on the `public` schema, and CRUD access on the application tables. Run the following as the database owner, substituting your database and role names:

   ```sql
   GRANT CONNECT ON DATABASE medintake TO medintake_runtime;
   GRANT USAGE ON SCHEMA public TO medintake_runtime;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO medintake_runtime;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public
     GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO medintake_runtime;
   ```

   Set the service's `DATABASE_URL` to this runtime role.
4. Set the backend environment to `NODE_ENV=production`, `DB_MODE=postgres`, `DATABASE_URL`, `REDIS_URL` (provider-issued TLS URL for a Redis instance shared by every backend replica), `JWT_SECRET` (random, at least 32 characters), and `FRONTEND_URL` (the exact HTTPS frontend origin). Render supplies `PORT`. Configure an AI provider key only if live AI brief generation is required.
5. From `backend/`, run the one-time administrator bootstrap in a trusted interactive terminal with the runtime `DATABASE_URL` set:

   ```bash
   npm ci
   npm run bootstrap:admin
   ```

   The command prompts for the administrator details, hides the password, requires a 16-character minimum, and refuses to proceed if an administrator already exists. It creates no public registration route. Production startup fails if required tables are missing and does not seed synthetic demo accounts.

Do not use the legacy Supabase `auth.uid()` RLS migration for this custom JWT/RBAC backend. The PostgreSQL migration intentionally contains no RLS policies; database access must remain restricted to the backend service credentials.

---

## Deployment Configuration

The root `netlify.toml` configures the Next.js frontend with base directory `frontend`, build command `npm run build`, publish directory `.next`, and `@netlify/plugin-nextjs`. Set the Netlify environment variable `NEXT_PUBLIC_API_URL` to `https://<your-render-service>.onrender.com/api` (replace the hostname with the URL assigned by Render; do not add a trailing slash).

The root `render.yaml` defines the backend web service: root directory `backend`, build command `npm ci && npm run build`, start command `npm start`, and health check `/api/health`. Before its first start, supply `DATABASE_URL` for the runtime PostgreSQL role and `REDIS_URL` for the shared Redis instance, apply the schema as described above, and run the initial administrator bootstrap. The blueprint generates `JWT_SECRET` and sets the production database mode and frontend CORS origin.

No deployment is triggered by these files; create/sync the Render service and deploy the Netlify site separately when ready.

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
