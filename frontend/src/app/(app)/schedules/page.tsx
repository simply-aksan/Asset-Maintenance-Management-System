"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Gauge,
  Play,
  Plus,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/auth-context";
import type {
  Asset,
  Criticality,
  MaintenanceSchedule,
  User,
} from "@/types/cmms";
import { formatDateTime, priorityDots } from "@/lib/cmms-helpers";
import { NotchedCard } from "@/components/ui/notched-card";
import { DotMeter } from "@/components/ui/dot-meter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

export default function SchedulesPage() {
  const router = useRouter();
  const { user } = useAuth();
  const canManage = user?.role === "admin" || user?.role === "manager";
  const canGenerate = canManage || user?.role === "technician";

  const [schedules, setSchedules] = useState<MaintenanceSchedule[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [assetId, setAssetId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [triggerType, setTriggerType] = useState<"time_based" | "meter_based" | "both">("both");
  const [intervalDays, setIntervalDays] = useState("30");
  const [intervalMeter, setIntervalMeter] = useState("250");
  const [defaultPriority, setDefaultPriority] = useState<Criticality>("high");
  const [assignedTo, setAssignedTo] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [schedList, assetList] = await Promise.all([
        api.listSchedules(),
        api.listAssets(),
      ]);
      setSchedules(schedList);
      setAssets(assetList);
      if (canManage) {
        api.listUsers().then(setUsers).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load PM schedules");
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenAsset = assetId || assets[0]?.id;
    if (!chosenAsset) {
      setError("Pilih aset terlebih dahulu.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const matchedAsset = assets.find((a) => a.id === chosenAsset);
      const meterInt =
        triggerType === "time_based" ? null : Number(intervalMeter) || 250;
      const nextDueMeter =
        meterInt && matchedAsset ? matchedAsset.current_meter + meterInt : null;

      await api.createSchedule({
        asset_id: chosenAsset,
        title,
        description,
        trigger_type: triggerType,
        interval_days:
          triggerType === "meter_based" ? null : Number(intervalDays) || 30,
        interval_meter: meterInt,
        next_due_meter: nextDueMeter,
        default_priority: defaultPriority,
        estimated_duration_minutes: 90,
        assigned_to: assignedTo || null,
      });

      setTitle("");
      setDescription("");
      setCreateOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create schedule");
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateWO = async (sched: MaintenanceSchedule) => {
    setGeneratingId(sched.id);
    setError(null);
    try {
      const wo = await api.generateScheduleWO(sched.id);
      router.push(`/work-orders?open=${wo.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to generate Work Order");
    } finally {
      setGeneratingId(null);
    }
  };

  const isOverdue = (sched: MaintenanceSchedule) => {
    if (sched.next_due_at && new Date(sched.next_due_at).getTime() <= Date.now()) {
      return true;
    }
    if (
      sched.next_due_meter !== null &&
      sched.asset_current_meter !== undefined &&
      sched.asset_current_meter >= sched.next_due_meter
    ) {
      return true;
    }
    return false;
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-3xl font-bold tracking-[0.04em] uppercase text-white">
            PREVENTIVE PM
          </h1>
          {canManage && (
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New PM Schedule
            </Button>
          )}
        </div>
        <p className="text-sm text-neutral-400">
          Jadwal perawatan rutin berbasis kalender &amp; <em>hour meter</em> — klik{" "}
          <strong className="text-[#FFA23A]">Generate WO</strong> untuk menerbitkan perintah kerja.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-[24px] border border-white/8 bg-[#151518]"
            />
          ))}
        </div>
      ) : schedules.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-white/12 bg-[#121215] p-12 text-center text-sm text-neutral-400">
          Belum ada jadwal Preventive Maintenance.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {schedules.map((sched) => {
            const overdue = isOverdue(sched);
            return (
              <NotchedCard key={sched.id} featured={overdue}>
                <div className="flex h-full flex-col justify-between gap-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={
                          overdue
                            ? "rounded-full bg-neutral-950 px-2.5 py-0.5 font-mono text-xs font-bold text-[#FFA23A]"
                            : "rounded-full bg-white/8 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#FFA23A]"
                        }
                      >
                        {sched.asset_code}
                      </span>
                      <Badge variant={overdue ? "dark" : "success"}>
                        {overdue ? "DUE NOW" : "SCHEDULED"}
                      </Badge>
                    </div>

                    <h3
                      className={
                        overdue
                          ? "mt-3.5 text-base font-bold text-neutral-950"
                          : "mt-3.5 text-base font-semibold text-white"
                      }
                    >
                      {sched.title}
                    </h3>
                    <p
                      className={
                        overdue
                          ? "mt-1 text-xs text-neutral-950/75"
                          : "mt-1 text-xs text-neutral-400"
                      }
                    >
                      {sched.asset_name}
                    </p>
                    {sched.description && (
                      <p
                        className={
                          overdue
                            ? "mt-2 line-clamp-2 text-xs text-neutral-950/80"
                            : "mt-2 line-clamp-2 text-xs text-neutral-400"
                        }
                      >
                        {sched.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-current/10 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={
                          overdue
                            ? "inline-flex items-center gap-1.5 font-mono text-neutral-950"
                            : "inline-flex items-center gap-1.5 font-mono text-neutral-300"
                        }
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        Due: {formatDateTime(sched.next_due_at)}
                      </span>
                      <DotMeter
                        level={priorityDots(sched.default_priority)}
                        inverted={overdue}
                      />
                    </div>

                    {sched.next_due_meter !== null && (
                      <div
                        className={
                          overdue
                            ? "flex items-center gap-1.5 font-mono text-[11px] text-neutral-950/80"
                            : "flex items-center gap-1.5 font-mono text-[11px] text-neutral-400"
                        }
                      >
                        <Gauge className="h-3.5 w-3.5" />
                        Meter: {sched.asset_current_meter?.toLocaleString()} /{" "}
                        {sched.next_due_meter.toLocaleString()} {sched.asset_meter_unit}
                      </div>
                    )}

                    {canGenerate && (
                      <Button
                        variant={overdue ? "primary" : "orange"}
                        size="sm"
                        className="w-full"
                        disabled={generatingId === sched.id}
                        onClick={() => void handleGenerateWO(sched)}
                      >
                        <Play className="h-3.5 w-3.5" />
                        {generatingId === sched.id
                          ? "Generating WO..."
                          : "Generate Work Order"}
                      </Button>
                    )}
                  </div>
                </div>
              </NotchedCard>
            );
          })}
        </div>
      )}

      {/* Create PM Schedule Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Preventive Maintenance Schedule"
        subtitle="Atur interval kalender (hari) dan/atau meteran operasi (hour meter / km)."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Asset</label>
            <select
              required
              value={assetId || assets[0]?.id || ""}
              onChange={(e) => setAssetId(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
            >
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  [{a.asset_code}] {a.name} ({a.current_meter} {a.meter_unit})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Schedule Title</label>
            <Input
              required
              placeholder="PM 250-Hour Engine Oil & Filter Service"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Trigger Type</label>
              <select
                value={triggerType}
                onChange={(e) =>
                  setTriggerType(e.target.value as "time_based" | "meter_based" | "both")
                }
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
              >
                <option value="both">Time + Meter</option>
                <option value="time_based">Time-Based Only</option>
                <option value="meter_based">Meter-Based Only</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Default Priority</label>
              <select
                value={defaultPriority}
                onChange={(e) => setDefaultPriority(e.target.value as Criticality)}
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {triggerType !== "meter_based" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-300">Interval (Days)</label>
                <Input
                  type="number"
                  min="1"
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(e.target.value)}
                />
              </div>
            )}
            {triggerType !== "time_based" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-300">Interval (Meter)</label>
                <Input
                  type="number"
                  min="1"
                  value={intervalMeter}
                  onChange={(e) => setIntervalMeter(e.target.value)}
                />
              </div>
            )}
          </div>

          {users.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Default Technician</label>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
              >
                <option value="">Unassigned</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Checklist / Notes</label>
            <textarea
              rows={3}
              placeholder="Langkah inspeksi dan penggantian rutin..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-white/12 bg-[#0E0E11] p-3 text-sm text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving..." : "Create Schedule"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
