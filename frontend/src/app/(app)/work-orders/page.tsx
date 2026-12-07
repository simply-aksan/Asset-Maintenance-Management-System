"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  Clock,
  Flame,
  Plus,
  Search,
  Wrench,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/auth-context";
import type {
  Asset,
  User,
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
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedWO, setSelectedWO] = useState<WorkOrderDetail | null>(null);
  const [detailSaving, setDetailSaving] = useState(false);

  // Status transition form inside detail modal
  const [nextStatus, setNextStatus] = useState<WorkOrderStatus>("in_progress");
  const [statusNotes, setStatusNotes] = useState("");
  const [downtimeMin, setDowntimeMin] = useState("0");
  const [laborHours, setLaborHours] = useState("0");
  const [laborCost, setLaborCost] = useState("0");
  const [rootCause, setRootCause] = useState("");
  const [resolutionNotes, setResolutionNotes] = useState("");

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [woList, assetList] = await Promise.all([
        api.listWorkOrders({ status: statusFilter, type: typeFilter, search }),
        api.listAssets(),
      ]);
      setWorkOrders(woList);
      setAssets(assetList);
      if (user?.role === "admin" || user?.role === "manager") {
        api.listUsers().then(setUsers).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load work orders");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, search, user?.role]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openDetail = useCallback(async (id: string) => {
    try {
      const detail = await api.getWorkOrder(id);
      setSelectedWO(detail);
      setNextStatus(detail.status);
      setDowntimeMin(String(detail.downtime_minutes || 0));
      setLaborHours(String(detail.labor_hours || 0));
      setLaborCost(String(detail.labor_cost || 0));
      setRootCause(detail.root_cause || "");
      setResolutionNotes(detail.resolution_notes || "");
      setStatusNotes("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load work order detail");
    }
  }, []);

  // Support deep link ?open=<id>
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const openId = sp.get("open");
    if (openId) {
      void openDetail(openId);
    }
  }, [openDetail]);

  const handleTransitionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO) return;
    setDetailSaving(true);
    try {
      const updated = await api.updateWorkOrderStatus(selectedWO.id, {
        status: nextStatus,
        notes: statusNotes,
        downtime_minutes: Number(downtimeMin) || 0,
        labor_hours: Number(laborHours) || 0,
        labor_cost: Number(laborCost) || 0,
        root_cause: rootCause,
        resolution_notes: resolutionNotes,
      });
      setSelectedWO(updated);
      setStatusNotes("");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update status");
    } finally {
      setDetailSaving(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-3xl font-bold tracking-[0.04em] uppercase text-white">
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
                  ? "bg-[#FFA23A] text-neutral-950 font-semibold"
                  : "border border-white/10 bg-[#151518] text-neutral-400 hover:text-white"
              )}
            >
              {tp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status Filter Pills + Search */}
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

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            placeholder="Search WO#, title, asset..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-full border border-white/12 bg-[#151518] pr-4 pl-9 text-xs text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Work Order Notched Cards Grid */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-[24px] border border-white/8 bg-[#151518]"
            />
          ))}
        </div>
      ) : workOrders.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-white/12 bg-[#121215] p-12 text-center text-sm text-neutral-400">
          Tidak ada Work Order pada filter ini.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {workOrders.map((wo, idx) => {
            const isFeatured =
              idx === 0 &&
              (wo.priority === "critical" || wo.status === "in_progress") &&
              wo.status !== "completed";
            return (
              <NotchedCard
                key={wo.id}
                featured={isFeatured}
                className="cursor-pointer"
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
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "flex h-9 w-9 items-center justify-center rounded-full",
                          isFeatured
                            ? "bg-neutral-950 text-[#FFA23A]"
                            : "bg-white/8 text-[#FFA23A]"
                        )}
                      >
                        <Wrench className="h-4 w-4" />
                      </span>
                      <span
                        className={cn(
                          "font-mono text-xs font-bold",
                          isFeatured ? "text-neutral-950/80" : "text-[#FFA23A]"
                        )}
                      >
                        {wo.wo_number}
                      </span>
                    </div>

                    <h3
                      className={cn(
                        "mt-3.5 pr-10 text-base font-semibold tracking-tight",
                        isFeatured ? "text-neutral-950" : "text-white"
                      )}
                    >
                      {wo.title}
                    </h3>

                    <p
                      className={cn(
                        "mt-1 text-xs",
                        isFeatured ? "text-neutral-950/75" : "text-neutral-400"
                      )}
                    >
                      [{wo.asset_code}] {wo.asset_name}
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
                          isFeatured ? "text-neutral-950/80" : "text-neutral-400"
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

      {/* Create Work Order Modal */}
      <WorkOrderModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        assets={assets}
        users={users}
        onCreated={() => void loadData()}
      />

      {/* Work Order Detail & Lifecycle Audit Modal */}
      <Modal
        open={Boolean(selectedWO)}
        onClose={() => setSelectedWO(null)}
        title={selectedWO ? `${selectedWO.wo_number} — ${selectedWO.title}` : "Work Order"}
        subtitle={
          selectedWO
            ? `[${selectedWO.asset_code}] ${selectedWO.asset_name} • ${selectedWO.location_name || "No Site"}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedWO && (
          <div className="space-y-6">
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

            {selectedWO.description && (
              <p className="rounded-2xl border border-white/8 bg-[#0E0E11] p-4 text-sm text-neutral-300">
                {selectedWO.description}
              </p>
            )}

            {/* Status Transition & Execution Report Form */}
            <form
              onSubmit={handleTransitionSubmit}
              className="space-y-4 rounded-2xl border border-white/10 bg-[#101014] p-4"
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
                        ? "bg-[#FFA23A] text-neutral-950 font-semibold"
                        : "border border-white/12 bg-[#16161A] text-neutral-300 hover:text-white"
                    )}
                  >
                    {formatStatus(st)}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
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
                  className="w-full rounded-xl border border-white/12 bg-[#0E0E11] p-3 text-xs text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="font-mono text-xs text-neutral-500">
                  Recorded Labor: {formatIDR(selectedWO.labor_cost)}
                </span>
                <Button type="submit" variant="primary" size="sm" disabled={detailSaving}>
                  {detailSaving ? "Saving..." : "Save Status & Metrics"}
                </Button>
              </div>
            </form>

            {/* Audit Trail Timeline */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Audit Trail ({selectedWO.logs?.length || 0})
              </p>
              <div className="space-y-2">
                {(selectedWO.logs || []).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-white/6 bg-[#0E0E11] px-3.5 py-2.5 text-xs"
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
