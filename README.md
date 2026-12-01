# RaSoR AI/ML Cohort Quiz Platform

A production-ready academic assessment platform built for the **RaSoR AI/ML Club** cohort using **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase (PostgreSQL + Google OAuth + RLS)**, and **Server-Side AI Semantic Grading**, ready for **Vercel** deployment.

---

## Key Capabilities

- **Role-Based Access Control (Student & Admin)**
  - Google OAuth authentication via Supabase Auth.
  - Mandatory first-login student onboarding with full name and unique Student ID.
  - Admin accounts assigned strictly via PostgreSQL `admin_allowlist` + database trigger; role escalation from the frontend is blocked by a `BEFORE UPDATE` trigger and RLS.
- **Server-Authoritative Timed Attempts**
  - Deadlines are calculated on the server as `min(server_now + duration_minutes, quiz.closes_at)`.
  - Page refresh recovery preserves the exact server deadline, persisted randomized question/option order, and autosaved responses without resetting the timer.
  - Unique `(quiz_id, student_id)` constraint prevents duplicate attempts.
  - Automatic submission is enforced both on client timer expiry and server-side whenever an expired attempt is loaded or saved.
- **Five Question Types & Hybrid Evaluation**
  - **Single-Choice MCQ** & **Multiple-Select MCQ** (deterministic grading with optional partial credit and negative marking).
  - **Short Text**, **Descriptive Text**, and **Code / Technical** answers evaluated via a 4-stage pipeline:
    1. Answer normalization
    2. Accepted-answer & alias matching
    3. Server-side AI semantic evaluation (Gemini or OpenAI-compatible API) returning structured JSON (`awarded_marks`, `is_correct`, `confidence`, `explanation`)
    4. Confidence-threshold routing to the Admin Manual Review Queue
- **Strict Answer-Key Isolation**
  - Answer keys, accepted alternatives, and grading rubrics are stored in a dedicated `question_grading_keys` table protected by **Admin-only RLS**. They are never sent to student browsers.
- **Admin Dashboard & Analytics**
  - Quiz creation, scheduling, publish/unpublish controls, question & rubric editor, and interactive quiz preview.
  - Student-wise results, question-wise accuracy/performance, cohort leaderboard, completion & average statistics, CSV export, and inline manual review with automatic score recalculation.
- **Academic Integrity Deterrents**
  - Disables casual copy/paste/cut, right-click context menu, prompt text selection, and common shortcuts during active attempts; logs tab-switching events to PostgreSQL.
  - *Note: Browser-side restrictions serve as deterrents and telemetry, not complete anti-cheating protection.*

---

## Setup & Deployment Guide

### 1. Create a Supabase Project & Run Migrations

1. Create a new project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard.
3. Paste and run the entire migration file: [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql).
4. Verify that all tables (`admin_allowlist`, `profiles`, `quizzes`, `questions`, `question_grading_keys`, `attempts`, `attempt_answers`, `attempt_events`) and RLS policies are created.

### 2. Configure Admin Accounts (Secure Allowlist)

Admins cannot self-register from the UI. Grant admin privileges by inserting authorized emails (lowercase) into `public.admin_allowlist` via the Supabase SQL Editor:

```sql
insert into public.admin_allowlist (email, note)
values
  ('lead@rasor-club.edu', 'RaSoR AI/ML Lead'),
  ('coordinator@rasor-club.edu', 'Cohort Coordinator')
on conflict (email) do nothing;
```

- If the user signs in later, the `on_auth_user_created` trigger automatically assigns `role = 'admin'`.
- If the user already signed in previously, the `trg_admin_allowlist_sync` trigger immediately promotes their existing profile to `admin`.

### 3. Configure Google OAuth in Supabase

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an **OAuth 2.0 Client ID** (Web application).
2. Add your Supabase callback URL as an **Authorized redirect URI**:
   ```
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```
3. In your **Supabase Dashboard -> Authentication -> Providers -> Google**:
   - Enable Google OAuth and paste the **Client ID** and **Client Secret**.
4. In **Supabase Dashboard -> Authentication -> URL Configuration**:
   - Set **Site URL** to your production domain (e.g. `https://quiz.rasor-aiml.org` or `http://localhost:3000` for local dev).
   - Add Redirect URLs:
     - `http://localhost:3000/auth/callback`
     - `https://<your-vercel-domain>/auth/callback`

### 4. Configure Environment Variables

Copy `.env.example` to `.env.local` for local development:

```bash
cp .env.example .env.local
```

Fill in the required variables:

| Variable | Scope | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Public | Base URL (`http://localhost:3000` locally, or `https://your-domain.vercel.app` in prod) |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase Project URL (**Project Settings -> API**) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase `anon` public key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Supabase `service_role` secret key (never prefix with `NEXT_PUBLIC_`) |
| `AI_PROVIDER` | **Server-only** | `gemini` (default) or `openai` |
| `AI_API_KEY` | **Server-only** | Gemini API key (Google AI Studio) or OpenAI API key |
| `AI_MODEL` | **Server-only** | e.g. `gemini-2.5-flash` or `gpt-4o-mini` |
| `AI_BASE_URL` | **Server-only** | Optional custom OpenAI-compatible base URL |
| `AI_CONFIDENCE_THRESHOLD` | **Server-only** | Default `0.75` — AI grades with confidence below this are flagged for manual review |

### 5. Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 6. Deploy to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the repository in [Vercel](https://vercel.com/new).
3. Add all environment variables from `.env.example` in **Vercel Project Settings -> Environment Variables** (ensure `NEXT_PUBLIC_SITE_URL` matches your production Vercel URL).
4. Deploy.
5. Add `https://<your-vercel-domain>/auth/callback` to **Supabase Authentication -> URL Configuration -> Redirect URLs**.

---

## Project Structure

```text
├── supabase/migrations/001_initial_schema.sql   # PostgreSQL schema, triggers & RLS
├── src/
│   ├── middleware.ts                            # Supabase session refresh & route guard
│   ├── types/database.ts                        # Strict TypeScript domain models
│   ├── lib/
│   │   ├── supabase/{client,server,admin,middleware}.ts
│   │   ├── auth.ts                              # Server page & API auth/admin guards
│   │   ├── grading.ts                           # Deterministic + AI semantic grading engine
│   │   └── utils.ts                             # Formatting, CSV escaping, Fisher-Yates shuffle
│   ├── components/
│   │   ├── Navbar.tsx                           # Role-aware top navigation
│   │   ├── OnboardingForm.tsx                   # First-login Student ID registration
│   │   ├── StartQuizButton.tsx                  # Server attempt initializer
│   │   ├── ExamWorkspace.tsx                    # Timed exam UI, autosave & integrity deterrents
│   │   └── admin/                               # QuizForm, QuizEditor, QuizPreview, QuizAnalytics
│   └── app/
│       ├── login/ & onboarding/                 # Google OAuth & Student ID onboarding
│       ├── dashboard/                           # Student assessments portal
│       ├── quiz/[quizId]/                       # Instructions, live attempt & results pages
│       ├── admin/                               # Admin console, editor, preview & analytics
│       ├── auth/{callback,signout}/             # OAuth callback & sign-out handlers
│       └── api/                                 # Server-validated student & admin APIs
```
