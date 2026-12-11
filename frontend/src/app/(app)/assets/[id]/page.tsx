"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, Gauge, History, Plus, QrCode, Wrench } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/context/toast-context";
import { invalidateCache, mutateCache, useCachedQuery } from "@/lib/store";
import type { Asset, AssetHistoryResponse, AssetStatus } from "@/types/cmms";
import {
  assetHealthDots,
  formatCategory,
  formatDateTime,
  formatIDR,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/cmms-helpers";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DotMeter } from "@/components/ui/dot-meter";
import { PillSelect, type PillOption } from "@/components/ui/pill-select";
import { QRModal } from "@/components/cmms/qr-modal";
import { WorkOrderModal } from "@/components/cmms/work-order-modal";

const statusOptions: PillOption<AssetStatus>[] = [
  { value: "operational", label: "Operational" },
  { value: "under_maintenance", label: "Under Maintenance" },
  { value: "down", label: "Down" },
  { value: "retired", label: "Retired" },
];

export default function AssetDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const canManage = user?.role === "admin" || user?.role === "manager";
  const cacheKey = params?.id ? `asset:history:${params.id}` : null;

  const { data, isLoading } = useCachedQuery(
    cacheKey,
    () => api.getAssetHistory(params.id),
    { enabled: Boolean(params?.id) }
  );
  const { data: users } = useCachedQuery(
    canManage ? "users:list" : null,
    () => api.listUsers(),
    { enabled: canManage }
  );

  const [meterValue, setMeterValue] = useState("");
  const [meterNotes, setMeterNotes] = useState("");
  const [meterSaving, setMeterSaving] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [woOpen, setWoOpen] = useState(false);

  useEffect(() => {
    if (data?.asset) {
      setMeterValue(String(data.asset.current_meter));
    }
  }, [data?.asset]);

  // Instant 0ms optimistic asset status update
  const handleStatusChange = async (status: AssetStatus) => {
    if (!data || !cacheKey) return;
    const rbDetail = mutateCache<AssetHistoryResponse>(cacheKey, (prev) => ({
      ...prev,
      asset: { ...prev.asset, status },
    }));
    const rbList = mutateCache<Asset[]>("assets:list", (prev) =>
      prev.map((a) => (a.id === data.asset.id ? { ...a, status } : a))
    );
    try {
      await api.updateAsset(data.asset.id, { status });
      invalidateCache(["assets:", "dashboard:", `asset:history:${data.asset.id}`]);
      toast({
        tone: "success",
        title: `${data.asset.asset_code} → ${formatStatus(status)}`,
      });
    } catch (err) {
      rbDetail();
      rbList();
      toast({
        tone: "error",
        title: "Status update failed",
        description: err instanceof ApiError ? err.message : undefined,
      });
    }
  };

  const handleAddMeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setMeterSaving(true);
    try {
      await api.addMeterReading(data.asset.id, {
        reading_value: Number(meterValue),
        notes: meterNotes,
      });
      setMeterNotes("");
      invalidateCache([`asset:history:${data.asset.id}`, "assets:", "schedules:", "dashboard:"]);
      toast({
        tone: "success",
        title: "Meter reading recorded",
        description: `${Number(meterValue).toLocaleString()} ${data.asset.meter_unit}`,
      });
    } catch (err) {
      toast({
        tone: "error",
        title: "Failed to record meter",
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setMeterSaving(false);
    }
  };

  if (isLoading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-12 w-64 animate-pulse rounded-full bg-[#141417]" />
        <div className="h-72 animate-pulse rounded-[24px] bg-[#141417]" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-[24px] border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
        Asset not found.
      </div>
    );
  }

  const { asset, work_orders, meter_readings } = data;
  const qrUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/assets/qr/${asset.qr_token}`
      : `/assets/qr/${asset.qr_token}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/assets"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#141417] text-neutral-300 hover:border-white/25 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="rounded-full bg-[#FFA23A] px-2.5 py-0.5 font-mono text-xs font-bold text-neutral-950">
                {asset.asset_code}
              </span>
              <Badge variant={statusBadgeVariant(asset.status)}>
                {formatStatus(asset.status)}
              </Badge>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
              {asset.name}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canManage && (
            <PillSelect
              value={asset.status}
              options={statusOptions}
              onChange={(next) => void handleStatusChange(next)}
              className="w-44"
            />
          )}
          <Button variant="dark" onClick={() => setQrOpen(true)}>
            <QrCode className="h-4 w-4 text-[#FFA23A]" />
            Print QR Tag
          </Button>
          <Button variant="primary" onClick={() => setWoOpen(true)}>
            <Plus className="h-4 w-4" />
            Report Breakdown / WO
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Asset Specifications</CardTitle>
                <CardDescription>Master identity &amp; operational telemetry</CardDescription>
              </div>
              <DotMeter level={assetHealthDots(asset.status, asset.criticality)} />
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-neutral-500">Category</p>
              <p className="mt-1 text-sm font-medium text-white">
                {formatCategory(asset.category)}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-neutral-500">Site / Location</p>
              <p className="mt-1 text-sm font-medium text-white">
                {asset.location_name || "Unassigned"}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-neutral-500">Criticality</p>
              <p className="mt-1 text-sm font-medium uppercase text-[#FFA23A]">
                {asset.criticality}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-neutral-500">Manufacturer / Model</p>
              <p className="mt-1 text-sm font-medium text-white">
                {asset.manufacturer || "—"} {asset.model}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-neutral-500">Serial Number</p>
              <p className="mt-1 font-mono text-sm text-neutral-200">
                {asset.serial_number || "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-neutral-500">Acquisition Cost</p>
              <p className="mt-1 font-mono text-sm text-neutral-200">
                {formatIDR(asset.purchase_cost)}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Field QR Tag</CardTitle>
            <CardDescription>Token: {asset.qr_token.slice(0, 8)}...</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <div className="rounded-2xl bg-white p-3">
              <QRCodeSVG value={qrUrl} size={132} bgColor="#FFFFFF" fgColor="#0A0A0C" />
            </div>
            <p className="text-center font-mono text-xs text-neutral-400">
              Current Meter:{" "}
              <strong className="text-[#FFA23A]">
                {asset.current_meter.toLocaleString()} {asset.meter_unit}
              </strong>
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#FFA23A]" />
              <CardTitle>Maintenance History ({work_orders.length})</CardTitle>
            </div>
            <CardDescription>
              Rekam medis seluruh Work Order Preventive &amp; Corrective pada aset ini.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {work_orders.length === 0 ? (
              <p className="text-sm text-neutral-500">Belum ada riwayat maintenance.</p>
            ) : (
              <div className="space-y-3">
                {work_orders.map((wo) => (
                  <Link
                    key={wo.id}
                    href={`/work-orders?open=${wo.id}`}
                    className="block rounded-2xl border border-white/[0.06] bg-[#0F0F12] p-4 transition-colors hover:border-[#FFA23A]/45"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Wrench className="h-3.5 w-3.5 text-[#FFA23A]" />
                        <span className="font-mono text-xs font-semibold text-[#FFA23A]">
                          {wo.wo_number}
                        </span>
                        <Badge variant={statusBadgeVariant(wo.status)}>
                          {formatStatus(wo.status)}
                        </Badge>
                        <Badge variant="neutral" className="uppercase">
                          {wo.maintenance_type}
                        </Badge>
                      </div>
                      <span className="font-mono text-xs text-neutral-500">
                        {formatDateTime(wo.completed_at || wo.reported_at)}
                      </span>
                    </div>

                    <h4 className="mt-2 text-sm font-semibold text-white">{wo.title}</h4>
                    {wo.resolution_notes && (
                      <p className="mt-1 text-xs text-neutral-400">
                        Resolution: {wo.resolution_notes}
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap gap-4 font-mono text-[11px] text-neutral-500">
                      <span>Tech: {wo.assigned_to_name || "Unassigned"}</span>
                      <span>Downtime: {wo.downtime_minutes} min</span>
                      <span>Labor: {wo.labor_hours} hrs ({formatIDR(wo.labor_cost)})</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-[#FFA23A]" />
              <CardTitle>Meter Readings</CardTitle>
            </div>
            <CardDescription>Update pembacaan {asset.meter_unit} terbaru.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleAddMeter} className="space-y-3">
              <Input
                type="number"
                step="0.1"
                required
                min={asset.current_meter}
                value={meterValue}
                onChange={(e) => setMeterValue(e.target.value)}
                placeholder={`New ${asset.meter_unit} reading`}
              />
              <Input
                placeholder="Notes (mis. End of Shift 1)"
                value={meterNotes}
                onChange={(e) => setMeterNotes(e.target.value)}
              />
              <Button
                type="submit"
                variant="orange"
                size="sm"
                className="w-full"
                disabled={meterSaving}
              >
                {meterSaving ? "Recording..." : `Record ${asset.meter_unit}`}
              </Button>
            </form>

            <div className="space-y-2 border-t border-white/[0.06] pt-4">
              {meter_readings.length === 0 ? (
                <p className="text-xs text-neutral-500">Belum ada log meter.</p>
              ) : (
                meter_readings.map((mr) => (
                  <div
                    key={mr.id}
                    className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-[#0D0D10] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold text-white">
                        {mr.reading_value.toLocaleString()} {asset.meter_unit}
                      </p>
                      <p className="text-[11px] text-neutral-500">
                        {mr.recorded_by_name || "Operator"} {mr.notes ? `· ${mr.notes}` : ""}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-neutral-500">
                      {formatDateTime(mr.recorded_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <QRModal asset={qrOpen ? asset : null} onClose={() => setQrOpen(false)} />
      <WorkOrderModal
        open={woOpen}
        onClose={() => setWoOpen(false)}
        assets={[asset]}
        users={users || []}
        defaultAssetId={asset.id}
        onCreated={() => {
          invalidateCache([`asset:history:${asset.id}`, "work-orders:", "dashboard:", "analytics:"]);
          toast({ tone: "success", title: "Work Order created" });
        }}
      />
    </div>
  );
}
