"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(user ? "/dashboard" : "/login");
  }, [user, loading, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#08080A]">
      <div className="text-center">
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-[#FFA23A]">
          CORE.CMMS
        </p>
        <p className="mt-2 text-sm text-neutral-400">Initializing workspace...</p>
      </div>
    </div>
  );
}
