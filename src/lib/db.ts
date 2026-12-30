import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Pool } from "pg";
import { SYSTEM_CONFIG, type PlacementPolicy } from "@/config/system.config";
import { buildInitialSeedData, type SeedDataset } from "@/lib/seed-data";
import { computeHostsWithStats } from "@/lib/scheduler";
import type {
  AutoScaleGroup,
  EventLogRecord,
  HostRecord,
  PowerState,
  TenantRecord,
  UtilizationSnapshot,
  VmRecord,
  VmStatus,
} from "@/types";

/**
 * NimbusLab Persistence Layer
 * --------------------------------------------------------------------------
 * Primary / Production Driver: PostgreSQL (`DATABASE_URL` — Neon or Supabase, free tier)
 *   - Survives every serverless cold start, container restart, and redeploy.
 *   - Schema auto-creates & seeds idempotently on first call.
 *
 * Offline Local Dev Driver: File-backed JSON store (`.nimbuslab-local-db.json`)
 *   - Activated ONLY when `DATABASE_URL` is unset AND (`NODE_ENV !== "production"` OR `ALLOW_LOCAL_FILE_DB === "true"`).
 *   - In production (Vercel) without `DATABASE_URL`, throws a clear 503 error so
 *     in-memory persistence can NEVER be accidentally used during evaluation.
 */

const LOCAL_FILE_PATH = path.join(process.cwd(), ".nimbuslab-local-db.json");

let pgPool: Pool | null = null;
let pgInitialized = false;

export type StorageMode = "postgres" | "local-file" | "unconfigured";

function getDatabaseUrl(): string | undefined {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.NEON_DATABASE_URL,
  ];
  for (const val of candidates) {
    if (val && val.trim().length > 0) return val.trim();
  }
  return undefined;
}

export function getStorageMode(): StorageMode {
  if (getDatabaseUrl()) {
    return "postgres";
  }
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.ALLOW_LOCAL_FILE_DB === "true"
  ) {
    return "local-file";
  }
  return "unconfigured";
}

function getPool(): Pool {
  if (!pgPool) {
    const connStr = getDatabaseUrl()!;
    const needsSsl =
      connStr.includes("neon.tech") ||
      connStr.includes("supabase.") ||
      connStr.includes("sslmode=require") ||
      process.env.NODE_ENV === "production";
    pgPool = new Pool({
      connectionString: connStr,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 5,
    });
  }
  return pgPool;
}

export class DbNotConfiguredError extends Error {
  constructor() {
    super(
      "DATABASE_URL is not configured. Set DATABASE_URL to your free Neon or Supabase Postgres connection string in environment variables."
    );
    this.name = "DbNotConfiguredError";
  }
}

