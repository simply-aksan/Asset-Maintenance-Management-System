"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Clock,
  Flame,
  Package,
  Plus,
  Search,
  Wrench,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/context/toast-context";
import {
  getCachedData,
  invalidateCache,
  mutateCache,
  prefetchQuery,
  setCachedData,
  useCachedQuery,
} from "@/lib/store";
import type {
  DashboardSummary,
  WorkOrder,
  WorkOrderDetail,
  WorkOrderStatus,
} from "@/types/cmms";
import {
  formatDateTime,
  formatIDR,
  formatStatus,
  priorityDots,
  statusBadgeVariant,
} from "@/lib/cmms-helpers";
import { CircleActionButton, NotchedCard } from "@/components/ui/notched-card";
import { DotMeter } from "@/components/ui/dot-meter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { WorkOrderModal } from "@/components/cmms/work-order-modal";
import { cn } from "@/lib/utils";

const filterPills = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "assigned", label: "Assigned" },
  { id: "in_progress", label: "In Progress", icon: Flame },
  { id: "completed", label: "Completed" },
];

const typePills = [
  { id: "all", label: "All Types" },
  { id: "corrective", label: "Corrective" },
  { id: "preventive", label: "Preventive" },
  { id: "inspection", label: "Inspection" },
];

const lifecycleSteps: WorkOrderStatus[] = [
  "open",
  "assigned",
  "in_progress",
  "on_hold",
  "completed",
];

