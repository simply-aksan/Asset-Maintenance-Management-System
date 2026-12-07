"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Flame,
  MapPin,
  Plus,
  QrCode,
  Search,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/auth-context";
import type { Asset, Location } from "@/types/cmms";
import {
  assetHealthDots,
  formatCategory,
  formatIDR,
  formatStatus,
} from "@/lib/cmms-helpers";
import { CircleActionButton, NotchedCard } from "@/components/ui/notched-card";
import { DotMeter } from "@/components/ui/dot-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { AssetModal } from "@/components/cmms/asset-modal";
import { QRModal } from "@/components/cmms/qr-modal";
import { cn } from "@/lib/utils";

const statusPills = [
  { id: "all", label: "All" },
  { id: "operational", label: "Operational" },
  { id: "under_maintenance", label: "Under Maintenance" },
  { id: "down", label: "Down", icon: Flame },
  { id: "retired", label: "Retired" },
];

export default function AssetsPage() {
  const { user } = useAuth();
  const canManage = user?.role === "admin" || user?.role === "manager";

  const [assets, setAssets] = useState<Asset[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);

  // Location creation state
  const [locCode, setLocCode] = useState("");
  const [locName, setLocName] = useState("");
  const [locArea, setLocArea] = useState("");
  const [locSaving, setLocSaving] = useState(false);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [assetList, locList] = await Promise.all([
        api.listAssets({ status: statusFilter, search }),
        api.listLocations(),
      ]);
      setAssets(assetList);
      setLocations(locList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load assets");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocSaving(true);
    try {
      await api.createLocation({
        code: locCode,
        name: locName,
        site_area: locArea,
        description: "",
      });
      setLocCode("");
      setLocName("");
      setLocArea("");
      setLocModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create location");
    } finally {
      setLocSaving(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-3xl font-bold tracking-[0.04em] uppercase text-white">
            ASSET REGISTRY
          </h1>
          {canManage && (
            <div className="flex items-center gap-2">
              <Button variant="primary" onClick={() => setAssetModalOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Asset
              </Button>
              <Button variant="dark" onClick={() => setLocModalOpen(true)}>
                <MapPin className="h-4 w-4 text-[#FFA23A]" />
                Add Site
              </Button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-6">
          <div>
            <p className="font-mono text-2xl font-bold text-white">{assets.length}</p>
            <p className="text-xs text-neutral-400">Units Listed</p>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold text-[#FFA23A]">
              {locations.length}
            </p>
            <p className="text-xs text-neutral-400">Operational Sites</p>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {statusPills.map((pill) => {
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
            placeholder="Search code, model, unit..."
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

      {/* Assets Grid */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-[24px] border border-white/8 bg-[#151518]"
            />
          ))}
        </div>
      ) : assets.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-white/12 bg-[#121215] p-12 text-center">
          <p className="text-sm text-neutral-400">
            Tidak ada aset yang cocok dengan filter saat ini.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {assets.map((asset) => (
            <NotchedCard
              key={asset.id}
              actions={
                <>
                  <CircleActionButton
                    title="Open QR Code Tag"
                    onClick={() => setQrAsset(asset)}
                  >
                    <QrCode className="h-4 w-4 text-[#FFA23A]" />
                  </CircleActionButton>
                  <Link href={`/assets/${asset.id}`} title="Asset Detail & History">
                    <CircleActionButton>
                      <ArrowUpRight className="h-4 w-4" />
                    </CircleActionButton>
                  </Link>
                </>
              }
            >
              <div className="flex h-full flex-col justify-between gap-5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/6 font-mono text-xs font-bold text-[#FFA23A]">
                      {asset.asset_code.slice(0, 3)}
                    </span>
                    <div>
                      <span className="font-mono text-xs font-semibold text-white">
                        {asset.asset_code}
                      </span>
                      <p className="text-[11px] text-neutral-500">
                        {asset.location_name || "Unassigned Site"}
                      </p>
                    </div>
                  </div>

                  <h3 className="mt-4 pr-16 text-lg font-semibold tracking-tight text-white">
                    {asset.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {asset.manufacturer} {asset.model} • S/N:{" "}
                    <span className="font-mono">{asset.serial_number || "—"}</span>
                  </p>
                </div>

                <div className="flex items-end justify-between gap-2 border-t border-white/6 pt-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-[11px] text-neutral-300">
                        {formatCategory(asset.category)}
                      </span>
                      <span className="rounded-full bg-white/8 px-2.5 py-0.5 font-mono text-[11px] text-[#FFA23A]">
                        {asset.current_meter.toLocaleString()} {asset.meter_unit}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-neutral-500">
                      Value: {formatIDR(asset.purchase_cost)} • Open WOs:{" "}
                      <strong className="text-neutral-200">{asset.open_wo_count}</strong>
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span
                      className={cn(
                        "text-xs font-medium",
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

      {/* Modals */}
      <AssetModal
        open={assetModalOpen}
        onClose={() => setAssetModalOpen(false)}
        locations={locations}
        onCreated={() => void loadData()}
      />

      <QRModal asset={qrAsset} onClose={() => setQrAsset(null)} />

      <Modal
        open={locModalOpen}
        onClose={() => setLocModalOpen(false)}
        title="Add Operational Location / Site"
        subtitle="Contoh: PIT-S (Pit South), WKS-02 (Fabrication Workshop)."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateLocation} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Location Code</label>
            <Input
              required
              placeholder="PIT-S"
              value={locCode}
              onChange={(e) => setLocCode(e.target.value.toUpperCase())}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Location Name</label>
            <Input
              required
              placeholder="Pit South Extraction"
              value={locName}
              onChange={(e) => setLocName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Zone / Area</label>
            <Input
              placeholder="Zone A — Coal Pit"
              value={locArea}
              onChange={(e) => setLocArea(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setLocModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={locSaving}>
              {locSaving ? "Saving..." : "Save Location"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
