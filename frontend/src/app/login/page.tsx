"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { api, ApiError } from "@/lib/api";
import type { HealthStatus } from "@/types/cmms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function LoginPage() {
  const router = useRouter();
  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthFailed, setHealthFailed] = useState(false);

  useEffect(() => {
    if (user) router.replace("/dashboard");
  }, [user, router]);

  useEffect(() => {
    api
      .health()
      .then((res) => setHealth(res))
      .catch(() => setHealthFailed(true));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#08080A] p-4">
      <div className="mb-8 flex items-center gap-3">
        <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-[#FFA23A] shadow-[0_0_30px_rgba(255,162,58,0.4)]">
          <span className="h-4 w-4 rounded-full bg-[#08080A]" />
          <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[#08080A]" />
        </span>
        <div>
          <h1 className="text-xl font-bold tracking-wider uppercase text-white">
            CORE<span className="text-[#FFA23A]">.CMMS</span>
          </h1>
          <p className="font-mono text-[11px] uppercase tracking-widest text-neutral-500">
            Asset &amp; Maintenance Control
          </p>
        </div>
      </div>

      <Card className="w-full max-w-md border-white/10">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Sign In</CardTitle>
            {health ? (
              <Badge variant={health.database === "connected" ? "success" : "warning"}>
                DB: {health.database}
              </Badge>
            ) : healthFailed ? (
              <Badge variant="danger">API Offline</Badge>
            ) : (
              <Badge variant="neutral">Checking API...</Badge>
            )}
          </div>
          <CardDescription>
            Masuk ke workspace operasional alat berat, mesin, dan work order.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300" htmlFor="email">
                Work Email
              </label>
              <Input
                id="email"
                type="email"
                required
                placeholder="admin@corecmms.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300" htmlFor="password">
                Password
              </label>
              <Input
                id="password"
                type="password"
                required
                placeholder="Minimal 8 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
              <ShieldCheck className="h-4 w-4" />
              {submitting ? "Signing in..." : "Enter Workspace"}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-neutral-400">
            Belum punya akun?{" "}
            <Link href="/register" className="font-semibold text-[#FFA23A] hover:underline">
              Daftar akun baru
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
