"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BarChart3,
  Boxes,
  Calendar,
  CalendarClock,
  ClipboardList,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  QrCode,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Role } from "@/types/cmms";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: Role[];
}

const navItems: NavItem[] = [
  { label: "Operations Workspace", href: "/dashboard", icon: LayoutGrid },
  { label: "Asset Registry & QR", href: "/assets", icon: Boxes },
  { label: "Work Orders", href: "/work-orders", icon: ClipboardList },
  { label: "Preventive Schedules", href: "/schedules", icon: CalendarClock },
  { label: "Spare Parts (T4)", href: "/spare-parts", icon: Package },
  { label: "Cost Analytics (T4)", href: "/analytics", icon: BarChart3 },
  { label: "Team & RBAC", href: "/team", icon: Users, roles: ["admin", "manager"] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrInput, setQrInput] = useState("");

  const visibleItems = navItems.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role))
  );

  const initials = (user?.full_name || "U")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const todayLabel = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });

  const handleLogout = () => {
    logout();
    router.replace("/login");
  };

  const handleQRJump = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = qrInput.trim();
    if (!cleaned) return;
    setQrOpen(false);
    setQrInput("");
    router.push(`/assets/qr/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-neutral-100">
      {/* Top Bar: Geometric Orange Brand + White Schedule Timeline Pill + User Actions */}
      <header className="sticky top-0 z-30 border-b border-white/6 bg-[#08080A]/90 backdrop-blur-md">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between gap-4 px-4 lg:px-8">
          {/* Brand Mark */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#16161A] text-neutral-300 lg:hidden cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              href="/dashboard"
              className="group flex items-center gap-2.5"
              title="CORE CMMS Workspace"
            >
              <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[#FFA23A] text-neutral-950 shadow-[0_0_24px_rgba(255,162,58,0.35)]">
                <span className="h-4 w-4 rounded-full bg-[#08080A]" />
                <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[#08080A]" />
              </span>
              <span className="hidden text-sm font-bold tracking-wider uppercase text-white sm:inline">
                CORE<span className="text-[#FFA23A]">.CMMS</span>
              </span>
            </Link>
          </div>

          {/* Signature White Pill Schedule Timeline Bar */}
          <div className="hidden flex-1 justify-center md:flex">
            <div className="flex w-full max-w-2xl items-center justify-between gap-3 rounded-full bg-white py-1.5 pr-1.5 pl-5 text-neutral-950 shadow-[0_8px_30px_rgba(0,0,0,0.45)]">
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-xs font-semibold tracking-tight text-neutral-900">
                  Shift Schedule
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-700">
                  <Calendar className="h-3 w-3 text-neutral-500" />
                  {todayLabel}
                </span>
              </div>

              {/* Electric Orange Interactive Timeline Strip */}
              <Link
                href="/schedules"
                className="flex flex-1 items-center justify-between gap-2 overflow-hidden rounded-full bg-gradient-to-r from-[#FF9F38] via-[#FFA947] to-[#FF9526] px-3.5 py-1.5 text-[11px] font-semibold text-neutral-950 transition-opacity hover:opacity-95"
              >
                <span className="truncate font-mono">08:00 PM Check</span>
                <span className="hidden rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-neutral-950 xl:inline">
                  LIVE SHIFT
                </span>
                <span className="truncate font-mono">15:00 Fleet Audit</span>
              </Link>

              <Link
                href="/schedules"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-900 transition-colors hover:bg-neutral-950 hover:text-white"
                title="Open Preventive Schedules"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {/* Right Controls: Quick QR Lookup + User Profile + Logout */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="flex h-10 items-center gap-2 rounded-full border border-white/12 bg-[#16161A] px-3.5 text-xs font-medium text-neutral-200 transition-colors hover:border-[#FFA23A]/60 hover:text-white cursor-pointer"
              title="Scan / Lookup Asset QR or Code"
            >
              <QrCode className="h-4 w-4 text-[#FFA23A]" />
              <span className="hidden sm:inline">QR Lookup</span>
            </button>

            <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-[#151518] py-1 pr-2 pl-1">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFA23A] font-mono text-xs font-bold text-neutral-950">
                {initials}
              </div>
              <div className="hidden pr-1 leading-tight sm:block">
                <p className="max-w-[110px] truncate text-xs font-semibold text-white">
                  {user?.full_name}
                </p>
                <p className="font-mono text-[10px] uppercase text-[#FFA23A]">
                  {user?.role}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white cursor-pointer"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col border-r border-white/10 bg-[#111114] p-5">
            <div className="mb-6 flex items-center justify-between">
              <span className="text-sm font-bold tracking-wider uppercase text-white">
                CORE<span className="text-[#FFA23A]">.CMMS</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-full p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1.5">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-colors",
                      active
                        ? "border border-[#FFA23A]/50 bg-[#FFA23A]/12 text-[#FFA23A]"
                        : "text-neutral-400 hover:bg-white/6 hover:text-white"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Workspace Body: Floating Left Icon Rail + Main Canvas */}
      <div className="mx-auto flex max-w-[1440px] gap-6 px-4 py-6 lg:px-8">
        {/* Signature Slim Floating Left Icon Rail */}
        <aside className="hidden shrink-0 flex-col items-center gap-3 pt-16 lg:flex">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className={cn(
                  "group relative flex h-11 w-11 items-center justify-center rounded-full border transition-all",
                  active
                    ? "border-[#FFA23A] bg-[#FFA23A]/14 text-[#FFA23A] shadow-[0_0_20px_rgba(255,162,58,0.22)]"
                    : "border-white/10 bg-[#161619] text-neutral-400 hover:border-white/25 hover:bg-[#1E1E23] hover:text-white"
                )}
              >
                <Icon className="h-4 w-4" />
                <span className="pointer-events-none absolute left-14 z-40 whitespace-nowrap rounded-full border border-white/10 bg-[#1C1C21] px-3 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </aside>

        {/* Main Content Area */}
        <main className="min-w-0 flex-1 pb-12">{children}</main>
      </div>

      {/* Quick QR / Asset Code Lookup Modal */}
      <Modal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title="Quick QR & Asset Code Lookup"
        subtitle="Masukkan Asset Code (contoh: EXC-001) atau QR Token hasil scan lapangan."
      >
        <form onSubmit={handleQRJump} className="space-y-4">
          <Input
            autoFocus
            placeholder="EXC-001 atau UUID QR token..."
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setQrOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="orange">
              <QrCode className="h-4 w-4" />
              Open Asset Profile
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
