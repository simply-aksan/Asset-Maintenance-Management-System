"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowLeft,
  Gauge,
  History,
  Plus,
  QrCode,
  Wrench,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/auth-context";
import type { AssetHistoryResponse, AssetStatus, User } from "@/types/cmms";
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
import { QRModal } from "@/components/cmms/qr-modal";
import { WorkOrderModal } from "@/components/cmms/work-order-modal";

export default function AssetDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const canManage = user?.role === "admin" || user?.role === "manager";

  const [data, setData] = useState<AssetHistoryResponse | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [meterValue, setMeterValue] = useState("");
  const [meterNotes, setMeterNotes] = useState("");
  const [meterSaving, setMeterSaving] = useState(false);

  const [qrOpen, setQrOpen] = useState(false);
  const [woOpen, setWoOpen] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!params?.id) return;
    setError(null);
    try {
      const res = await api.getAssetHistory(params.id);
      setData(res);
      setMeterValue(String(res.asset.current_meter));
      if (canManage) {
        api.listUsers().then(setUsers).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load asset details");
    } finally {
      setLoading(false);
    }
  }, [params?.id, canManage]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleStatusChange = async (status: AssetStatus) => {
    if (!data) return;
    try {
      await api.updateAsset(data.asset.id, { status });
      await loadHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update status");
    }
  };

  const handleAddMeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setMeterSaving(true);
    setError(null);
    try {
      await api.addMeterReading(data.asset.id, {
        reading_value: Number(meterValue),
        notes: meterNotes,
      });
      setMeterNotes("");
      await loadHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to record meter reading");
    } finally {
      setMeterSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-12 w-64 animate-pulse rounded-full bg-[#151518]" />
        <div className="h-72 animate-pulse rounded-[24px] bg-[#151518]" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-[24px] border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
        {error || "Asset not found."}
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
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-[#151518] text-neutral-300 hover:border-white/25 hover:text-white"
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

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <select
              value={asset.status}
              onChange={(e) => void handleStatusChange(e.target.value as AssetStatus)}
              className="h-10 rounded-full border border-white/15 bg-[#151518] px-4 text-xs font-medium text-white focus:border-[#FFA23A] focus:outline-none"
            >
              <option value="operational">Operational</option>
              <option value="under_maintenance">Under Maintenance</option>
              <option value="down">Down</option>
              <option value="retired">Retired</option>
            </select>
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

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Top Grid: Specs + QR Tag + Hour Meter Logger */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Asset Specifications</CardTitle>
                <CardDescription>
                  Master identity &amp; operational telemetry
                </CardDescription>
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

        {/* Inline QR Card */}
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

      {/* Bottom Grid: Maintenance History + Meter Readings */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Maintenance History */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#FFA23A]" />
              <CardTitle>Maintenance History ({work_orders.length})</CardTitle>
            </div>
            <CardDescription>
              Rekam medis lengkap seluruh Work Order Preventive &amp; Corrective pada aset ini.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {work_orders.length === 0 ? (
              <p className="text-sm text-neutral-500">
                Belum ada riwayat maintenance untuk aset ini.
              </p>
            ) : (
              <div className="space-y-3">
                {work_orders.map((wo) => (
                  <Link
                    key={wo.id}
                    href={`/work-orders?open=${wo.id}`}
                    className="block rounded-2xl border border-white/8 bg-[#101013] p-4 transition-colors hover:border-[#FFA23A]/50"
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

                    <h4 className="mt-2 text-sm font-semibold text-white">
                      {wo.title}
                    </h4>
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

        {/* Hour Meter / KM Logger */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-[#FFA23A]" />
              <CardTitle>Meter Readings</CardTitle>
            </div>
            <CardDescription>
              Update pembacaan {asset.meter_unit} terbaru (atomik).
            </CardDescription>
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

            <div className="space-y-2 border-t border-white/8 pt-4">
              {meter_readings.length === 0 ? (
                <p className="text-xs text-neutral-500">Belum ada log pembacaan meter.</p>
              ) : (
                meter_readings.map((mr) => (
                  <div
                    key={mr.id}
                    className="flex items-center justify-between rounded-xl border border-white/6 bg-[#0E0E11] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold text-white">
                        {mr.reading_value.toLocaleString()} {asset.meter_unit}
                      </p>
                      <p className="text-[11px] text-neutral-500">
                        {mr.recorded_by_name || "Operator"} {mr.notes ? `• ${mr.notes}` : ""}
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
        users={users}
        defaultAssetId={asset.id}
        onCreated={() => void loadHistory()}
      />
    </div>
  );
}