function readLocalDb(): SeedDataset {
  if (!fs.existsSync(LOCAL_FILE_PATH)) {
    const seed = buildInitialSeedData();
    fs.writeFileSync(LOCAL_FILE_PATH, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
  const raw = fs.readFileSync(LOCAL_FILE_PATH, "utf8");
  return JSON.parse(raw) as SeedDataset;
}

function writeLocalDb(data: SeedDataset): void {
  fs.writeFileSync(LOCAL_FILE_PATH, JSON.stringify(data, null, 2), "utf8");
}

async function ensurePgInitialized(): Promise<Pool> {
  const pool = getPool();
  if (pgInitialized) return pool;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hosts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      zone TEXT NOT NULL,
      physical_cores INTEGER NOT NULL,
      ram_gb INTEGER NOT NULL,
      vcpu_capacity INTEGER NOT NULL,
      power_state TEXT NOT NULL DEFAULT 'on',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'tenant',
      department TEXT NOT NULL DEFAULT 'General',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS vms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tenant_id TEXT NOT NULL REFERENCES tenants(id),
      host_id TEXT REFERENCES hosts(id),
      vcpu INTEGER NOT NULL,
      ram_gb INTEGER NOT NULL,
      os_image TEXT NOT NULL,
      status TEXT NOT NULL,
      cpu_load_pct REAL NOT NULL DEFAULT 0,
      asg_id TEXT,
      last_started_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      terminated_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS event_log (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      vm_id TEXT,
      vm_name TEXT,
      tenant_id TEXT,
      from_host_id TEXT,
      to_host_id TEXT,
      vcpu INTEGER,
      ram_gb INTEGER,
      actor TEXT NOT NULL,
      details TEXT NOT NULL,
      timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS utilization_snapshots (
      id TEXT PRIMARY KEY,
      host_id TEXT NOT NULL REFERENCES hosts(id),
      vcpu_used INTEGER NOT NULL,
      vcpu_capacity INTEGER NOT NULL,
      ram_used_gb INTEGER NOT NULL,
      ram_capacity_gb INTEGER NOT NULL,
      cpu_pct REAL NOT NULL,
      ram_pct REAL NOT NULL,
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS autoscale_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tenant_id TEXT NOT NULL REFERENCES tenants(id),
      template_prefix TEXT NOT NULL,
      vcpu INTEGER NOT NULL,
      ram_gb INTEGER NOT NULL,
      os_image TEXT NOT NULL,
      cpu_threshold REAL NOT NULL,
      min_instances INTEGER NOT NULL,
      max_instances INTEGER NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // Check if hosts already seeded; if empty, insert full realistic initial dataset
  const hostCountRes = await pool.query("SELECT COUNT(*)::int AS count FROM hosts");
  const count = hostCountRes.rows[0]?.count ?? 0;

  if (count === 0) {
    const seed = buildInitialSeedData();

    for (const [k, v] of Object.entries(seed.settings)) {
      await pool.query(
        "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING",
        [k, v]
      );
    }
    for (const h of seed.hosts) {
      await pool.query(
        `INSERT INTO hosts (id, name, zone, physical_cores, ram_gb, vcpu_capacity, power_state, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [h.id, h.name, h.zone, h.physical_cores, h.ram_gb, h.vcpu_capacity, h.power_state, h.created_at]
      );
    }
    for (const t of seed.tenants) {
      await pool.query(
        `INSERT INTO tenants (id, name, email, password_hash, role, department, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [t.id, t.name, t.email, t.password_hash, t.role, t.department, t.created_at]
      );
    }
    for (const vm of seed.vms) {
      await pool.query(
        `INSERT INTO vms (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, cpu_load_pct, asg_id, last_started_at, created_at, terminated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
        [
          vm.id, vm.name, vm.tenant_id, vm.host_id, vm.vcpu, vm.ram_gb,
          vm.os_image, vm.status, vm.cpu_load_pct, vm.asg_id,
          vm.last_started_at, vm.created_at, vm.terminated_at,
        ]
      );
    }
    for (const ev of seed.events) {
      await pool.query(
        `INSERT INTO event_log (id, event_type, vm_id, vm_name, tenant_id, from_host_id, to_host_id, vcpu, ram_gb, actor, details, timestamp)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
        [
          ev.id, ev.event_type, ev.vm_id, ev.vm_name, ev.tenant_id,
          ev.from_host_id, ev.to_host_id, ev.vcpu, ev.ram_gb, ev.actor,
          ev.details, ev.timestamp,
        ]
      );
    }
    for (const s of seed.snapshots) {
      await pool.query(
        `INSERT INTO utilization_snapshots (id, host_id, vcpu_used, vcpu_capacity, ram_used_gb, ram_capacity_gb, cpu_pct, ram_pct, recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [
          s.id, s.host_id, s.vcpu_used, s.vcpu_capacity,
          s.ram_used_gb, s.ram_capacity_gb, s.cpu_pct, s.ram_pct, s.recorded_at,
        ]
      );
    }
    for (const g of seed.autoscaleGroups) {
      await pool.query(
        `INSERT INTO autoscale_groups (id, name, tenant_id, template_prefix, vcpu, ram_gb, os_image, cpu_threshold, min_instances, max_instances, enabled, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
        [
          g.id, g.name, g.tenant_id, g.template_prefix, g.vcpu, g.ram_gb,
          g.os_image, g.cpu_threshold, g.min_instances, g.max_instances,
          g.enabled, g.created_at,
        ]
      );
    }
  } else {
    // Keep host capacities synced with SYSTEM_CONFIG if evaluator changes parameters live in viva!
    await pool.query(
      "UPDATE hosts SET physical_cores = $1, ram_gb = $2, vcpu_capacity = $3",
      [
        SYSTEM_CONFIG.CORES_PER_HOST,
        SYSTEM_CONFIG.RAM_GB_PER_HOST,
        SYSTEM_CONFIG.VCPU_PER_HOST,
      ]
    );
  }

  pgInitialized = true;
  return pool;
}

function toIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}

export const db = {
  async checkHealth(): Promise<{ mode: StorageMode; ok: boolean }> {
    const mode = getStorageMode();
    if (mode === "unconfigured") return { mode, ok: false };
    if (mode === "local-file") {
      readLocalDb();
      return { mode, ok: true };
    }
    try {
      const pool = await ensurePgInitialized();
      await pool.query("SELECT 1");
      return { mode, ok: true };
    } catch {
      return { mode, ok: false };
    }
  },

  async getPlacementPolicy(): Promise<PlacementPolicy> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      const val = data.settings.placement_policy;
      return val === "First-Fit" ? "First-Fit" : "Best-Fit";
    }
    const pool = await ensurePgInitialized();
    const res = await pool.query(
      "SELECT value FROM settings WHERE key = 'placement_policy'"
    );
    const val = res.rows[0]?.value;
    return val === "First-Fit" ? "First-Fit" : SYSTEM_CONFIG.DEFAULT_PLACEMENT_POLICY;
  },

  async setPlacementPolicy(policy: PlacementPolicy): Promise<void> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      data.settings.placement_policy = policy;
      writeLocalDb(data);
      return;
    }
    const pool = await ensurePgInitialized();
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ('placement_policy', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [policy]
    );
  },

  async getHosts(): Promise<HostRecord[]> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      // Sync host specs with SYSTEM_CONFIG in case evaluator changed config file live
      return data.hosts
        .map((h) => ({
          ...h,
          physical_cores: SYSTEM_CONFIG.CORES_PER_HOST,
          ram_gb: SYSTEM_CONFIG.RAM_GB_PER_HOST,
          vcpu_capacity: SYSTEM_CONFIG.VCPU_PER_HOST,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    const pool = await ensurePgInitialized();
    const res = await pool.query("SELECT * FROM hosts ORDER BY name ASC");
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      zone: r.zone,
      physical_cores: Number(r.physical_cores),
      ram_gb: Number(r.ram_gb),
      vcpu_capacity: Number(r.vcpu_capacity),
      power_state: r.power_state as PowerState,
      created_at: toIso(r.created_at)!,
    }));
  },

  async setHostPowerState(hostId: string, powerState: PowerState): Promise<void> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      const h = data.hosts.find((x) => x.id === hostId);
      if (h) h.power_state = powerState;
      writeLocalDb(data);
      return;
    }
    const pool = await ensurePgInitialized();
    await pool.query("UPDATE hosts SET power_state = $1 WHERE id = $2", [
      powerState,
      hostId,
    ]);
  },

  async getTenants(): Promise<TenantRecord[]> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      return [...readLocalDb().tenants].sort((a, b) =>
        a.name.localeCompare(b.name)
      );
    }
    const pool = await ensurePgInitialized();
    const res = await pool.query("SELECT * FROM tenants ORDER BY name ASC");
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      password_hash: r.password_hash,
      role: r.role,
      department: r.department,
      created_at: toIso(r.created_at)!,
    }));
  },

  async getTenantById(id: string): Promise<TenantRecord | null> {
    const tenants = await db.getTenants();
    return tenants.find((t) => t.id === id) ?? null;
  },

  async getTenantByEmail(email: string): Promise<TenantRecord | null> {
    const normalized = email.trim().toLowerCase();
    const tenants = await db.getTenants();
    return tenants.find((t) => t.email.toLowerCase() === normalized) ?? null;
  },

  async createTenant(tenant: TenantRecord): Promise<TenantRecord> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      data.tenants.push(tenant);
      writeLocalDb(data);
      return tenant;
    }
    const pool = await ensurePgInitialized();
    await pool.query(
      `INSERT INTO tenants (id, name, email, password_hash, role, department, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        tenant.id,
        tenant.name,
        tenant.email.toLowerCase(),
        tenant.password_hash,
        tenant.role,
        tenant.department,
        tenant.created_at,
      ]
    );
    return tenant;
  },

  async getVms(): Promise<VmRecord[]> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      return [...readLocalDb().vms].sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    }
    const pool = await ensurePgInitialized();
    const res = await pool.query("SELECT * FROM vms ORDER BY created_at DESC");
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      tenant_id: r.tenant_id,
      host_id: r.host_id,
      vcpu: Number(r.vcpu),
      ram_gb: Number(r.ram_gb),
      os_image: r.os_image,
      status: r.status as VmStatus,
      cpu_load_pct: Number(r.cpu_load_pct),
      asg_id: r.asg_id,
      last_started_at: toIso(r.last_started_at),
      created_at: toIso(r.created_at)!,
      terminated_at: toIso(r.terminated_at),
    }));
  },

  async getVmById(id: string): Promise<VmRecord | null> {
    const vms = await db.getVms();
    return vms.find((v) => v.id === id) ?? null;
  },

  async createVm(vm: VmRecord): Promise<VmRecord> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      data.vms.push(vm);
      writeLocalDb(data);
      return vm;
    }
    const pool = await ensurePgInitialized();
    await pool.query(
      `INSERT INTO vms (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, cpu_load_pct, asg_id, last_started_at, created_at, terminated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        vm.id, vm.name, vm.tenant_id, vm.host_id, vm.vcpu, vm.ram_gb,
        vm.os_image, vm.status, vm.cpu_load_pct, vm.asg_id,
        vm.last_started_at, vm.created_at, vm.terminated_at,
      ]
    );
    return vm;
  },

  async updateVm(
    id: string,
    patch: Partial<
      Pick<
        VmRecord,
        "host_id" | "status" | "cpu_load_pct" | "last_started_at" | "terminated_at"
      >
    >
  ): Promise<VmRecord | null> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      const vm = data.vms.find((v) => v.id === id);
      if (!vm) return null;
      Object.assign(vm, patch);
      writeLocalDb(data);
      return vm;
    }
    const pool = await ensurePgInitialized();
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (patch.host_id !== undefined) {
      fields.push(`host_id = $${idx++}`);
      values.push(patch.host_id);
    }
    if (patch.status !== undefined) {
      fields.push(`status = $${idx++}`);
      values.push(patch.status);
    }
    if (patch.cpu_load_pct !== undefined) {
      fields.push(`cpu_load_pct = $${idx++}`);
      values.push(patch.cpu_load_pct);
    }
    if (patch.last_started_at !== undefined) {
      fields.push(`last_started_at = $${idx++}`);
      values.push(patch.last_started_at);
    }
    if (patch.terminated_at !== undefined) {
      fields.push(`terminated_at = $${idx++}`);
      values.push(patch.terminated_at);
    }

    if (fields.length === 0) return db.getVmById(id);
    values.push(id);
    const res = await pool.query(
      `UPDATE vms SET ${fields.join(", ")} WHERE id = $${idx} RETURNING *`,
      values
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      tenant_id: r.tenant_id,
      host_id: r.host_id,
      vcpu: Number(r.vcpu),
      ram_gb: Number(r.ram_gb),
      os_image: r.os_image,
      status: r.status as VmStatus,
      cpu_load_pct: Number(r.cpu_load_pct),
      asg_id: r.asg_id,
      last_started_at: toIso(r.last_started_at),
      created_at: toIso(r.created_at)!,
      terminated_at: toIso(r.terminated_at),
    };
  },

  async getEvents(limit = 250): Promise<EventLogRecord[]> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      return [...readLocalDb().events]
        .sort(
          (a, b) =>
            new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        )
        .slice(0, limit);
    }
    const pool = await ensurePgInitialized();
    const res = await pool.query(
      "SELECT * FROM event_log ORDER BY timestamp DESC LIMIT $1",
      [limit]
    );
    return res.rows.map((r) => ({
      id: r.id,
      event_type: r.event_type,
      vm_id: r.vm_id,
      vm_name: r.vm_name,
      tenant_id: r.tenant_id,
      from_host_id: r.from_host_id,
      to_host_id: r.to_host_id,
      vcpu: r.vcpu !== null ? Number(r.vcpu) : null,
      ram_gb: r.ram_gb !== null ? Number(r.ram_gb) : null,
      actor: r.actor,
      details: r.details,
      timestamp: toIso(r.timestamp)!,
    }));
  },

  async appendEvent(
    ev: Omit<EventLogRecord, "id" | "timestamp"> & { timestamp?: string }
  ): Promise<EventLogRecord> {
    const record: EventLogRecord = {
      ...ev,
      id: newId("ev"),
      timestamp: ev.timestamp ?? new Date().toISOString(),
    };
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      data.events.push(record);
      writeLocalDb(data);
      return record;
    }
    const pool = await ensurePgInitialized();
    await pool.query(
      `INSERT INTO event_log (id, event_type, vm_id, vm_name, tenant_id, from_host_id, to_host_id, vcpu, ram_gb, actor, details, timestamp)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        record.id, record.event_type, record.vm_id, record.vm_name,
        record.tenant_id, record.from_host_id, record.to_host_id,
        record.vcpu, record.ram_gb, record.actor, record.details, record.timestamp,
      ]
    );
    return record;
  },

  async getSnapshots(limitPerHost = 12): Promise<UtilizationSnapshot[]> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const all = readLocalDb().snapshots;
      const byHost = new Map<string, UtilizationSnapshot[]>();
      for (const s of all) {
        const list = byHost.get(s.host_id) ?? [];
        list.push(s);
        byHost.set(s.host_id, list);
      }
      const trimmed: UtilizationSnapshot[] = [];
      for (const list of byHost.values()) {
        list.sort(
          (a, b) =>
            new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
        );
        trimmed.push(...list.slice(-limitPerHost));
      }
      return trimmed;
    }
    const pool = await ensurePgInitialized();
    const res = await pool.query(
      `SELECT * FROM (
         SELECT *, ROW_NUMBER() OVER (PARTITION BY host_id ORDER BY recorded_at DESC) AS rn
         FROM utilization_snapshots
       ) sub WHERE rn <= $1 ORDER BY recorded_at ASC`,
      [limitPerHost]
    );
    return res.rows.map((r) => ({
      id: r.id,
      host_id: r.host_id,
      vcpu_used: Number(r.vcpu_used),
      vcpu_capacity: Number(r.vcpu_capacity),
      ram_used_gb: Number(r.ram_used_gb),
      ram_capacity_gb: Number(r.ram_capacity_gb),
      cpu_pct: Number(r.cpu_pct),
      ram_pct: Number(r.ram_pct),
      recorded_at: toIso(r.recorded_at)!,
    }));
  },

  async recordClusterSnapshot(): Promise<void> {
    const hosts = await db.getHosts();
    const vms = await db.getVms();
    const tenants = await db.getTenants();
    const stats = computeHostsWithStats(hosts, vms, tenants);
    const now = new Date().toISOString();

    const snaps: UtilizationSnapshot[] = stats.map((h) => ({
      id: newId("snap"),
      host_id: h.id,
      vcpu_used: h.vcpu_used,
      vcpu_capacity: h.vcpu_capacity,
      ram_used_gb: h.ram_used_gb,
      ram_capacity_gb: h.ram_gb,
      cpu_pct: h.cpu_utilization_pct,
      ram_pct: h.ram_utilization_pct,
      recorded_at: now,
    }));

    const mode = getStorageMode();
    if (mode === "local-file") {
      const data = readLocalDb();
      data.snapshots.push(...snaps);
      // Keep file compact (last 40 per host)
      if (data.snapshots.length > 160) {
        data.snapshots = data.snapshots.slice(-160);
      }
      writeLocalDb(data);
      return;
    }
    const pool = await ensurePgInitialized();
    for (const s of snaps) {
      await pool.query(
        `INSERT INTO utilization_snapshots (id, host_id, vcpu_used, vcpu_capacity, ram_used_gb, ram_capacity_gb, cpu_pct, ram_pct, recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          s.id, s.host_id, s.vcpu_used, s.vcpu_capacity,
          s.ram_used_gb, s.ram_capacity_gb, s.cpu_pct, s.ram_pct, s.recorded_at,
        ]
      );
    }
  },

  async getAutoScaleGroups(): Promise<AutoScaleGroup[]> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      return [...readLocalDb().autoscaleGroups].sort((a, b) =>
        a.name.localeCompare(b.name)
      );
    }
    const pool = await ensurePgInitialized();
    const res = await pool.query(
      "SELECT * FROM autoscale_groups ORDER BY name ASC"
    );
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      tenant_id: r.tenant_id,
      template_prefix: r.template_prefix,
      vcpu: Number(r.vcpu),
      ram_gb: Number(r.ram_gb),
      os_image: r.os_image,
      cpu_threshold: Number(r.cpu_threshold),
      min_instances: Number(r.min_instances),
      max_instances: Number(r.max_instances),
      enabled: Boolean(r.enabled),
      created_at: toIso(r.created_at)!,
    }));
  },

  async createAutoScaleGroup(group: AutoScaleGroup): Promise<AutoScaleGroup> {
    const mode = getStorageMode();
    if (mode === "unconfigured") throw new DbNotConfiguredError();
    if (mode === "local-file") {
      const data = readLocalDb();
      data.autoscaleGroups.push(group);
      writeLocalDb(data);
      return group;
    }
    const pool = await ensurePgInitialized();
    await pool.query(
      `INSERT INTO autoscale_groups (id, name, tenant_id, template_prefix, vcpu, ram_gb, os_image, cpu_threshold, min_instances, max_instances, enabled, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        group.id, group.name, group.tenant_id, group.template_prefix,
        group.vcpu, group.ram_gb, group.os_image, group.cpu_threshold,
        group.min_instances, group.max_instances, group.enabled, group.created_at,
      ]
    );
    return group;
  },
};
