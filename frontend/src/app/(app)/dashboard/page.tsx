"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Flame,
  Plus,
  QrCode,
  Search,
  Wrench,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/auth-context";
import type {
  Asset,
  DashboardSummary,
  User,
  WorkOrder,
  WorkOrderStatus,
} from "@/types/cmms";
import {
  assetHealthDots,
  formatCategory,
  formatDateTime,
  formatStatus,
  priorityDots,
} from "@/lib/cmms-helpers";
import { CircleActionButton, NotchedCard } from "@/components/ui/notched-card";
import { DotMeter } from "@/components/ui/dot-meter";
import { Button } from "@/components/ui/button";
import { QRModal } from "@/components/cmms/qr-modal";
import { WorkOrderModal } from "@/components/cmms/work-order-modal";
import { cn } from "@/lib/utils";

const assetFilterPills = [
  { id: "all", label: "All" },
  { id: "down", label: "Down Units", icon: Flame },
  { id: "under_maintenance", label: "Maintenance" },
  { id: "operational", label: "Operational" },
];

const woFilterPills = [
  { id: "all", label: "All" },
  { id: "critical", label: "Critical", icon: Flame },
  { id: "corrective", label: "Corrective" },
  { id: "preventive", label: "Preventive" },
  { id: "in_progress", label: "In Progress" },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [allAssets, setAllAssets] = useState<Asset[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [assetFilter, setAssetFilter] = useState("all");
  const [woFilter, setWoFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);

  const [qrAsset, setQrAsset] = useState<Asset | null>(null);
  const [woModalOpen, setWoModalOpen] = useState(false);
  const [updatingWoId, setUpdatingWoId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [sum, assetsList] = await Promise.all([
        api.dashboardSummary(),
        api.listAssets(),
      ]);
      setSummary(sum);
      setAllAssets(assetsList);

      if (user?.role === "admin" || user?.role === "manager") {
        api
          .listUsers()
          .then(setUsers)
          .catch(() => {});
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Cannot load workspace data. Check PostgreSQL connection."
      );
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleQuickStatus = async (wo: WorkOrder, status: WorkOrderStatus) => {
    setUpdatingWoId(wo.id);
    try {
      await api.updateWorkOrderStatus(wo.id, { status });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update WO status");
    } finally {
      setUpdatingWoId(null);
    }
  };

  const filteredAssets = (summary?.recent_assets || []).filter((a) => {
    if (assetFilter !== "all" && a.status !== assetFilter) return false;
    if (
      searchQuery &&
      !`${a.asset_code} ${a.name} ${a.location_name}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const filteredWOs = (summary?.active_work_orders || []).filter((wo) => {
    if (woFilter === "critical" && wo.priority !== "critical") return false;
    if (woFilter === "corrective" && wo.maintenance_type !== "corrective")
      return false;
    if (woFilter === "preventive" && wo.maintenance_type !== "preventive")
      return false;
    if (woFilter === "in_progress" && wo.status !== "in_progress") return false;
    return true;
  });

  return (
    <div className="space-y-9">
      {/* HERO HEADER + ACTION PILL + BIG KPI METRICS (Reference-Inspired Layout) */}
      <section className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="flex items-center text-3xl font-bold tracking-[0.06em] uppercase text-white sm:text-4xl">
            W
            <span className="mx-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full border-[3px] border-white sm:h-8 sm:w-8">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FFA23A]" />
            </span>
            RKSPACE
          </h1>

          <Button
            variant="primary"
            size="md"
            onClick={() => setWoModalOpen(true)}
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950/10">
              <Plus className="h-3.5 w-3.5" />
            </span>
            New Work Order
          </Button>
        </div>

        {/* Big Tabular KPI Counters with Micro Delta Pills */}
        <div className="flex flex-wrap items-center gap-7 sm:gap-10">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-4xl font-semibold tracking-tight text-white">
              {summary?.operational_assets ?? "—"}
            </span>
            <div className="flex flex-col items-start gap-1">
              <span className="rounded-full bg-[#4ADE80] px-2 py-0.5 font-mono text-[10px] font-bold text-neutral-950">
                ↑ {summary?.total_assets ?? 0} Total
              </span>
              <span className="text-xs text-neutral-400">Operational</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-mono text-4xl font-semibold tracking-tight text-white">
              {(summary?.open_work_orders ?? 0) +
                (summary?.in_progress_work_orders ?? 0)}
            </span>
            <div className="flex flex-col items-start gap-1">
              <span className="rounded-full bg-[#FFA23A] px-2 py-0.5 font-mono text-[10px] font-bold text-neutral-950">
                ● {summary?.due_pm_schedules ?? 0} PM Due
              </span>
              <span className="text-xs text-neutral-400">Active WOs</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-mono text-4xl font-semibold tracking-tight text-white">
              {summary?.down_assets ?? "—"}
            </span>
            <div className="flex flex-col items-start gap-1">
              <span className="rounded-full bg-[#FF4D4F] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                ! {summary?.critical_work_orders ?? 0} Crit
              </span>
              <span className="text-xs text-neutral-400">Units Down</span>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="flex items-center justify-between gap-4 rounded-[20px] border border-rose-500/30 bg-rose-500/10 px-5 py-3.5 text-sm text-rose-200">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
            {error}
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            Retry
          </Button>
        </div>
      )}

      {/* SECTION 1: FLEET ASSETS (Notched Cards Grid) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#FFA23A]/40 bg-[#151518] px-4 py-1.5 text-sm font-medium text-white">
            <span>Fleet Assets</span>
            <span className="font-mono font-bold text-[#FFA23A]">
              {filteredAssets.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showSearch && (
              <input
                type="text"
                placeholder="Search code or unit..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 w-44 rounded-full border border-white/15 bg-[#151518] px-3.5 text-xs text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
              />
            )}
            <button
              type="button"
              onClick={() => setShowSearch((s) => !s)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-[#151518] text-neutral-300 hover:border-white/25 hover:text-white cursor-pointer"
              aria-label="Toggle search"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            {assetFilterPills.map((pill) => {
              const active = assetFilter === pill.id;
              const Icon = pill.icon;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setAssetFilter(pill.id)}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-medium transition-all cursor-pointer",
                    active
                      ? "bg-white text-neutral-950 font-semibold"
                      : "border border-white/12 bg-[#121215] text-neutral-300 hover:border-white/25 hover:text-white"
                  )}
                >
                  {Icon && <Icon className="h-3.5 w-3.5 text-[#FFA23A]" />}
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-[24px] border border-white/8 bg-[#151518]"
              />
            ))}
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-white/12 bg-[#121215] p-10 text-center">
            <p className="text-sm text-neutral-400">
              Belum ada aset pada filter ini. Tambahkan aset baru di{" "}
              <Link href="/assets" className="text-[#FFA23A] underline">
                Asset Registry
              </Link>{" "}
              atau jalankan <code className="text-white">go run ./cmd/seed</code>.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {filteredAssets.slice(0, 4).map((asset) => (
              <NotchedCard
                key={asset.id}
                actions={
                  <>
                    <CircleActionButton
                      title="Show QR Tag"
                      onClick={() => setQrAsset(asset)}
                    >
                      <QrCode className="h-4 w-4 text-[#FFA23A]" />
                    </CircleActionButton>
                    <Link href={`/assets/${asset.id}`} title="Inspect Asset">
                      <CircleActionButton>
                        <ArrowUpRight className="h-4 w-4" />
                      </CircleActionButton>
                    </Link>
                  </>
                }
              >
                <div className="flex h-full flex-col justify-between gap-5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/6 font-mono text-[11px] font-bold text-[#FFA23A]">
                        {asset.asset_code.slice(0, 3)}
                      </span>
                      <span className="font-mono text-xs text-neutral-400">
                        {asset.asset_code}
                      </span>
                    </div>

                    <h3 className="mt-4 pr-10 text-base font-semibold tracking-tight text-white">
                      {asset.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-neutral-400">
                      {asset.manufacturer || "Industrial"} {asset.model} •{" "}
                      {asset.location_name || "No Site"}
                    </p>
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-2">
                    <div className="space-y-1.5">
                      <span className="block text-[10px] uppercase tracking-wider text-neutral-500">
                        Telemetry
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-[11px] text-neutral-300">
                          {formatCategory(asset.category)}
                        </span>
                        <span className="rounded-full bg-white/8 px-2.5 py-0.5 font-mono text-[11px] text-neutral-300">
                          {asset.current_meter.toLocaleString()} {asset.meter_unit}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={cn(
                          "text-[11px] font-medium",
                          asset.status === "down"
                            ? "text-[#FF5A5F]"
                            : asset.status === "under_maintenance"
                            ? "text-[#FFA23A]"
                            : "text-[#4ADE80]"
                        )}
                      >
                        {formatStatus(asset.status)}
                      </span>
                      <DotMeter
                        level={assetHealthDots(asset.status, asset.criticality)}
                      />
                    </div>
                  </div>
                </div>
              </NotchedCard>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: ACTIVE WORK ORDERS (Featured Electric Orange Card + Inline Status) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#FFA23A]/40 bg-[#151518] px-4 py-1.5 text-sm font-medium text-white">
            <span>Active Work Orders</span>
            <span className="font-mono font-bold text-[#FFA23A]">
              {filteredWOs.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {woFilterPills.map((pill) => {
              const active = woFilter === pill.id;
              const Icon = pill.icon;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setWoFilter(pill.id)}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-medium transition-all cursor-pointer",
                    active
                      ? "bg-white text-neutral-950 font-semibold"
                      : "border border-white/12 bg-[#121215] text-neutral-300 hover:border-white/25 hover:text-white"
                  )}
                >
                  {Icon && <Icon className="h-3.5 w-3.5 text-[#FFA23A]" />}
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-56 animate-pulse rounded-[24px] border border-white/8 bg-[#151518]"
              />
            ))}
          </div>
        ) : filteredWOs.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-white/12 bg-[#121215] p-10 text-center">
            <p className="text-sm text-neutral-400">
              Tidak ada Work Order aktif untuk filter ini.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {filteredWOs.slice(0, 4).map((wo, idx) => {
              const isFeatured =
                idx === 0 && wo.status !== "completed" && wo.status !== "cancelled";
              return (
                <NotchedCard
                  key={wo.id}
                  featured={isFeatured}
                  actions={
                    <Link href={`/work-orders?open=${wo.id}`} title="Open Work Order">
                      <CircleActionButton active={isFeatured}>
                        <ArrowUpRight className="h-4 w-4" />
                      </CircleActionButton>
                    </Link>
                  }
                >
                  <div className="flex h-full flex-col justify-between gap-5">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "flex h-9 w-9 items-center justify-center rounded-full font-mono text-xs font-bold",
                            isFeatured
                              ? "bg-neutral-950 text-[#FFA23A]"
                              : "bg-white/10 text-white"
                          )}
                        >
                          <Wrench className="h-4 w-4" />
                        </span>
                        <span
                          className={cn(
                            "font-mono text-xs font-semibold",
                            isFeatured ? "text-neutral-950/75" : "text-[#FFA23A]"
                          )}
                        >
                          {wo.wo_number}
                        </span>
                      </div>

                      <h3
                        className={cn(
                          "mt-4 line-clamp-2 pr-8 text-base font-semibold tracking-tight",
                          isFeatured ? "text-neutral-950" : "text-white"
                        )}
                      >
                        {wo.title}
                      </h3>

                      <p
                        className={cn(
                          "mt-1.5 flex items-center gap-1.5 text-xs",
                          isFeatured ? "text-neutral-950/75" : "text-neutral-400"
                        )}
                      >
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {wo.asset_code} • {formatDateTime(wo.scheduled_date || wo.reported_at)}
                        </span>
                      </p>
                    </div>

                    <div className="space-y-2.5 pt-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span
                          className={cn(
                            "uppercase tracking-wider font-medium",
                            isFeatured ? "text-neutral-950/65" : "text-neutral-500"
                          )}
                        >
                          {wo.maintenance_type} • {wo.priority}
                        </span>
                        <DotMeter
                          level={priorityDots(wo.priority)}
                          inverted={isFeatured}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={wo.status}
                          disabled={updatingWoId === wo.id}
                          onChange={(e) =>
                            void handleQuickStatus(
                              wo,
                              e.target.value as WorkOrderStatus
                            )
                          }
                          className={cn(
                            "h-8 flex-1 rounded-full px-3 text-xs font-medium focus:outline-none cursor-pointer",
                            isFeatured
                              ? "border border-neutral-950/20 bg-neutral-950/12 text-neutral-950"
                              : "border border-white/12 bg-[#0D0D10] text-neutral-200"
                          )}
                        >
                          <option value="open" className="bg-[#141417] text-white">
                            Open
                          </option>
                          <option value="assigned" className="bg-[#141417] text-white">
                            Assigned
                          </option>
                          <option value="in_progress" className="bg-[#141417] text-white">
                            In Progress
                          </option>
                          <option value="on_hold" className="bg-[#141417] text-white">
                            On Hold
                          </option>
                          <option value="completed" className="bg-[#141417] text-white">
                            Completed
                          </option>
                        </select>
                      </div>
                    </div>
                  </div>
                </NotchedCard>
              );
            })}
          </div>
        )}
      </section>

      {/* Modals */}
      <QRModal asset={qrAsset} onClose={() => setQrAsset(null)} />
      <WorkOrderModal
        open={woModalOpen}
        onClose={() => setWoModalOpen(false)}
        assets={allAssets}
        users={users}
        onCreated={() => void loadData()}
      />
    </div>
  );
}
