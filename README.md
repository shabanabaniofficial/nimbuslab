# NimbusLab — Mini IaaS Cloud Console

**ABES Cloud Hackathon 2026 · Problem 1 · Fundamental Cloud Computing (25VA302)**

[![Live Demo](https://img.shields.io/badge/Live-Demo-16a34a)](https://nimbuslab-theta.vercel.app)
[![Health](https://img.shields.io/badge/API-Health-2563eb)](https://nimbuslab-theta.vercel.app/health)
[![Database](https://img.shields.io/badge/Database-Neon_Postgres-00e599)](https://neon.tech/)

## 1. Project Overview

- **Project name:** NimbusLab
- **Student:** Shabana Bano
- **Roll number:** `2026b01030004`
- **Section:** CSE - 34
- **College:** ABES Engineering College, Ghaziabad
- **Course:** B.Tech — Fundamental Cloud Computing (25VA302)
- **Problem chosen:** Problem 1 — NimbusLab
- **Summary (15 words or fewer):** Simulated IaaS console for VM provisioning, placement, migration, tenant isolation, and usage-based billing.

NimbusLab is a web-based mini Infrastructure-as-a-Service console. Users request simulated virtual machines (VMs); the scheduler places them on a pool of four simulated physical hosts. The application records lifecycle events and calculates tenant bills from actual Running periods. VM and host resources are simulated; no real virtual machines or real payments are created.

## 2. System Parameters

All required system parameters are centralized in [`src/config/system.config.ts`](src/config/system.config.ts).

| Parameter | Hackathon value | Configuration key |
|---|---:|---|
| Physical hosts | 4 | `PHYSICAL_HOSTS` |
| Physical capacity per host | 16 cores, 32 GB RAM | `CORES_PER_HOST`, `RAM_GB_PER_HOST` |
| CPU overcommit | 1.5× = 24 vCPU/host | `CPU_OVERCOMMIT`, `VCPU_PER_HOST` |
| RAM overcommit | Not allowed | RAM capacity is kept at 32 GB |
| Default placement | Best-Fit | `DEFAULT_PLACEMENT_POLICY` |
| Other placement policy | First-Fit | `PLACEMENT_POLICIES` |
| CPU billing | ₹3 per vCPU-hour | `BILLING_RATE_VCPU_PER_HOUR` |
| RAM billing | ₹0.50 per GB-hour | `BILLING_RATE_RAM_GB_PER_HOUR` |

The configuration also defines six OS images, exceeding the minimum catalogue requirement of four. Admins can switch the active placement policy from the console.

## 3. Technical Architecture

![NimbusLab architecture](docs/architecture-diagram.png)

Editable vector source: [`docs/architecture-diagram.svg`](docs/architecture-diagram.svg).

| Layer | Technology and deployment | Service model | Responsibility |
|---|---|---|---|
| Frontend | Next.js 15, React 19, Tailwind CSS on Vercel | PaaS | Browser UI, authentication screens, host/VM dashboards, tenant billing and admin tools |
| Backend | Next.js App Router route handlers deployed as Vercel Functions | PaaS / FaaS | REST API, authentication, placement, VM lifecycle, metering and admin operations |
| Database | Neon PostgreSQL, accessed through `pg` and `DATABASE_URL` | Managed DBaaS / PaaS | Persistent hosts, tenants, VMs, settings, event log, auto-scaling groups and utilisation snapshots |
| Source control | Public GitHub repository | SaaS | Version history and Vercel Git deployment integration |
| Object storage | Not required | — | The application stores simulated VM/image metadata, not uploaded VM disks or binary assets |

**Repository:** https://github.com/shabanabaniofficial/nimbuslab  
**Production frontend:** https://nimbuslab-theta.vercel.app  
**Production health endpoint:** https://nimbuslab-theta.vercel.app/health

**Cloud concepts demonstrated:** simulated virtualization/hypervisor, resource pooling, multi-tenancy, IaaS, on-demand self-service, measured service, elasticity and public-cloud deployment.

More implementation details are in [Technical Documentation](docs/TECHNICAL-DOCUMENTATION.md) and [API Reference](docs/API-REFERENCE.md).

## 4. Proof of Zero Cost

The application is deployed on Vercel and configured to use Neon PostgreSQL. The project does not require object storage or a paid AI service to run its core features.

- Vercel deployment: Hobby/free tier is the intended hackathon deployment target.
- Database: Neon PostgreSQL; use the Neon Free plan for the hackathon.
- Source control: public GitHub repository.
- Optional AI recommendation: the app has a deterministic fallback; an external AI token is optional.

**Required student check before submission:** verify the Vercel and Neon billing pages show free plans, confirm no paid upgrade/pay-as-you-go resource was started, and confirm the hackathon's no-card rule was followed. Account billing/payment details cannot be verified from the source code or health endpoint.

## 5. Scaling to 800 Users

If 800 students access the console at the same time:

1. **Frontend delivery:** Vercel serves the deployed Next.js application and static assets through its hosting/CDN infrastructure.
2. **API concurrency:** stateless route handlers can be invoked across serverless function instances. Authentication state is carried in signed cookies rather than an in-memory session store.
3. **Likely first constraint:** database connection capacity and query throughput on the free Neon compute tier. A burst of concurrent requests can also experience a database wake-up delay after scale-to-zero.
4. **Mitigations:** use Neon's pooled connection string for serverless workloads, retain the small application pool configured in `src/lib/db.ts`, avoid unnecessary repeated reads, paginate larger event histories if the workload grows, and cache only data that is safe to cache.
5. **Elasticity:** Vercel can scale function execution horizontally within plan limits. Sustained database demand may require query optimisation, pooling and (only with approval) a higher database capacity. The hackathon deployment must remain within its free-tier/no-card rules.

This is an architecture explanation, not a claim that an 800-user load test has been completed.

## 6. Setup and API

### Run locally

Requirements: Node.js LTS, npm and a Neon PostgreSQL database.

```bash
git clone https://github.com/shabanabaniofficial/nimbuslab.git
cd nimbuslab
npm install
```

Create `.env.local` in the project root. Copy the variable names from [`.env.example`](.env.example) and add your own values locally. Do not commit `.env.local` or share database credentials.

```env
DATABASE_URL=your_neon_postgres_connection_string
SESSION_SECRET=your_long_random_session_secret
ROLL_NO=2026b01030004
PROBLEM_NUMBER=1
STUDENT_NAME=Shabana Bano
STUDENT_SECTION=CSE - 34
```

Then run:

```bash
npm run dev
```

Open http://localhost:3000. The database layer creates its PostgreSQL tables and seeds the initial sample dataset when the database is first initialised. In production, a missing database URL is treated as an error; the local JSON file mode is intended only for local development/testing.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes in production | Neon PostgreSQL connection string; use the pooled connection string for serverless deployment |
| `SESSION_SECRET` | Yes for secure session signing | Secret used to sign session cookies |
| `ROLL_NO` | Recommended | Roll number returned by `GET /health`; defaults to the value in system config |
| `PROBLEM_NUMBER` | Optional | Problem metadata; project config is Problem 1 |
| `STUDENT_NAME` | Optional | Student metadata; project config contains the student name |
| `STUDENT_SECTION` | Optional | Section metadata |
| `GIT_COMMIT_SHA` | Optional | Commit override; Vercel commit metadata is used when available |
| `HF_API_TOKEN` | Optional | Token for the optional AI VM recommendation integration |
| `ALLOW_LOCAL_FILE_DB` | Local testing only | Allows local JSON persistence when no PostgreSQL URL is configured |

The database driver also recognises `POSTGRES_URL`, `POSTGRES_PRISMA_URL` and `NEON_DATABASE_URL` as connection-string alternatives. Never put actual secret values in GitHub.

### Demo accounts

These are seeded demonstration accounts for evaluator walkthroughs. Use them only on the demo application; do not reuse these passwords for personal accounts.

| Role | Email | Demo password |
|---|---|---|
| Admin | `admin@nimbuslab.edu` | `Admin@123` |
| Tenant — CSE Lab | `cse-lab1@abes.edu` | `Tenant@123` |
| Tenant — AIML Group | `aiml-team@abes.edu` | `Tenant@123` |
| Tenant — Data Science Club | `ds-club@abes.edu` | `Tenant@123` |

### REST API overview

All protected endpoints require a valid login session cookie. Tenants are restricted to their own VM, tenant and billing data; admins can manage the full simulated cluster.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Public deployment/database health and hackathon identity |
| POST | `/api/auth/login` | Sign in and create a session |
| POST | `/api/auth/register` | Register a tenant account |
| POST | `/api/auth/logout` | Clear the session |
| GET | `/api/auth/me` | Read the current session user |
| GET / PATCH | `/api/config` | Read config; admin changes placement policy |
| GET | `/api/hosts` | Host capacity and utilisation summary |
| POST | `/api/hosts/consolidate` | Admin consolidation bonus |
| GET | `/api/hosts/heatmap` | Host utilisation history |
| GET / POST | `/api/vms` | List visible VMs / create and place a VM |
| PATCH | `/api/vms/{id}` | Start, stop, terminate, migrate or update CPU load |
| GET | `/api/tenants` | List visible tenant accounts |
| GET | `/api/tenants/{id}/bill` | Calculate a tenant bill from Running intervals |
| GET | `/api/events` | Read the visible event history |
| GET / POST | `/api/autoscale` | List or create auto-scaling groups |
| POST | `/api/autoscale/evaluate` | Evaluate groups and launch a VM when threshold conditions are met |
| POST | `/api/ai/recommend` | Optional plain-English VM sizing recommendation |

Request/response notes and example payloads are documented in [API Reference](docs/API-REFERENCE.md).

## 7. Important Links

- **Live demo:** https://nimbuslab-theta.vercel.app
- **Backend health:** https://nimbuslab-theta.vercel.app/health
- **GitHub repository:** https://github.com/shabanabaniofficial/nimbuslab
- **Architecture diagram:** [PNG](docs/architecture-diagram.png) · [SVG](docs/architecture-diagram.svg)
- **Technical documentation:** [docs/TECHNICAL-DOCUMENTATION.md](docs/TECHNICAL-DOCUMENTATION.md)
- **API reference:** [docs/API-REFERENCE.md](docs/API-REFERENCE.md)
- **Project presentation:** [docs/NimbusLab-How-It-Was-Made.pptx](docs/NimbusLab-How-It-Was-Made.pptx)
- **Demo video (2–3 minutes):** Add the unlisted YouTube/Drive URL before submission.

## 8. Declaration

I, **Shabana Bano** (`2026b01030004`, B.Tech CSE — CSE-34, ABES Engineering College, Ghaziabad), declare that NimbusLab is my individual Cloud Hackathon 2026 Problem 1 project. I will review and understand the implementation and be prepared to explain its files, features and architecture during the viva.

**AI tools used:** Antigravity was used as an AI coding assistant during implementation. Any AI assistance used for code, documentation or presentation should be disclosed accurately during submission and evaluation.
