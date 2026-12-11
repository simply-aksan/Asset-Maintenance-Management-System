"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BarChart3,
  Boxes,
  Calendar,
  CalendarClock,
  ClipboardList,
  Command,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  QrCode,
  Search,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { api } from "@/lib/api";
import { prefetchQuery, useCachedQuery } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { LatencyPill } from "@/components/ui/latency-pill";
import type { Role } from "@/types/cmms";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: Role[];
  prefetch?: () => void;
}

const navItems: NavItem[] = [
  {
    label: "Operations Workspace",
    href: "/dashboard",
    icon: LayoutGrid,
    prefetch: () => void prefetchQuery("dashboard:summary", () => api.dashboardSummary()),
  },
  {
    label: "Asset Registry & QR",
    href: "/assets",
    icon: Boxes,
    prefetch: () => {
      void prefetchQuery("assets:list", () => api.listAssets());
      void prefetchQuery("locations:list", () => api.listLocations());
    },
  },
  {
    label: "Work Orders",
    href: "/work-orders",
    icon: ClipboardList,
    prefetch: () => {
      void prefetchQuery("work-orders:list", () => api.listWorkOrders());
      void prefetchQuery("spare-parts:list", () => api.listSpareParts());
    },
  },
  {
    label: "Preventive Schedules",
    href: "/schedules",
    icon: CalendarClock,
    prefetch: () => void prefetchQuery("schedules:list", () => api.listSchedules()),
  },
  {
    label: "Spare Parts Inventory",
    href: "/spare-parts",
    icon: Package,
    prefetch: () => {
      void prefetchQuery("spare-parts:list", () => api.listSpareParts());
      void prefetchQuery("spare-parts:transactions", () => api.listPartTransactions());
    },
  },
  {
    label: "Cost Analytics",
    href: "/analytics",
    icon: BarChart3,
    prefetch: () => void prefetchQuery("analytics:overview", () => api.getAnalyticsOverview()),
  },
  {
    label: "Team & RBAC",
    href: "/team",
    icon: Users,
    roles: ["admin", "manager"],
    prefetch: () => void prefetchQuery("users:list", () => api.listUsers()),
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Live cached workspace data powering the Top White Schedule Timeline Pill & Ctrl+K Palette
  const { data: summary } = useCachedQuery("dashboard:summary", () =>
    api.dashboardSummary()
  );
  const { data: cachedAssets } = useCachedQuery("assets:list", () =>
    api.listAssets()
  );
  const { data: cachedWOs } = useCachedQuery("work-orders:list", () =>
    api.listWorkOrders()
  );

  // Global Ctrl+K / Cmd+K shortcut for instant zero-delay command & QR jump
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  const nextSchedule = summary?.upcoming_schedules?.[0];
  const activeCount =
    (summary?.open_work_orders ?? 0) + (summary?.in_progress_work_orders ?? 0);

  const paletteMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedAssets = (cachedAssets || [])
      .filter(
        (a) =>
          !q ||
          `${a.asset_code} ${a.name} ${a.qr_token} ${a.location_name}`
            .toLowerCase()
            .includes(q)
      )
      .slice(0, 5);
    const matchedWOs = (cachedWOs || [])
      .filter(
        (w) =>
          !q ||
          `${w.wo_number} ${w.title} ${w.asset_code}`
            .toLowerCase()
            .includes(q)
      )
      .slice(0, 4);
    return { matchedAssets, matchedWOs };
  }, [query, cachedAssets, cachedWOs]);

  const handleLogout = () => {
    logout();
    router.replace("/login");
  };

  const handleDirectQRSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) return;
    setPaletteOpen(false);
    setQuery("");
    router.push(`/assets/qr/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-neutral-100">
      {/* Top Bar: Geometric Orange Brand + Live White Schedule Pill + Quick Command/QR */}
      <header className="sticky top-0 z-30 border-b border-white/[0.05] bg-[#08080A]/90 backdrop-blur-md">
        <div className="mx-auto flex h-20 max-w-[1440px] items-center justify-between gap-4 px-4 lg:px-8">
          {/* Brand Mark */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#151519] text-neutral-300 lg:hidden cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              href="/dashboard"
              className="group flex items-center gap-2.5"
              title="CORE CMMS Workspace"
            >
              <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[#FFA23A] shadow-[0_0_24px_rgba(255,162,58,0.3)] transition-transform duration-150 group-hover:scale-105">
                <span className="h-4 w-4 rounded-full bg-[#08080A]" />
                <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[#08080A]" />
              </span>
              <span className="hidden font-display text-sm font-bold tracking-[0.14em] uppercase text-white sm:inline">
                CORE<span className="text-[#FFA23A]">.CMMS</span>
              </span>
            </Link>
          </div>

          {/* Live Dynamic White Pill Schedule Timeline Bar */}
          <div className="hidden flex-1 justify-center md:flex">
            <div className="flex w-full max-w-[660px] items-center justify-between gap-2.5 rounded-full bg-white py-1.5 pr-1.5 pl-4 text-neutral-950 shadow-[0_12px_36px_rgba(0,0,0,0.48)]">
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-display text-[13px] font-semibold tracking-[-0.01em] text-neutral-950">
                  Shift
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200/90 bg-neutral-100/80 px-2.5 py-1 text-[11px] font-medium text-neutral-600">
                  <Calendar className="h-3 w-3 text-neutral-500" />
                  {todayLabel}
                </span>
              </div>

              <Link
                href="/schedules"
                onMouseEnter={() =>
                  void prefetchQuery("schedules:list", () => api.listSchedules())
                }
                className="group flex min-w-0 flex-1 items-center justify-between gap-2.5 rounded-full bg-gradient-to-r from-[#FF9F38] via-[#FFA845] to-[#FF9220] py-1 pr-1.5 pl-1.5 text-neutral-950 transition-all hover:brightness-[1.03]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 rounded-full bg-neutral-950 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight text-[#FFA23A]">
                    {nextSchedule ? nextSchedule.asset_code : "PM"}
                  </span>
                  <span className="truncate text-[12px] font-semibold tracking-[-0.01em] text-neutral-950">
                    {nextSchedule
                      ? nextSchedule.title
                      : "All preventive schedules on track"}
                  </span>
                </div>
                <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-neutral-900 shadow-2xs xl:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF8C1A]" />
                  {summary
                    ? `${summary.due_pm_schedules} due · ${activeCount} open`
                    : "Live"}
                </span>
              </Link>

              <Link
                href="/schedules"
                onMouseEnter={() =>
                  void prefetchQuery("schedules:list", () => api.listSchedules())
                }
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-900 transition-colors hover:bg-neutral-950 hover:text-white"
                title="Open Preventive Schedules"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Right Controls: Quick Ctrl+K / QR Jump + User Profile */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-10 items-center gap-2 rounded-full border border-white/10 bg-[#141418] px-3.5 text-xs font-medium text-neutral-300 transition-colors hover:border-[#FFA23A]/50 hover:text-white cursor-pointer"
              title="Quick Search & QR Lookup (Ctrl+K)"
            >
              <QrCode className="h-4 w-4 text-[#FFA23A]" />
              <span className="hidden sm:inline">Quick Jump</span>
              <kbd className="hidden items-center gap-0.5 rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400 lg:inline-flex">
                <Command className="h-2.5 w-2.5" />K
              </kbd>
            </button>

            <div className="flex items-center gap-2.5 rounded-full border border-white/[0.08] bg-[#141417] py-1 pr-2 pl-1">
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
      <div className="mx-auto flex max-w-[1440px] gap-6 px-4 py-7 lg:px-8">
        <aside className="hidden shrink-0 flex-col items-center gap-3 pt-14 lg:flex">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                onMouseEnter={() => item.prefetch?.()}
                onFocus={() => item.prefetch?.()}
                className={cn(
                  "group relative flex h-11 w-11 items-center justify-center rounded-full border transition-all duration-150",
                  active
                    ? "border-[#FFA23A] bg-[#FFA23A]/12 text-[#FFA23A] shadow-[0_0_22px_rgba(255,162,58,0.22)]"
                    : "border-white/[0.08] bg-[#141417] text-neutral-400 hover:border-white/25 hover:bg-[#1B1B20] hover:text-white"
                )}
              >
                <Icon className="h-4 w-4" />
                <span className="pointer-events-none absolute left-14 z-40 whitespace-nowrap rounded-full border border-white/10 bg-[#1A1A20] px-3 py-1 text-xs font-medium text-white opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </aside>

        <main className="min-w-0 flex-1 pb-16">{children}</main>
      </div>

      {/* Subtle Toggleable Dev Latency Telemetry Pill */}
      <LatencyPill />

      {/* Instant Ctrl+K Command & QR Lookup Palette */}
      <Modal
        open={paletteOpen}
        onClose={() => {
          setPaletteOpen(false);
          setQuery("");
        }}
        title="Quick Jump & QR Lookup"
        subtitle="Cari aset, work order, atau tekan Enter untuk langsung buka QR token / asset code."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleDirectQRSubmit} className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-500" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik EXC-001, WO-2026-0001, nama unit, atau QR UUID..."
              className="h-11 w-full rounded-2xl border border-white/12 bg-[#0C0C0F] pr-4 pl-10 text-sm text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
            />
          </div>

          {paletteMatches.matchedAssets.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-1 font-mono text-[10px] uppercase tracking-widest text-neutral-500">
                Fleet Assets (Instant Cache)
              </p>
              {paletteMatches.matchedAssets.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setPaletteOpen(false);
                    setQuery("");
                    router.push(`/assets/${a.id}`);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-white/[0.05] bg-[#101014] px-3.5 py-2.5 text-left text-xs transition-colors hover:border-[#FFA23A]/40 hover:bg-[#17171D] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="rounded-full bg-[#FFA23A]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-[#FFA23A]">
                      {a.asset_code}
                    </span>
                    <span className="font-medium text-white">{a.name}</span>
                  </span>
                  <span className="text-[11px] text-neutral-500">
                    {a.location_name || "No site"}
                  </span>
                </button>
              ))}
            </div>
          )}

          {paletteMatches.matchedWOs.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-1 font-mono text-[10px] uppercase tracking-widest text-neutral-500">
                Work Orders
              </p>
              {paletteMatches.matchedWOs.map((wo) => (
                <button
                  key={wo.id}
                  type="button"
                  onClick={() => {
                    setPaletteOpen(false);
                    setQuery("");
                    router.push(`/work-orders?open=${wo.id}`);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-white/[0.05] bg-[#101014] px-3.5 py-2.5 text-left text-xs transition-colors hover:border-[#FFA23A]/40 hover:bg-[#17171D] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Wrench className="h-3.5 w-3.5 shrink-0 text-[#FFA23A]" />
                    <span className="font-mono text-[#FFA23A]">{wo.wo_number}</span>
                    <span className="truncate text-white">{wo.title}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] uppercase text-neutral-500">
                    {wo.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}
