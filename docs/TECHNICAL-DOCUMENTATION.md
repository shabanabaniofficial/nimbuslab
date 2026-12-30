# NimbusLab — Technical Documentation

**Project:** NimbusLab · **Hackathon:** ABES Cloud Hackathon 2026, Problem 1  
**Student:** Shabana Bano · **Roll number:** 2026b01030004 · **Section:** CSE-34

## 1. Purpose and scope

NimbusLab is a simulated mini-IaaS console for allocating virtual machines to tenants from a fixed pool of simulated physical hosts. It demonstrates resource pooling, placement policies, tenant isolation, VM lifecycle management, live migration, event-based metering and elastic scale-out.

The application does not provision real hypervisor instances. VM, host and OS-image records are application data stored in PostgreSQL.

## 2. Deployed architecture

- **Frontend:** Next.js App Router, React and Tailwind CSS.
- **Backend:** Next.js route handlers running as Vercel serverless functions.
- **Database:** Neon PostgreSQL accessed through the Node `pg` package.
- **Repository:** https://github.com/shabanabaniofficial/nimbuslab
- **Production URL:** https://nimbuslab-theta.vercel.app
- **Health URL:** https://nimbuslab-theta.vercel.app/health

The deployment health endpoint was checked on 30 December 2026. It returned HTTP 200 with `status: "ok"` and `storage: "postgres"`. This is a point-in-time health check; it does not replace functional testing of every user workflow.

## 3. System configuration

The single source of truth is `src/config/system.config.ts`.

| Setting | Value |
|---|---:|
| Physical hosts | 4 |
| Physical CPU per host | 16 cores |
| RAM per host | 32 GB |
| CPU overcommit | 1.5× |
| Virtual CPU capacity per host | 24 vCPU |
| RAM overcommit | None |
| Default placement policy | Best-Fit |
| Alternate placement policy | First-Fit |
| vCPU-hour rate | ₹3 |
| RAM GB-hour rate | ₹0.50 |
| OS image catalogue | 6 images |

The six configured image choices are Ubuntu 24.04 LTS, Ubuntu Python & ML Lab, Debian 12, Alpine Linux 3.20, Rocky Linux 9 and Fedora 41 Server.

## 4. Main source layout

| Path | Responsibility |
|---|---|
| `src/config/system.config.ts` | Hackathon identity, resource limits, billing rates, placement policy and OS catalogue |
| `src/lib/db.ts` | PostgreSQL connection pool, schema initialisation, seed data and persistence operations |
| `src/lib/seed-data.ts` | Initial hosts, tenants, sample VMs, event history and utilisation snapshots |
| `src/lib/auth.ts` | Password hashing, signed session token and cookie helpers |
| `src/lib/scheduler.ts` | Host-fit calculations, placement and bill calculation from event history |
| `src/lib/ai-advisor.ts` | Optional natural-language VM sizing recommendation and fallback |
| `src/app/health/route.ts` | Public health endpoint |
| `src/app/api/**` | REST API route handlers |
| `src/components/**` | Login, console, host, VM, billing, migration and bonus-feature UI |
| `.env.example` | Environment variable names only; no real secrets |
| `docs/**` | Architecture diagram, API reference and supporting project documents |

## 5. Database and persistence

The application uses PostgreSQL when a database connection string is configured. The primary production variable is `DATABASE_URL`; the database module also recognises `POSTGRES_URL`, `POSTGRES_PRISMA_URL` and `NEON_DATABASE_URL`.

The schema is created by the database initialisation code. Tables include:

- `settings`: active placement policy and persistent settings.
- `hosts`: physical host inventory, capacity and power state.
- `tenants`: tenant identity, role and password hash.
- `vms`: VM specification, tenant, host, lifecycle status and CPU load.
- `event_log`: lifecycle, migration, policy and autoscaling events used for audit and billing.
- `utilization_snapshots`: host resource utilisation history.
- `autoscale_groups`: scale-out templates, thresholds and instance limits.

The initial seed dataset is inserted when the hosts table is empty. Subsequent initialisation keeps host capacity values aligned with the central system configuration. The health endpoint checks database connectivity and reports the storage mode.

**Important:** Keep the Neon connection string and session secret in Vercel environment variables and local `.env.local`. Do not commit secret values, screenshots containing secrets, or database exports.

## 6. Scheduling and VM lifecycle

### Placement

1. The request supplies a VM name, tenant, vCPU, RAM and OS image.
2. The scheduler calculates available capacity on each powered-on host.
3. It applies the active Best-Fit or First-Fit policy.
4. If no host can satisfy both CPU and RAM requirements, creation is rejected with a reason.
5. A successful placement persists the VM and writes a start event.

CPU capacity uses the 1.5× overcommit factor. RAM capacity remains bounded by physical RAM.

### Lifecycle

