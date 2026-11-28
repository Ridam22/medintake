# MedIntake — Patient Pre-Visit Triage & Clinical Brief Generator (MVP)

MedIntake is a full-stack HealthTech web application built with a **separate Express.js backend (`backend/`)** and **Next.js frontend (`frontend/`)**.

> **Clinical Safety Notice:** MedIntake is a clinical workflow assistance tool only. It is **not** an autonomous diagnostic, treatment, or emergency decision-making system.

---

## Project Structure

```text
├── backend/                          # Express.js + TypeScript API
│   ├── .env.example
│   └── src/
│       ├── config/env.ts             # Environment variable config
│       ├── db/                       # MongoDB document storage and synthetic development fixtures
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
- Configure `MONGODB_URI` and `MONGODB_DATABASE`. Local MongoDB must run as a replica set because intake submission and account registration use transactions; MongoDB Atlas supports this. Development mode seeds synthetic demo accounts and records when the database is empty. Production mode never seeds demo data.
- The backend uses its own JWT/RBAC authorization. MongoDB collections and indexes are initialized by the backend, so no manual schema migration is required.
- To enable Gemini for live brief generation, set `GEMINI_API_KEY`, `AI_MODEL=gemini-3.6-flash`, and `AI_MODE=live` in `backend/.env`. Gemini is the only supported live AI provider. In `AI_MODE=demo_fallback`, Gemini is tried first; if it is unavailable or fails, a non-LLM structured summary from submitted responses is returned and clearly labeled as a fallback.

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

## Production MongoDB Setup

Create a fresh MongoDB database on a replica set (MongoDB Atlas is supported). The backend creates its collections and indexes at startup; no manual schema or data migration is required. Restrict the database user to the application database and avoid printing the credential-bearing URI.

1. Configure `MONGODB_URI` and `MONGODB_DATABASE` for the backend service. Keep the URI private and rotate it if exposed.
2. Set `NODE_ENV=production`, `REDIS_URL` (provider-issued TLS URL shared by all backend replicas), `JWT_SECRET` (random, at least 32 characters), and `FRONTEND_URL` (one or more exact HTTPS frontend origins, comma-separated). Render supplies `PORT`. Set `GEMINI_API_KEY` only if live Gemini brief generation is required.
3. Before opening the service to users, create the initial administrator from a trusted interactive terminal. Pass the MongoDB settings through the process environment:

   ```bash
   npm ci
   npm run bootstrap:admin
   ```

   Supply the MongoDB settings to the command through your secure environment manager (the CLI intentionally does not read `.env`). The command prompts for administrator details, hides the password, requires a 16-character minimum, and refuses to run more than once. It creates no public administrator-registration route. Production startup does not seed synthetic demo accounts.

---

## Deployment Configuration

The root `netlify.toml` configures the Next.js frontend with base directory `frontend`, build command `npm run build`, publish directory `.next`, and `@netlify/plugin-nextjs`. Set the Netlify environment variable `NEXT_PUBLIC_API_URL` to `https://<your-render-service>.onrender.com/api` (replace the hostname with the URL assigned by Render; do not add a trailing slash).

The root `render.yaml` defines the backend web service: root directory `backend`, build command `npm ci && npm run build`, start command `npm start`, and health check `/api/health`. Before its first start, supply `MONGODB_URI` for the fresh database and `REDIS_URL` for the shared Redis instance, and run the initial administrator bootstrap. The blueprint generates `JWT_SECRET`, sets the production frontend CORS origins, and prompts for `GEMINI_API_KEY` if live Gemini generation is needed.

No deployment is triggered by these files; create/sync the Render service and deploy the Netlify site separately when ready.

---

## Synthetic Demo Accounts

Patients use `/patient/login` and their dashboard at `/patient`. Doctors and administrators use `/staff/login`; doctors land at `/doctor`, and administrators land at `/admin`. Each portal checks the authenticated role and redirects users to the correct dashboard.

Doctors can request an account at `/staff/signup`. New accounts are inactive until an administrator activates them from the Admin Console's Doctors tab; public signup cannot create administrator accounts. After an intake is submitted, MedIntake automatically generates a clinician-review draft and makes its PDF downloadable to the patient and assigned clinical staff. Live generation requires a configured Gemini API key; demo mode uses the clearly labeled structured fallback.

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
