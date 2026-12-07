"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function RegisterPage() {
  const router = useRouter();
  const { user, register } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("Heavy Maintenance");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) router.replace("/dashboard");
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register({
        full_name: fullName,
        email,
        password,
        department,
      });
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create account.");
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
          <CardTitle>Create Account</CardTitle>
          <CardDescription>
            User pertama otomatis mendapat role <strong className="text-[#FFA23A]">Admin</strong>.
            User selanjutnya default sebagai <strong>Operator</strong>.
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
              <label className="text-xs font-medium text-neutral-300" htmlFor="fullName">
                Full Name
              </label>
              <Input
                id="fullName"
                required
                placeholder="Budi Santoso"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300" htmlFor="email">
                Work Email
              </label>
              <Input
                id="email"
                type="email"
                required
                placeholder="budi@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300" htmlFor="department">
                Department / Site
              </label>
              <Input
                id="department"
                placeholder="Plant Maintenance"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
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
                minLength={8}
                placeholder="Minimal 8 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <Button type="submit" variant="orange" className="w-full" disabled={submitting}>
              <UserPlus className="h-4 w-4" />
              {submitting ? "Creating account..." : "Create Account"}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-neutral-400">
            Sudah punya akun?{" "}
            <Link href="/login" className="font-semibold text-white hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
