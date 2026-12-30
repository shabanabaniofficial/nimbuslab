"use client";

import { useState } from "react";
import {
  Cloud,
  Server,
  ShieldCheck,
  ReceiptIndianRupee,
  Zap,
  ArrowRight,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "tenant";
  department: string;
}

const DEMO_ACCOUNTS = [
  {
    label: "Admin (Full Cluster)",
    email: "admin@nimbuslab.edu",
    password: "Admin@123",
    badge: "ADMIN",
    color: "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100",
  },
  {
    label: "CSE Python Lab",
    email: "cse-lab1@abes.edu",
    password: "Tenant@123",
    badge: "TENANT",
    color: "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100",
  },
  {
    label: "AIML Project Group",
    email: "aiml-team@abes.edu",
    password: "Tenant@123",
    badge: "TENANT",
    color: "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100",
  },
  {
    label: "Data Science Club",
    email: "ds-club@abes.edu",
    password: "Tenant@123",
    badge: "TENANT",
    color: "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100",
  },
];

export default function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (user: AuthUser) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitAuth(payloadEmail: string, payloadPassword: string, isRegister = false) {
    setLoading(true);
    setError(null);
    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const body = isRegister
        ? {
            name: name.trim(),
            department: department.trim() || "Student Group",
            email: payloadEmail,
            password: payloadPassword,
          }
        : { email: payloadEmail, password: payloadPassword };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 flex items-center justify-center p-4 lg:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden shadow-2xl border border-slate-700/60 bg-white">
        {/* Left Brand Panel */}
        <div className="lg:col-span-6 bg-gradient-to-br from-blue-700 via-blue-800 to-slate-900 text-white p-8 lg:p-10 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 bg-white/10 border border-white/20 rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide mb-6">
              <Cloud className="w-4 h-4 text-sky-300" />
              <span>ABES CLOUD HACKATHON 2026 · PROBLEM 1</span>
            </div>
            <h1 className="text-3xl lg:text-4xl font-bold tracking-tight">
              NimbusLab
            </h1>
            <p className="text-blue-100 mt-2 text-base font-medium">
              Mini IaaS Cloud Console for Labs & Project Groups
            </p>
            <p className="text-blue-200/80 mt-4 text-sm leading-relaxed">
              Provision virtual machines on a simulated pool of 4 physical servers
              (16 cores, 32 GB RAM each, 1.5× CPU overcommit), switch between
              Best-Fit & First-Fit placement, live-migrate VMs, and meter every
              rupee strictly from Running intervals in the event log.
            </p>

            <div className="grid grid-cols-2 gap-3 mt-8">
              {[
                { icon: Server, title: "4 Physical Hosts", sub: "96 vCPU · 128 GB RAM" },
                { icon: ShieldCheck, title: "Tenant Isolation", sub: "Role-scoped access" },
                { icon: ReceiptIndianRupee, title: "Event Metering", sub: "₹3/vCPU·hr · ₹0.50/GB·hr" },
                { icon: Zap, title: "Elasticity & Green", sub: "Auto-scale & consolidate" },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl bg-white/10 border border-white/15 p-3.5"
                >
                  <item.icon className="w-4 h-4 text-sky-300 mb-2" />
                  <div className="text-sm font-semibold">{item.title}</div>
                  <div className="text-xs text-blue-200/80 mt-0.5">{item.sub}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/15 text-xs text-blue-200/75 flex items-center justify-between">
            <span>Fundamental Cloud Computing (25VA302)</span>
            <span>Zero-Cost Cloud Stack</span>
          </div>
        </div>

        {/* Right Auth Panel */}
        <div className="lg:col-span-6 p-8 lg:p-10 bg-white flex flex-col justify-center">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                {mode === "login" ? "Sign in to Console" : "Create Tenant Account"}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {mode === "login"
                  ? "Use your account or a one-click demo login below."
                  : "Register an isolated tenant workspace for your class or team."}
              </p>
            </div>
          </div>

          {/* Toggle tabs */}
          <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => { setMode("login"); setError(null); }}
              className={`py-2 text-sm font-semibold rounded-md transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode("register"); setError(null); }}
              className={`py-2 text-sm font-semibold rounded-md transition ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Register Tenant
            </button>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitAuth(email, password, mode === "register");
            }}
            className="space-y-4"
          >
            {mode === "register" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tenant / Team Name
                  </label>
                  <input
                    required
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. CSE Section 2"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Department / Section
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. CSE AIML"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@abes.edu"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password
              </label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "Minimum 6 characters" : "Enter password"}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold py-2.5 px-4 rounded-lg text-sm flex items-center justify-center gap-2 transition shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Authenticating…</span>
                </>
              ) : (
                <>
                  <span>{mode === "login" ? "Sign in to NimbusLab" : "Create Tenant & Enter"}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {mode === "login" && (
            <div className="mt-6 pt-5 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2.5">
                Quick Demo Access (for evaluators)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setEmail(acct.email);
                      setPassword(acct.password);
                      submitAuth(acct.email, acct.password, false);
                    }}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-left transition ${acct.color}`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{acct.label}</div>
                      <div className="text-[11px] opacity-80 truncate">{acct.email}</div>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/70 ml-2 shrink-0">
                      {acct.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
