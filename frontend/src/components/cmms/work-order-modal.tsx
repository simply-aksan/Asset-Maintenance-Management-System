"use client";

import React, { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Asset, Criticality, MaintenanceType, User } from "@/types/cmms";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface WorkOrderModalProps {
  open: boolean;
  onClose: () => void;
  assets: Asset[];
  users?: User[];
  defaultAssetId?: string;
  onCreated: () => void;
}

export function WorkOrderModal({
  open,
  onClose,
  assets,
  users = [],
  defaultAssetId = "",
  onCreated,
}: WorkOrderModalProps) {
  const [assetId, setAssetId] = useState(defaultAssetId || assets[0]?.id || "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [maintenanceType, setMaintenanceType] =
    useState<MaintenanceType>("corrective");
  const [priority, setPriority] = useState<Criticality>("high");
  const [assignedTo, setAssignedTo] = useState("");
  const [failureCode, setFailureCode] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAssetId = assetId || defaultAssetId || assets[0]?.id || "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssetId) {
      setError("Pilih aset terlebih dahulu.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await api.createWorkOrder({
        asset_id: selectedAssetId,
        title,
        description,
        maintenance_type: maintenanceType,
        priority,
        assigned_to: assignedTo || null,
        failure_code: failureCode,
        scheduled_date: scheduledDate || null,
      });
      setTitle("");
      setDescription("");
      setFailureCode("");
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create work order");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Work Order"
      subtitle="Buat tiket Corrective (laporan kerusakan), Preventive, atau Inspection."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-neutral-300">Target Asset</label>
          <select
            required
            value={selectedAssetId}
            onChange={(e) => setAssetId(e.target.value)}
            className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
          >
            <option value="">— Select Asset —</option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                [{a.asset_code}] {a.name} ({a.location_name || "No site"})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-neutral-300">Work Order Title</label>
          <Input
            required
            placeholder="Contoh: Hydraulic Hose Leak on Main Boom"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Type</label>
            <select
              value={maintenanceType}
              onChange={(e) => setMaintenanceType(e.target.value as MaintenanceType)}
              className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
            >
              <option value="corrective">Corrective (Breakdown)</option>
              <option value="preventive">Preventive (PM)</option>
              <option value="inspection">Inspection</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Criticality)}
              className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical (Marks Asset Down)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">
              Failure Code (Optional)
            </label>
            <Input
              placeholder="HYD-HOSE / ENG-TEMP"
              value={failureCode}
              onChange={(e) => setFailureCode(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">
              Scheduled Date
            </label>
            <Input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
            />
          </div>
        </div>

        {users.length > 0 && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">
              Assign Technician (Optional)
            </label>
            <select
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/12 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
            >
              <option value="">Unassigned (Open)</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name} ({u.role})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-neutral-300">
            Problem / Scope Description
          </label>
          <textarea
            rows={3}
            placeholder="Jelaskan gejala kerusakan, lokasi titik kebocoran, atau instruksi kerja..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-white/12 bg-[#0E0E11] p-3 text-sm text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? "Creating..." : "Create Work Order"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