- **Running:** consumes vCPU and RAM and accrues usage charges.
- **Stopped:** releases vCPU and RAM but remains assigned to its host.
- **Terminated:** permanently releases resources while retaining historical audit records.

When a stopped VM is started again, the application checks its assigned host. If that host no longer has enough capacity, the code attempts automatic placement on another suitable host; otherwise it rejects the restart and returns a reason.

### Live migration

The admin migration action is available for a Running VM. The destination must have sufficient free vCPU and RAM. Successful migration updates the VM host and appends a migration event to the event log.

## 7. Tenant isolation and authentication

The application distinguishes admin and tenant roles. Session tokens are signed and carried in an HTTP-only cookie. Passwords are stored as hashes, not plaintext.

- Admin users can view and manage the cluster.
- Tenant users see only their own VMs, tenant record and bill.
- A tenant cannot operate on another tenant's VM.
- The API removes password hashes from tenant-list responses.

The seeded demo accounts are listed in the main README for evaluator testing. They are demonstration credentials and must not be reused elsewhere.

## 8. Metering and billing

Billing is derived from `event_log` Running intervals rather than VM creation time.

For each billable Running interval:

`VM interval cost = duration in hours × (vCPU × ₹3 + RAM in GB × ₹0.50)`

Stopped periods do not accrue charges. A later restart begins a new Running interval. Migration events are recorded for audit and do not represent a new VM creation.

## 9. Bonus functionality

- **Consolidation:** admin operation plans VM packing, migrates eligible VMs, powers off evacuated hosts and records events/estimated energy savings.
- **Auto-scaling groups:** groups define a VM template and CPU threshold. Evaluation checks average CPU of running members and may create a new VM if the threshold is reached and the group is below its maximum.
- **Utilisation heatmap:** host utilisation snapshots are available through the heatmap API and dashboard.
- **AI VM advisor:** optional natural-language prompt is converted into VM sizing/image guidance. An external AI token is optional; a fallback is implemented.

## 10. Deployment and health verification

The current production alias is https://nimbuslab-theta.vercel.app.

The required endpoint is:

`GET https://nimbuslab-theta.vercel.app/health`

The endpoint is expected to return JSON containing `roll_no`, `problem` and `commit`. The current deployed response also includes student metadata, status and storage mode.

Verified on 30 December 2026:
- HTTP status: **200 OK**
- `problem`: **1**
- `commit`: **795278d**
- `status`: **ok**
- `storage`: **postgres**

## 11. Local setup

1. Install Node.js LTS and npm.
2. Clone the public repository and run `npm install`.
3. Create `.env.local` from the variable names in `.env.example`.
4. Set the Neon connection string as `DATABASE_URL` and configure a strong `SESSION_SECRET`.
5. Run `npm run dev` and open http://localhost:3000.
6. Check `/health` and sign in with a seeded demo account.

For production, set environment variables in Vercel project settings. Never paste secrets into source code, README files, issue comments or public documentation.

## 12. Evaluation checklist

- [ ] Sign in as admin and verify all four hosts appear.
- [ ] Sign in as a tenant and verify only that tenant's VMs and bill are visible.
- [ ] Create a VM using each required field and a catalogue OS image.
- [ ] Attempt a request that cannot fit and inspect the rejection reason.
- [ ] Stop a Running VM and verify its CPU/RAM capacity is released.
- [ ] Restart a Stopped VM and test the assigned-host capacity case.
- [ ] Migrate a Running VM as admin and verify the event log.
- [ ] Switch placement policy between Best-Fit and First-Fit.
- [ ] Verify a bill uses Running intervals and excludes stopped time.
- [ ] Test consolidation, auto-scaling and the heatmap.
- [ ] Confirm data remains after a redeploy/restart by checking the same Neon database.
- [ ] Check the public `/health` endpoint immediately before submission.
- [ ] Confirm Vercel and Neon remain on allowed free tiers and comply with the no-card rule.
- [ ] Record a 2–3 minute demo video and add its URL to the README.

## 13. Viva preparation

Be ready to explain:
1. Why NimbusLab is a simulation of IaaS rather than a real VM hypervisor.
2. Why CPU is overcommitted but RAM is not.
3. How Best-Fit differs from First-Fit.
4. Why a Stopped VM remains assigned to a host but releases resources.
5. How the event log measures billable Running intervals.
6. How tenant isolation is enforced in API handlers.
7. Why Neon is the persistent database and why local file storage is not used in production.
8. What the first likely bottleneck is at 800 concurrent users.
9. What the health endpoint checks and what its storage status means.
10. How to make a small safe configuration change for the viva.

## 14. AI assistance declaration

Antigravity was used as an AI coding assistant during implementation. The student should disclose all AI tools actually used and personally review the code and documentation before submission. The student is responsible for understanding and being able to explain the submitted work.
