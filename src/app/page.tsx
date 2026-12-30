"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import AuthScreen from "@/components/AuthScreen";
import NimbusConsole from "@/components/NimbusConsole";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "tenant";
  department: string;
}

export default function HomePage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        setUser(data.user || null);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setChecking(false);
      });
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 gap-2 text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        <span className="text-sm font-medium">Starting NimbusLab…</span>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  return <NimbusConsole user={user} onLogout={handleLogout} />;
}
