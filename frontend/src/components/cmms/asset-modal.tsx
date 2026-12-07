"use client";

import React, { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { AssetCategory, Criticality, Location } from "@/types/cmms";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface AssetModalProps {
  open: boolean;
  onClose: () => void;
  locations: Location[];
  onCreated: () => void;
}

export function AssetModal({
  open,
  onClose,
  locations,
  onCreated,
}: AssetModalProps) {
  const [assetCode, setAssetCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<AssetCategory>("heavy_equipment");
  const [manufacturer, setManufacturer] = useState("");
  const [model, setModel] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [locationId, setLocationId] = useState("");
  const [criticality, setCriticality] = useState<Criticality>("high");
  const [meterUnit, setMeterUnit] = useState<"hours" | "km" | "cycles" | "none">("hours");
  const [currentMeter, setCurrentMeter] = useState("0");
  const [purchaseCost, setPurchaseCost] = useState("0");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.createAsset({
        asset_code: assetCode,
        name,
        category,
        manufacturer,
        model,
        serial_number: serialNumber,
        location_id: locationId || null,
        criticality,
        meter_unit: meterUnit,
        current_meter: Number(currentMeter) || 0,
        purchase_cost: Number(purchaseCost) || 0,
      });
      setAssetCode("");
      setName("");
      setManufacturer("");
      setModel("");
      setSerialNumber("");
      setCurrentMeter("0");
      setPurchaseCost("0");
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to register asset");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Register New Asset"
      subtitle="QR Token unik akan di-generate otomatis oleh PostgreSQL saat aset disimpan."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Asset Code</label>
            <Input
              required
              placeholder="EXC-002"
              value={assetCode}
              onChange={(e) => setAssetCode(e.target.value.toUpperCase())}
            />
          </div>
          <div className="col-span-2 space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Asset Name</label>
            <Input
              required
              placeholder="Excavator Komatsu PC300"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AssetCategory)}
              className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
            >
              <option value="heavy_equipment">Heavy Equipment</option>
              <option value="machinery">Machinery</option>
              <option value="vehicle">Vehicle</option>
              <option value="facility">Facility</option>
              <option value="electrical">Electrical</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Location / Site</label>
            <select
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
            >
              <option value="">— Unassigned —</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  [{loc.code}] {loc.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Manufacturer</label>
            <Input
              placeholder="Komatsu"
              value={manufacturer}
              onChange={(e) => setManufacturer(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Model</label>
            <Input
              placeholder="PC300-8"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Serial Number</label>
            <Input
              placeholder="SN-99210"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Criticality</label>
            <select
              value={criticality}
              onChange={(e) => setCriticality(e.target.value as Criticality)}
              className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Meter Unit</label>
            <select
              value={meterUnit}
              onChange={(e) =>
                setMeterUnit(e.target.value as "hours" | "km" | "cycles" | "none")
              }
              className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
            >
              <option value="hours">Hour Meter (hrs)</option>
              <option value="km">Kilometers (km)</option>
              <option value="cycles">Cycles</option>
              <option value="none">None</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Current Meter</label>
            <Input
              type="number"
              min="0"
              step="0.1"
              value={currentMeter}
              onChange={(e) => setCurrentMeter(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-neutral-300">
            Acquisition Value (IDR)
          </label>
          <Input
            type="number"
            min="0"
            value={purchaseCost}
            onChange={(e) => setPurchaseCost(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? "Saving..." : "Register Asset"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