export default function WorkOrdersPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const canManage = user?.role === "admin" || user?.role === "manager";
  const canConsumeParts = canManage || user?.role === "technician";

  const { data: workOrders, isLoading } = useCachedQuery("work-orders:list", () =>
    api.listWorkOrders()
  );
  const { data: assets } = useCachedQuery("assets:list", () => api.listAssets());
  const { data: spareParts } = useCachedQuery("spare-parts:list", () =>
    api.listSpareParts()
  );
  const { data: users } = useCachedQuery(
    canManage ? "users:list" : null,
    () => api.listUsers(),
    { enabled: canManage }
  );

  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const [selectedWO, setSelectedWO] = useState<WorkOrderDetail | null>(null);
  const [detailSaving, setDetailSaving] = useState(false);
  const [partError, setPartError] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState<WorkOrderStatus>("in_progress");
  const [statusNotes, setStatusNotes] = useState("");
  const [downtimeMin, setDowntimeMin] = useState("0");
  const [laborHours, setLaborHours] = useState("0");
  const [laborCost, setLaborCost] = useState("0");
  const [vendorCost, setVendorCost] = useState("0");
  const [rootCause, setRootCause] = useState("");
  const [resolutionNotes, setResolutionNotes] = useState("");

  const [selectedPartId, setSelectedPartId] = useState("");
  const [partQty, setPartQty] = useState("1");
  const [partConsuming, setPartConsuming] = useState(false);

  const hydrateDetailForm = useCallback((detail: WorkOrderDetail) => {
    setSelectedWO(detail);
    setNextStatus(detail.status);
    setDowntimeMin(String(detail.downtime_minutes || 0));
    setLaborHours(String(detail.labor_hours || 0));
    setLaborCost(String(detail.labor_cost || 0));
    setVendorCost(String(detail.external_vendor_cost || 0));
    setRootCause(detail.root_cause || "");
    setResolutionNotes(detail.resolution_notes || "");
    setStatusNotes("");
  }, []);

  const openDetail = useCallback(
    async (id: string) => {
      setPartError(null);
      // Open instantly from cache if prefetched on hover (0ms!)
      const cached = getCachedData<WorkOrderDetail>(`wo:detail:${id}`);
      if (cached) {
        hydrateDetailForm(cached);
      }
      try {
        const fresh = await api.getWorkOrder(id);
        setCachedData(`wo:detail:${id}`, fresh);
        hydrateDetailForm(fresh);
      } catch (err) {
        toast({
          tone: "error",
          title: "Failed to load work order",
          description: err instanceof ApiError ? err.message : undefined,
        });
      }
    },
    [hydrateDetailForm, toast]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const openId = sp.get("open");
    if (openId) {
      void openDetail(openId);
    }
  }, [openDetail]);

  // Instant 0ms local filtering & search
  const filteredWOs = useMemo(() => {
    const list = workOrders || [];
    const q = search.trim().toLowerCase();
    return list.filter((wo) => {
      if (statusFilter !== "all" && wo.status !== statusFilter) return false;
      if (typeFilter !== "all" && wo.maintenance_type !== typeFilter) return false;
      if (
        q &&
        !`${wo.wo_number} ${wo.title} ${wo.asset_code} ${wo.asset_name}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workOrders, statusFilter, typeFilter, search]);

  // Optimistic 0ms status & metric save with rollback
  const handleTransitionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO) return;
    setDetailSaving(true);

    const rollbackList = mutateCache<WorkOrder[]>("work-orders:list", (prev) =>
      prev.map((w) => (w.id === selectedWO.id ? { ...w, status: nextStatus } : w))
    );
    const rollbackDash = mutateCache<DashboardSummary>(
      "dashboard:summary",
      (prev) => ({
        ...prev,
        active_work_orders: prev.active_work_orders.map((w) =>
          w.id === selectedWO.id ? { ...w, status: nextStatus } : w
        ),
      })
    );

    try {
      const updated = await api.updateWorkOrderStatus(selectedWO.id, {
        status: nextStatus,
        notes: statusNotes,
        downtime_minutes: Number(downtimeMin) || 0,
        labor_hours: Number(laborHours) || 0,
        labor_cost: Number(laborCost) || 0,
        external_vendor_cost: Number(vendorCost) || 0,
        root_cause: rootCause,
        resolution_notes: resolutionNotes,
      });
      setCachedData(`wo:detail:${updated.id}`, updated);
      hydrateDetailForm(updated);
      invalidateCache(["work-orders:", "dashboard:", "assets:", "analytics:"]);
      toast({
        tone: "success",
        title: `${updated.wo_number} updated`,
        description: `Status: ${formatStatus(updated.status)}`,
      });
    } catch (err) {
      rollbackList();
      rollbackDash();
      toast({
        tone: "error",
        title: "Update failed",
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setDetailSaving(false);
    }
  };

  // Hybrid Smart: strictly PostgreSQL-confirmed atomic stock deduction (<5ms local)
  const handleConsumePart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO) return;
    const partId = selectedPartId || spareParts?.[0]?.id;
    if (!partId) return;

    setPartConsuming(true);
    setPartError(null);
    try {
      const consumed = await api.consumeWorkOrderPart(selectedWO.id, {
        spare_part_id: partId,
        quantity_used: Number(partQty) || 1,
      });
      setPartQty("1");
      const fresh = await api.getWorkOrder(selectedWO.id);
      setCachedData(`wo:detail:${fresh.id}`, fresh);
      hydrateDetailForm(fresh);
      invalidateCache(["spare-parts:", "analytics:", "work-orders:"]);
      toast({
        tone: "success",
        title: `Stock deducted (${consumed.part_number})`,
        description: `${consumed.quantity_used} ${consumed.unit} attached to ${selectedWO.wo_number}`,
      });
    } catch (err) {
      setPartError(
        err instanceof ApiError ? err.message : "Failed to consume spare part"
      );
    } finally {
      setPartConsuming(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="font-display text-3xl font-bold tracking-[0.04em] uppercase text-white">
            WORK ORDERS
          </h1>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Work Order
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typePills.map((tp) => (
            <button
              key={tp.id}
              type="button"
              onClick={() => setTypeFilter(tp.id)}
              className={cn(
                "h-8 rounded-full px-3.5 text-xs font-medium transition-colors cursor-pointer",
                typeFilter === tp.id
                  ? "bg-[#FFA23A] font-semibold text-neutral-950"
                  : "border border-white/10 bg-[#141417] text-neutral-400 hover:text-white"
              )}
            >
              {tp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status Filter Pills + Instant Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {filterPills.map((pill) => {
            const active = statusFilter === pill.id;
            const Icon = pill.icon;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-medium transition-all duration-150 cursor-pointer",
                  active
                    ? "bg-white font-semibold text-neutral-950"
                    : "border border-white/10 bg-[#111114] text-neutral-400 hover:border-white/20 hover:text-white"
                )}
              >
                {Icon && <Icon className="h-3.5 w-3.5 text-[#FFA23A]" />}
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            placeholder="Instant search WO#, asset..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-full border border-white/10 bg-[#141417] pr-4 pl-9 text-xs text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
          />
        </div>
      </div>

      {/* Work Orders Grid */}
      {isLoading && !workOrders ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-[24px] border border-white/[0.06] bg-[#141417]"
            />
          ))}
        </div>
      ) : filteredWOs.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-white/10 bg-[#111114] p-12 text-center text-sm text-neutral-500">
          Tidak ada Work Order pada filter ini.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredWOs.map((wo, idx) => {
            const isFeatured =
              idx === 0 &&
              (wo.priority === "critical" || wo.status === "in_progress") &&
              wo.status !== "completed";
            return (
              <NotchedCard
                key={wo.id}
                featured={isFeatured}
                className="cursor-pointer"
                onMouseEnter={() =>
                  void prefetchQuery(`wo:detail:${wo.id}`, () =>
                    api.getWorkOrder(wo.id)
                  )
                }
                onClick={() => void openDetail(wo.id)}
                actions={
                  <CircleActionButton
                    active={isFeatured}
                    onClick={(e) => {
                      e.stopPropagation();
                      void openDetail(wo.id);
                    }}
                  >
                    <ArrowUpRight className="h-4 w-4" />
                  </CircleActionButton>
                }
              >
                <div className="flex h-full flex-col justify-between gap-4">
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
                        "font-display mt-4 pr-12 text-[16px] leading-[1.3] font-semibold tracking-[-0.015em]",
                        isFeatured ? "text-neutral-950" : "text-white"
                      )}
                    >
                      {wo.title}
                    </h3>

                    <p
                      className={cn(
                        "mt-1 text-xs",
                        isFeatured ? "text-neutral-950/75" : "text-zinc-400"
                      )}
                    >
                      {wo.asset_name} · <span className="font-mono text-[11px]">{wo.asset_code}</span>
                    </p>
                  </div>

                  <div className="space-y-3 border-t border-current/10 pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5",
                          isFeatured ? "text-neutral-950/80" : "text-neutral-400"
                        )}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {formatDateTime(wo.scheduled_date || wo.reported_at)}
                      </span>
                      <DotMeter
                        level={priorityDots(wo.priority)}
                        inverted={isFeatured}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={isFeatured ? "dark" : statusBadgeVariant(wo.status)}
                        >
                          {formatStatus(wo.status)}
                        </Badge>
                        <Badge
                          variant={isFeatured ? "dark" : "neutral"}
                          className="uppercase"
                        >
                          {wo.maintenance_type}
                        </Badge>
                      </div>
                      <span
                        className={cn(
                          "text-[11px] font-medium",
                          isFeatured ? "text-neutral-950/80" : "text-neutral-500"
                        )}
                      >
                        {wo.assigned_to_name || "Unassigned"}
                      </span>
                    </div>
                  </div>
                </div>
              </NotchedCard>
            );
          })}
        </div>
      )}

      <WorkOrderModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        assets={assets || []}
        users={users || []}
        onCreated={() => {
          invalidateCache(["work-orders:", "dashboard:", "assets:", "analytics:"]);
          toast({ tone: "success", title: "Work Order created" });
        }}
      />

      {/* Work Order Detail Modal */}
      <Modal
        open={Boolean(selectedWO)}
        onClose={() => setSelectedWO(null)}
        title={selectedWO ? `${selectedWO.wo_number} — ${selectedWO.title}` : "Work Order"}
        subtitle={
          selectedWO
            ? `[${selectedWO.asset_code}] ${selectedWO.asset_name} · ${selectedWO.location_name || "No Site"}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedWO && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={statusBadgeVariant(selectedWO.status)}>
                  {formatStatus(selectedWO.status)}
                </Badge>
                <Badge variant="warning" className="uppercase">
                  {selectedWO.maintenance_type}
                </Badge>
                <Badge variant="neutral" className="uppercase">
                  Priority: {selectedWO.priority}
                </Badge>
                {selectedWO.failure_code && (
                  <Badge variant="danger">Code: {selectedWO.failure_code}</Badge>
                )}
              </div>

              <div className="rounded-full border border-[#FFA23A]/40 bg-[#FFA23A]/10 px-3.5 py-1 font-mono text-xs font-semibold text-[#FFA23A]">
                Total: {formatIDR(selectedWO.total_cost)}
              </div>
            </div>

            {selectedWO.description && (
              <p className="rounded-2xl border border-white/[0.06] bg-[#0D0D10] p-4 text-sm text-neutral-300">
                {selectedWO.description}
              </p>
            )}

            {/* SPARE PARTS CONSUMED (HYBRID SMART DB-CONFIRMED) */}
            <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-[#FFA23A]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-white">
                    Spare Parts Consumed ({selectedWO.parts?.length || 0})
                  </p>
                </div>
                <span className="font-mono text-xs text-neutral-400">
                  Parts: <strong className="text-[#FFA23A]">{formatIDR(selectedWO.parts_cost)}</strong>{" "}
                  · Labor: <strong>{formatIDR(selectedWO.labor_cost)}</strong> · Vendor:{" "}
                  <strong>{formatIDR(selectedWO.external_vendor_cost)}</strong>
                </span>
              </div>

              {selectedWO.parts && selectedWO.parts.length > 0 ? (
                <div className="space-y-1.5">
                  {selectedWO.parts.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-[#0B0B0E] px-3.5 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono text-[#FFA23A]">{p.part_number}</span>{" "}
                        <span className="font-medium text-white">{p.part_name}</span>
                      </div>
                      <div className="font-mono text-neutral-300">
                        {p.quantity_used} {p.unit} × {formatIDR(p.unit_cost_snapshot)} ={" "}
                        <strong className="text-white">{formatIDR(p.total_cost)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-neutral-500">
                  Belum ada suku cadang yang digunakan pada Work Order ini.
                </p>
              )}

              {canConsumeParts && (spareParts?.length || 0) > 0 && (
                <form
                  onSubmit={handleConsumePart}
                  className="space-y-2 border-t border-white/[0.07] pt-3"
                >
                  {partError && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                      {partError}
                    </div>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      value={selectedPartId || spareParts?.[0]?.id || ""}
                      onChange={(e) => setSelectedPartId(e.target.value)}
                      className="h-9 flex-1 rounded-xl border border-white/10 bg-[#0B0B0E] px-3 text-xs text-white focus:border-[#FFA23A] focus:outline-none"
                    >
                      {(spareParts || []).map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          [{sp.part_number}] {sp.name} — Stock: {sp.quantity_on_hand} {sp.unit}
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      min="0.1"
                      step="0.5"
                      required
                      value={partQty}
                      onChange={(e) => setPartQty(e.target.value)}
                      className="h-9 w-24 text-xs"
                      placeholder="Qty"
                    />
                    <Button
                      type="submit"
                      variant="orange"
                      size="sm"
                      disabled={partConsuming}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {partConsuming ? "Verifying..." : "Use Part"}
                    </Button>
                  </div>
                </form>
              )}
            </div>

            {/* Lifecycle Transition Form */}
            <form
              onSubmit={handleTransitionSubmit}
              className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#101014] p-4"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FFA23A]">
                Update Lifecycle &amp; Execution Metrics
              </p>

              <div className="flex flex-wrap gap-2">
                {lifecycleSteps.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setNextStatus(st)}
                    className={cn(
                      "rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                      nextStatus === st
                        ? "bg-[#FFA23A] font-semibold text-neutral-950"
                        : "border border-white/10 bg-[#16161A] text-neutral-300 hover:text-white"
                    )}
                  >
                    {formatStatus(st)}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-400">Downtime (min)</label>
                  <Input
                    type="number"
                    min="0"
                    value={downtimeMin}
                    onChange={(e) => setDowntimeMin(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-400">Labor Hours</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    value={laborHours}
                    onChange={(e) => setLaborHours(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-400">Labor Cost (IDR)</label>
                  <Input
                    type="number"
                    min="0"
                    value={laborCost}
                    onChange={(e) => setLaborCost(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-400">Vendor Cost (IDR)</label>
                  <Input
                    type="number"
                    min="0"
                    value={vendorCost}
                    onChange={(e) => setVendorCost(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-400">Root Cause</label>
                  <Input
                    placeholder="Contoh: Seal aus karena panas berlebih"
                    value={rootCause}
                    onChange={(e) => setRootCause(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-neutral-400">Activity Note</label>
                  <Input
                    placeholder="Catatan perubahan status..."
                    value={statusNotes}
                    onChange={(e) => setStatusNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-neutral-400">Resolution Notes</label>
                <textarea
                  rows={2}
                  placeholder="Tindakan perbaikan yang telah dilakukan teknisi..."
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0E0E11] p-3 text-xs text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
                />
              </div>

              <div className="flex justify-end pt-1">
                <Button type="submit" variant="primary" size="sm" disabled={detailSaving}>
                  {detailSaving ? "Saving..." : "Save Status & Metrics"}
                </Button>
              </div>
            </form>

            {/* Audit Trail */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Audit Trail ({selectedWO.logs?.length || 0})
              </p>
              <div className="space-y-2">
                {(selectedWO.logs || []).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.05] bg-[#0E0E11] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-medium text-neutral-200">{log.notes}</p>
                      <p className="mt-0.5 text-[11px] text-neutral-500">
                        by <strong className="text-neutral-300">{log.actor_name}</strong>{" "}
                        ({log.action})
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-neutral-500">
                      {formatDateTime(log.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
