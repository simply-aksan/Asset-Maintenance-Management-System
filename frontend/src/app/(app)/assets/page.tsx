"use client";

import React, { useMemo, useState } from "react";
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
import { useToast } from "@/context/toast-context";
import { invalidateCache, prefetchQuery, useCachedQuery } from "@/lib/store";
import type { Asset } from "@/types/cmms";
import {
  assetHealthDots,
  formatIDR,
  formatStatus,
} from "@/lib/cmms-helpers";
import { CircleActionButton, NotchedCard } from "@/components/ui/notched-card";
import { DotMeter } from "@/components/ui/dot-meter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { AssetEmblem, shortCategoryLabel } from "@/components/cmms/asset-emblem";
import { AssetModal } from "@/components/cmms/asset-modal";
import { QRModal } from "@/components/cmms/qr-modal";
import { cn } from "@/lib/utils";

const statusPills = [
  { id: "all", label: "All" },
  { id: "operational", label: "Operational" },
  { id: "under_maintenance", label: "Maintenance" },
  { id: "down", label: "Down", icon: Flame },
  { id: "retired", label: "Retired" },
];

export default function AssetsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const canManage = user?.role === "admin" || user?.role === "manager";

  const { data: assets, isLoading } = useCachedQuery("assets:list", () =>
    api.listAssets()
  );
  const { data: locations } = useCachedQuery("locations:list", () =>
    api.listLocations()
  );

  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);

  const [locCode, setLocCode] = useState("");
  const [locName, setLocName] = useState("");
  const [locArea, setLocArea] = useState("");
  const [locSaving, setLocSaving] = useState(false);

  // Instant 0ms client-side filter & search on cached fleet list
  const filteredAssets = useMemo(() => {
    const list = assets || [];
    const q = search.trim().toLowerCase();
    return list.filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (
        q &&
        !`${a.asset_code} ${a.name} ${a.manufacturer} ${a.model} ${a.location_name}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [assets, statusFilter, search]);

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
      invalidateCache(["locations:"]);
      toast({ tone: "success", title: "Operational site added" });
    } catch (err) {
      toast({
        tone: "error",
        title: "Failed to add site",
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setLocSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="font-display text-3xl font-bold tracking-[0.04em] uppercase text-white">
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

        <div className="flex items-center gap-8">
          <div>
            <p className="font-display text-3xl leading-none font-medium tracking-[-0.04em] tabular-nums text-white">
              {filteredAssets.length}
            </p>
            <p className="mt-1 text-xs text-zinc-400">Units Listed</p>
          </div>
          <span className="h-8 w-px bg-white/[0.08]" />
          <div>
            <p className="font-display text-3xl leading-none font-medium tracking-[-0.04em] tabular-nums text-[#FFA23A]">
              {locations?.length ?? 0}
            </p>
            <p className="mt-1 text-xs text-zinc-400">Active Sites</p>
          </div>
        </div>
      </div>

      {/* Filter Pills + Instant Search */}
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
            placeholder="Instant search code, model..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-full border border-white/10 bg-[#141417] pr-4 pl-9 text-xs text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
          />
        </div>
      </div>

      {/* Assets Notched Cards Grid */}
      {isLoading && !assets ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-[24px] border border-white/[0.06] bg-[#141417]"
            />
          ))}
        </div>
      ) : filteredAssets.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-white/10 bg-[#111114] p-12 text-center text-sm text-neutral-500">
          Tidak ada aset yang cocok dengan filter saat ini.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredAssets.map((asset) => (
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
              <div className="flex h-full flex-col justify-between gap-6">
                <div>
                  <div className="flex items-center gap-3">
                    <AssetEmblem
                      category={asset.category}
                      status={asset.status}
                    />
                    <div>
                      <span className="rounded-md bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-200">
                        {asset.asset_code}
                      </span>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        {asset.location_name || "Unassigned Site"}
                      </p>
                    </div>
                  </div>

                  <h3 className="font-display mt-4 pr-16 text-[17px] leading-[1.25] font-semibold tracking-[-0.02em] text-white">
                    {asset.name}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    {asset.manufacturer} {asset.model}
                    {asset.serial_number ? ` · ${asset.serial_number}` : ""}
                  </p>
                </div>

                <div className="flex items-end justify-between gap-2 border-t border-white/[0.06] pt-3.5">
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
                      Spec &amp; Value
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                        {shortCategoryLabel(asset.category)}
                      </span>
                      <span className="rounded-full bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-[#FFA23A]">
                        {asset.current_meter.toLocaleString()}
                        {asset.meter_unit === "hours" ? "h" : ` ${asset.meter_unit}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      {formatIDR(asset.purchase_cost)} · {asset.open_wo_count} active WO
                    </p>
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

      <AssetModal
        open={assetModalOpen}
        onClose={() => setAssetModalOpen(false)}
        locations={locations || []}
        onCreated={() => {
          invalidateCache(["assets:", "dashboard:", "analytics:"]);
          toast({ tone: "success", title: "Asset registered" });
        }}
      />

      <QRModal asset={qrAsset} onClose={() => setQrAsset(null)} />

      <Modal
        open={locModalOpen}
        onClose={() => setLocModalOpen(false)}
        title="Add Operational Location"
        subtitle="Contoh: PIT-S (Pit South), WKS-02 (Fabrication Bay)."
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
