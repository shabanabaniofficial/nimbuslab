# NimbusLab — Mini IaaS Cloud Console

## 1. Project Overview

- **Project Name:** NimbusLab
- **Student Name:** Shabana Bano
- **Admission / Roll Number:** `2026b01030004`
- **Class / Section:** CSE - 34
- **Branch:** CSE
- **Course:** B.Tech (Fundamental Cloud Computing, 25VA302)
- **College:** ABES Engineering College, Ghaziabad
- **Problem Chosen:** Problem 1 — NimbusLab
- **Summary (≤ 15 words):** Simulated IaaS console for lab VM placement, live migration, multi-tenancy, and event-log billing.

---

## 2. System Parameters

All mandatory hackathon parameters are centralized in **one single config file**:
[`src/config/system.config.ts`](src/config/system.config.ts)

| Parameter | Value | Config Key |
|---|---|---|
| Physical hosts | `4` (`node-01` to `node-04`) | `PHYSICAL_HOSTS` |
| Each host (physical) | `16` physical cores and `32` GB RAM | `CORES_PER_HOST`, `RAM_GB_PER_HOST` |
| CPU overcommit | `1.5` (`24` vCPU per host; RAM never overcommitted) | `CPU_OVERCOMMIT`, `VCPU_PER_HOST` |
| Default placement | `Best-Fit` (admin can switch live to `First-Fit`) | `DEFAULT_PLACEMENT_POLICY` |
| Billing rate | `₹3` per vCPU-hour and `₹0.50` per GB-hour of RAM | `BILLING_RATE_VCPU_PER_HOUR`, `BILLING_RATE_RAM_GB_PER_HOUR` |

> **Viva Live Change Tip:** Edit any value in `src/config/system.config.ts` and redeploy — host capacity, placement checks, UI badges, and billing rates update automatically everywhere.

---

## 3. Technical Architecture

![NimbusLab Architecture Diagram](docs/architecture-diagram.png)

*(Vector source also available at [`docs/architecture-diagram.svg`](docs/architecture-diagram.svg))*

| Layer | Where It Runs | Service Model | Why Chosen |
|---|---|---|---|
| **Frontend (UI)** | **Vercel Hobby** (Next.js App Router + React + Tailwind CSS) | **PaaS** | Zero-config Git deployments, global CDN edge caching, HTTPS included, no servers to patch. |
| **Backend (API)** | **Vercel Serverless Functions** (`src/app/api/**` + `src/app/health/route.ts`) | **PaaS / Serverless (FaaS)** | Stateless request handlers that auto-scale to zero when idle and spin up instantly on traffic spikes. |
| **Database** | **Neon Postgres** or **Supabase Postgres** (`DATABASE_URL` via `pg`) | **PaaS (Managed DBaaS)** | Durable cloud PostgreSQL storing hosts, VMs, tenants, immutable `event_log`, telemetry snapshots, and auto-scaling groups. Survives every redeploy and restart. |
| **Object Storage** | *Not needed* | — | All images are simulated catalogue metadata in config/DB; no binary uploads are stored. |
| **Source Code & CI** | **GitHub** (public repository) | **SaaS** | Version control, transparent commit history, and automated Vercel preview/production builds. |
| **AI Sizing Bonus** *(optional)* | **Hugging Face Free Inference API** (with deterministic fallback) | **SaaS / API** | Converts plain-English lab descriptions into VM size & OS image recommendations without a credit card. |

**Deployment Model:** **Public Cloud** (all compute and database layers run on managed multi-tenant cloud infrastructure).
**Key Cloud Concepts Implemented:** Virtualization & Hypervisor simulation, Resource Pooling, Multi-Tenancy (strict RBAC + tenant isolation), IaaS Service Model, On-Demand Self-Service, Measured Service (event-log interval metering), and Elasticity (Auto-Scaling Groups + Green Consolidation).

---

## 4. Proof of Zero Cost

Every platform used in NimbusLab operates strictly on its **forever-free / no-card tier**:

| Service | Plan | Monthly Free Allowance | Card Required? |
|---|---|---|---|
| Vercel | Hobby | ~100 GB bandwidth, 100 GB-hrs functions, 100,000 invocations | **No** |
| Neon Postgres *(or Supabase Free)* | Free | 1 GB storage, 100 compute-hrs *(or 500 MB Postgres)* | **No** |
| GitHub | Free | Unlimited public repositories & Git pushes | **No** |
| Hugging Face *(optional)* | Free API | Card-free inference tier with local heuristic fallback | **No** |

**Confirmation:** No credit card or debit card was entered on any platform, and no paid plan or pay-as-you-go upgrade was started.

---

## 5. Scaling to 800 Users

If all **800 students** open NimbusLab simultaneously during evaluation or a lab exam:

1. **What happens immediately:**
   - Static UI assets (HTML/JS/CSS) are served from **Vercel's global Edge CDN** with negligible origin load.
   - API calls hit **stateless Vercel Serverless Functions**, which automatically spawn parallel instances without waiting for a single Node.js process.
2. **What fails first (the bottleneck):**
   - **Database connection limits & cold starts** on the free Postgres tier (`Neon Free` / `Supabase Free`). Each serverless invocation can open a short-lived TCP connection; 800 simultaneous refreshes can exhaust the small free-tier connection pool (`~20–60` direct connections), or trigger a brief cold-start delay if the DB scaled to zero.
