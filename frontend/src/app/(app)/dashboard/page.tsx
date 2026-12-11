"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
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
import { useToast } from "@/context/toast-context";
import {
  invalidateCache,
  mutateCache,
  prefetchQuery,
  useCachedQuery,
} from "@/lib/store";
import type {
  Asset,
  DashboardSummary,
  WorkOrder,
  WorkOrderStatus,
} from "@/types/cmms";
import {
  assetHealthDots,
  formatDateTime,
  formatStatus,
  priorityDots,
} from "@/lib/cmms-helpers";
import { CircleActionButton, NotchedCard } from "@/components/ui/notched-card";
import { DotMeter } from "@/components/ui/dot-meter";
import { PillSelect, type PillOption } from "@/components/ui/pill-select";
import { Button } from "@/components/ui/button";
import { AssetEmblem, shortCategoryLabel } from "@/components/cmms/asset-emblem";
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

const woStatusOptions: PillOption<WorkOrderStatus>[] = [
  { value: "open", label: "Open" },
  { value: "assigned", label: "Assigned" },
  { value: "in_progress", label: "In Progress" },
  { value: "on_hold", label: "On Hold" },
  { value: "completed", label: "Completed" },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const canManage = user?.role === "admin" || user?.role === "manager";

  const { data: summary, isLoading } = useCachedQuery("dashboard:summary", () =>
    api.dashboardSummary()
  );
  const { data: allAssets } = useCachedQuery("assets:list", () =>
    api.listAssets()
  );
  const { data: users } = useCachedQuery(
    canManage ? "users:list" : null,
    () => api.listUsers(),
    { enabled: canManage }
  );

  const [assetFilter, setAssetFilter] = useState("all");
  const [woFilter, setWoFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);
  const [woModalOpen, setWoModalOpen] = useState(false);

  const handleQuickStatus = async (wo: WorkOrder, status: WorkOrderStatus) => {
    const rollbackDash = mutateCache<DashboardSummary>(
      "dashboard:summary",
      (prev) => ({
        ...prev,
        active_work_orders: prev.active_work_orders.map((item) =>
          item.id === wo.id ? { ...item, status } : item
        ),
      })
    );
    const rollbackWOs = mutateCache<WorkOrder[]>("work-orders:list", (prev) =>
      prev.map((item) => (item.id === wo.id ? { ...item, status } : item))
    );

    try {
      await api.updateWorkOrderStatus(wo.id, { status });
      invalidateCache(["dashboard:", "work-orders:", "assets:", "analytics:"]);
      toast({
        tone: "success",
        title: `${wo.wo_number} → ${formatStatus(status)}`,
        description: wo.title,
      });
    } catch (err) {
      rollbackDash();
      rollbackWOs();
      toast({
        tone: "error",
        title: "Failed to update status",
        description: err instanceof ApiError ? err.message : "Reverted change",
      });
    }
  };

  const filteredAssets = useMemo(() => {
    const list = summary?.recent_assets || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((a) => {
      if (assetFilter !== "all" && a.status !== assetFilter) return false;
      if (
        q &&
        !`${a.asset_code} ${a.name} ${a.location_name}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [summary?.recent_assets, assetFilter, searchQuery]);

  const filteredWOs = useMemo(() => {
    const list = summary?.active_work_orders || [];
    return list.filter((wo) => {
      if (woFilter === "critical" && wo.priority !== "critical") return false;
      if (woFilter === "corrective" && wo.maintenance_type !== "corrective")
        return false;
      if (woFilter === "preventive" && wo.maintenance_type !== "preventive")
        return false;
      if (woFilter === "in_progress" && wo.status !== "in_progress") return false;
      return true;
    });
  }, [summary?.active_work_orders, woFilter]);

  const activeWOCount =
    (summary?.open_work_orders ?? 0) + (summary?.in_progress_work_orders ?? 0);

  return (
    <div className="space-y-10">
      {/* HERO HEADER + ACTION PILL + REFINED INSTRUMENT KPI STRIP */}
      <section className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="font-display flex items-center text-[32px] font-bold tracking-[0.04em] uppercase text-white sm:text-[38px]">
            W
            <span className="mx-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full border-[2.5px] border-white sm:h-8 sm:w-8">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FFA23A]" />
            </span>
            RKSPACE
          </h1>

          <Button
            variant="primary"
            size="md"
            onClick={() => setWoModalOpen(true)}
            className="h-10 px-4 text-[13px]"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950/10">
              <Plus className="h-3.5 w-3.5" />
            </span>
            New Work Order
          </Button>
        </div>

        {/* Sculptural Display KPI Strip with Restrained Micro-Pills */}
        <div className="flex flex-wrap items-center gap-6 sm:gap-8">
          <div className="flex items-end gap-2.5">
            <span className="font-display text-[42px] leading-[0.9] font-medium tracking-[-0.04em] tabular-nums text-white">
              {summary?.operational_assets ?? "—"}
            </span>
            <div className="flex flex-col items-start gap-1 pb-0.5">
              <span className="inline-flex h-[18px] items-center rounded-full bg-[#4ADE80]/18 px-2 text-[10px] font-semibold tracking-tight text-[#6EE798]">
                of {summary?.total_assets ?? 0}
              </span>
              <span className="text-[12px] leading-none font-medium text-zinc-400">
                Operational
              </span>
            </div>
          </div>

          <span className="hidden h-9 w-px bg-white/[0.08] sm:block" />

          <div className="flex items-end gap-2.5">
            <span className="font-display text-[42px] leading-[0.9] font-medium tracking-[-0.04em] tabular-nums text-white">
              {summary ? activeWOCount : "—"}
            </span>
            <div className="flex flex-col items-start gap-1 pb-0.5">
              <span className="inline-flex h-[18px] items-center rounded-full bg-[#FFA23A]/18 px-2 text-[10px] font-semibold tracking-tight text-[#FFB866]">
                {summary?.due_pm_schedules ?? 0} due
              </span>
              <span className="text-[12px] leading-none font-medium text-zinc-400">
                Active WOs
              </span>
            </div>
          </div>

          <span className="hidden h-9 w-px bg-white/[0.08] sm:block" />

          <div className="flex items-end gap-2.5">
            <span className="font-display text-[42px] leading-[0.9] font-medium tracking-[-0.04em] tabular-nums text-white">
              {summary?.down_assets ?? "—"}
            </span>
            <div className="flex flex-col items-start gap-1 pb-0.5">
              <span className="inline-flex h-[18px] items-center rounded-full bg-[#FF4D4F]/20 px-2 text-[10px] font-semibold tracking-tight text-[#FF787A]">
                {summary?.critical_work_orders ?? 0} crit
              </span>
              <span className="text-[12px] leading-none font-medium text-zinc-400">
                Units Down
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1: FLEET ASSETS */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#FFA23A]/35 bg-[#141417] px-4 py-1.5 text-[13px] font-medium text-white">
            <span className="font-display">Fleet Assets</span>
            <span className="font-mono text-xs font-semibold text-[#FFA23A]">
              {filteredAssets.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showSearch && (
              <input
                type="text"
                autoFocus
                placeholder="Filter unit..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 w-40 rounded-full border border-white/15 bg-[#141417] px-3.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#FFA23A] focus:outline-none"
              />
            )}
            <button
              type="button"
              onClick={() => setShowSearch((s) => !s)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#141417] text-zinc-300 transition-colors hover:border-white/25 hover:text-white cursor-pointer"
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
                    "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-medium transition-all duration-150 cursor-pointer",
                    active
                      ? "bg-white font-semibold text-neutral-950"
                      : "border border-white/10 bg-[#111114] text-zinc-400 hover:border-white/20 hover:text-white"
                  )}
                >
                  {Icon && <Icon className="h-3.5 w-3.5 text-[#FFA23A]" />}
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {isLoading && !summary ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-[24px] border border-white/[0.06] bg-[#141417]"
              />
            ))}
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-white/10 bg-[#111114] p-10 text-center text-sm text-zinc-500">
            Tidak ada aset pada filter ini.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {filteredAssets.slice(0, 4).map((asset) => (
              <NotchedCard
                key={asset.id}
                onMouseEnter={() =>
                  void prefetchQuery(`asset:history:${asset.id}`, () =>
                    api.getAssetHistory(asset.id)
                  )
                }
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
                <div className="flex h-full flex-col justify-between gap-6">
                  {/* Zone 1: Emblem + Single Clean Code Tag */}
                  <div>
                    <div className="flex items-center gap-3">
                      <AssetEmblem
                        category={asset.category}
                        status={asset.status}
                      />
                      <span className="rounded-md bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] font-medium tracking-tight text-zinc-300">
                        {asset.asset_code}
                      </span>
                    </div>

                    {/* Zone 2: Display Title + Clean Single-Font Site Subtitle */}
                    <h3 className="font-display mt-4 pr-14 text-[17px] leading-[1.25] font-semibold tracking-[-0.02em] text-white">
                      {asset.name}
                    </h3>
                    <p className="mt-1 truncate text-[12px] text-zinc-400">
                      {asset.location_name || "Unassigned Site"}
                    </p>
                  </div>

                  {/* Zone 3: Structured Micro-Labeled Footer */}
                  <div className="flex items-end justify-between gap-3 border-t border-white/[0.06] pt-3.5">
                    <div className="min-w-0 space-y-1.5">
                      <span className="block text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                        Spec &amp; Meter
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                          {shortCategoryLabel(asset.category)}
                        </span>
                        <span className="rounded-full bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                          {asset.current_meter.toLocaleString()}
                          {asset.meter_unit === "hours" ? "h" : ` ${asset.meter_unit}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span
                        className={cn(
                          "text-[11px] font-semibold tracking-tight",
                          asset.status === "down"
                            ? "text-[#FF6B6B]"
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

      {/* SECTION 2: ACTIVE WORK ORDERS */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#FFA23A]/35 bg-[#141417] px-4 py-1.5 text-[13px] font-medium text-white">
            <span className="font-display">Active Work Orders</span>
            <span className="font-mono text-xs font-semibold text-[#FFA23A]">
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
                    "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-medium transition-all duration-150 cursor-pointer",
                    active
                      ? "bg-white font-semibold text-neutral-950"
                      : "border border-white/10 bg-[#111114] text-zinc-400 hover:border-white/20 hover:text-white"
                  )}
                >
                  {Icon && <Icon className="h-3.5 w-3.5 text-[#FFA23A]" />}
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {isLoading && !summary ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-[24px] border border-white/[0.06] bg-[#141417]"
              />
            ))}
          </div>
        ) : filteredWOs.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-white/10 bg-[#111114] p-10 text-center text-sm text-zinc-500">
            Tidak ada Work Order aktif untuk filter ini.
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
                  onMouseEnter={() =>
                    void prefetchQuery(`wo:detail:${wo.id}`, () =>
                      api.getWorkOrder(wo.id)
                    )
                  }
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
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "flex h-9 w-9 items-center justify-center rounded-2xl",
                            isFeatured
                              ? "bg-neutral-950 text-[#FFA23A]"
                              : "border border-white/[0.08] bg-[#1C1C22] text-[#FFA23A]"
                          )}
                        >
                          <Wrench className="h-4 w-4" />
                        </span>
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold tracking-tight",
                            isFeatured
                              ? "bg-neutral-950/12 text-neutral-950"
                              : "bg-white/[0.05] text-zinc-300"
                          )}
                        >
                          {wo.wo_number}
                        </span>
                      </div>

                      <h3
                        className={cn(
                          "font-display mt-4 line-clamp-2 pr-10 text-[16px] leading-[1.3] font-semibold tracking-[-0.015em]",
                          isFeatured ? "text-neutral-950" : "text-white"
                        )}
                      >
                        {wo.title}
                      </h3>

                      <p
                        className={cn(
                          "mt-1.5 flex items-center gap-1.5 text-[12px]",
                          isFeatured ? "text-neutral-950/75" : "text-zinc-400"
                        )}
                      >
                        <Clock className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        <span className="truncate">
                          {wo.asset_name} ·{" "}
                          {formatDateTime(wo.scheduled_date || wo.reported_at)}
                        </span>
                      </p>
                    </div>

                    <div className="space-y-2.5 border-t border-current/10 pt-3.5">
                      <div className="flex items-center justify-between">
                        <span
                          className={cn(
                            "text-[10px] font-semibold uppercase tracking-[0.08em]",
                            isFeatured ? "text-neutral-950/65" : "text-zinc-500"
                          )}
                        >
                          {wo.maintenance_type} · Status
                        </span>
                        <DotMeter
                          level={priorityDots(wo.priority)}
                          inverted={isFeatured}
                        />
                      </div>

                      <PillSelect
                        value={wo.status}
                        options={woStatusOptions}
                        inverted={isFeatured}
                        className="w-full"
                        onChange={(next) => void handleQuickStatus(wo, next)}
                      />
                    </div>
                  </div>
                </NotchedCard>
              );
            })}
          </div>
        )}
      </section>

      <QRModal asset={qrAsset} onClose={() => setQrAsset(null)} />
      <WorkOrderModal
        open={woModalOpen}
        onClose={() => setWoModalOpen(false)}
        assets={allAssets || []}
        users={users || []}
        onCreated={() => {
          invalidateCache(["dashboard:", "work-orders:", "assets:", "analytics:"]);
          toast({ tone: "success", title: "Work Order created" });
        }}
      />
    </div>
  );
}