3. **How elasticity & best practices handle it:**
   - Use **PgBouncer / pooled connection URL** (`-pooler` endpoint in Neon or Supavisor in Supabase) with `max: 5` per function instance.
   - Keep functions **100% stateless** (HMAC-signed `HttpOnly` session cookies — zero server memory sessions).
   - Add **read caching / HTTP `Cache-Control`** on semi-static endpoints like `/api/hosts/heatmap` and OS image catalogue.
   - Horizontal **serverless auto-scaling** spawns more API instances seamlessly; database vertical scaling / read replicas handle sustained writes if traffic grew permanently.

---

## 6. Setup and API

### Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template
cp .env.example .env.local

# 3. For cloud Postgres, paste your free Neon/Supabase URL into DATABASE_URL
#    OR for quick offline local dev, set ALLOW_LOCAL_FILE_DB=true
# 4. Start dev server
npm run dev
```

Open `http://localhost:3000`. The database auto-creates all tables and seeds 4 physical hosts, demo admin/tenants, sample VMs, multi-period event history, and heatmap telemetry on first request.

### Environment Variables (`.env.example`)

Names only — never commit real values:

- `DATABASE_URL` — PostgreSQL connection string from Neon or Supabase (required on Vercel)
- `SESSION_SECRET` — Long random string for HMAC-SHA256 signing of `HttpOnly` session cookies
- `ROLL_NO` — Admission / roll number returned by `GET /health` (defaults to `2026b01030004`)
- `PROBLEM_NUMBER` — Set to `1`
- `STUDENT_NAME` — `Shabana Bano`
- `STUDENT_SECTION` — `CSE - 34`
- `GIT_COMMIT_SHA` — Optional override (automatically populated from `VERCEL_GIT_COMMIT_SHA` on Vercel)
- `HF_API_TOKEN` — Optional free Hugging Face API token for the AI VM advisor bonus
- `ALLOW_LOCAL_FILE_DB` — Optional (`true` only for offline local testing without Postgres)

### Demo Login Credentials (for evaluators)

- **Admin (Full Cluster):** `admin@nimbuslab.edu` / `Admin@123`
- **Tenant 1 (CSE Python Lab):** `cse-lab1@abes.edu` / `Tenant@123`
- **Tenant 2 (AIML Project Group):** `aiml-team@abes.edu` / `Tenant@123`
- **Tenant 3 (Data Science Club):** `ds-club@abes.edu` / `Tenant@123`

### REST API Endpoints

| Method | Endpoint | Auth / Role | Purpose |
|---|---|---|---|
| `GET` | `/health` | Public | Mandatory health check returning `{ "roll_no", "problem": 1, "commit" }` |
| `POST` | `/api/auth/login` | Public | Signs in admin or tenant; sets `HttpOnly` session cookie |
| `POST` | `/api/auth/register` | Public | Creates a new isolated tenant workspace |
| `POST` | `/api/auth/logout` | Any | Clears session cookie |
| `GET` | `/api/auth/me` | Any | Returns current signed-in user |
| `GET` | `/api/config` | Public | Returns system parameters from `system.config.ts` and active policy |
| `PATCH` | `/api/config` | Admin | Switches placement policy between `Best-Fit` and `First-Fit` |
| `GET` | `/api/hosts` | Any | Physical capacity, virtual capacity (1.5× overcommit), live used/free, power state |
| `POST` | `/api/hosts/consolidate` | Admin | **Bonus:** bin-packs VMs onto fewer hosts, powers off empty hosts, shows energy saved |
| `GET` | `/api/hosts/heatmap` | Any | **Bonus:** time-series vCPU & RAM utilisation per host |
| `GET` | `/api/vms` | Any | Lists VMs (strictly filtered to tenant's own VMs for non-admins) |
| `POST` | `/api/vms` | Any | Creates & places VM; returns HTTP `409` with exact reason if no host fits |
| `PATCH` | `/api/vms/{id}` | Owner / Admin | `action`: `start` (auto-migrates if full), `stop` (frees capacity, keeps host), `terminate`, `migrate` (admin live migration), `set_cpu_load` |
| `GET` | `/api/tenants` | Any | Lists tenants (admin: all, tenant: self only) |
| `GET` | `/api/tenants/{id}/bill` | Owner / Admin | Computes bill **strictly from `event_log` Running periods** (`₹3/vCPU·hr`, `₹0.50/GB·hr`) |
| `GET` | `/api/events` | Any | Audit & lifecycle event log (tenant-isolated) |
| `GET / POST` | `/api/autoscale` | Any | Lists / creates Auto-Scaling Groups |
| `POST` | `/api/autoscale/evaluate` | Any | **Bonus:** scales out a new VM from template when avg CPU ≥ threshold |
| `POST` | `/api/ai/recommend` | Any | **AI Bonus:** plain-English request → recommended VM size & OS image |

---

## 7. Important Links

- **Live Demo (Frontend):** `[PASTE VERCEL URL HERE]`
- **Health Endpoint:** `[PASTE VERCEL URL HERE]/health`
- **Public GitHub Repository:** https://github.com/shabanabaniofficial/nimbuslab
- **Demo Video (2–3 min):** `[PASTE UNLISTED YOUTUBE / DRIVE LINK HERE]`

---

## 8. Declaration

I, **Shabana Bano** (`2026b01030004`, B.Tech CSE — Class CSE - 34, ABES Engineering College, Ghaziabad), declare that this project is my own individual work completed for the ABES Cloud Hackathon 2026 (Fundamental Cloud Computing, 25VA302), and I can explain every file and make a live change during the viva evaluation.

- **AI Tools Used:** Antigravity (AI coding assistant) used for scaffolding code structure, UI layout assistance, documentation, and presentation generation. All architecture decisions, parameters, API logic, and deployment verification were reviewed and understood by me.
