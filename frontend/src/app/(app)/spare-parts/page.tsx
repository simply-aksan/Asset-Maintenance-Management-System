"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Flame,
  Package,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/context/toast-context";
import { invalidateCache, useCachedQuery } from "@/lib/store";
import type { SparePart } from "@/types/cmms";
import { formatDateTime, formatIDR } from "@/lib/cmms-helpers";
import { CircleActionButton, NotchedCard } from "@/components/ui/notched-card";
import { DotMeter } from "@/components/ui/dot-meter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

const categoryPills = [
  { id: "all", label: "All" },
  { id: "low_stock", label: "Low Stock", icon: Flame },
  { id: "hydraulic", label: "Hydraulic" },
  { id: "filters", label: "Filters" },
  { id: "lubricants", label: "Lubricants" },
  { id: "mechanical", label: "Mechanical" },
];

export default function SparePartsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const canManage = user?.role === "admin" || user?.role === "manager";

  const { data: allParts, isLoading } = useCachedQuery("spare-parts:list", () =>
    api.listSpareParts()
  );
  const { data: transactions } = useCachedQuery("spare-parts:transactions", () =>
    api.listPartTransactions()
  );

  const [activeFilter, setActiveFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [partNumber, setPartNumber] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("hydraulic");
  const [unit, setUnit] = useState("pcs");
  const [qtyOnHand, setQtyOnHand] = useState("0");
  const [minStock, setMinStock] = useState("5");
  const [unitCost, setUnitCost] = useState("0");
  const [storageLoc, setStorageLoc] = useState("");
  const [supplier, setSupplier] = useState("");
  const [saving, setSaving] = useState(false);

  const [restockPart, setRestockPart] = useState<SparePart | null>(null);
  const [stockTxType, setStockTxType] = useState<"stock_in" | "adjustment">("stock_in");
  const [stockQty, setStockQty] = useState("10");
  const [stockCost, setStockCost] = useState("");
  const [stockNotes, setStockNotes] = useState("");
  const [restocking, setRestocking] = useState(false);

  // Instant 0ms local filtering & search
  const filteredParts = useMemo(() => {
    const list = allParts || [];
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (activeFilter === "low_stock" && !p.is_low_stock) return false;
      if (
        activeFilter !== "all" &&
        activeFilter !== "low_stock" &&
        p.category.toLowerCase() !== activeFilter
      ) {
        return false;
      }
      if (
        q &&
        !`${p.part_number} ${p.name} ${p.storage_location} ${p.supplier_name}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allParts, activeFilter, search]);

  const totalInventoryValue = useMemo(
    () => (allParts || []).reduce((sum, p) => sum + p.quantity_on_hand * p.unit_cost, 0),
    [allParts]
  );
  const lowStockCount = useMemo(
    () => (allParts || []).filter((p) => p.is_low_stock).length,
    [allParts]
  );

  const stockMeterLevel = (p: SparePart) => {
    if (p.quantity_on_hand <= 0) return 1;
    if (p.is_low_stock) return 2;
    if (p.min_stock_level > 0 && p.quantity_on_hand < p.min_stock_level * 1.5)
      return 3;
    if (p.min_stock_level > 0 && p.quantity_on_hand < p.min_stock_level * 2.5)
      return 4;
    return 5;
  };

  const handleCreatePart = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createSparePart({
        part_number: partNumber,
        name,
        category,
        unit,
        quantity_on_hand: Number(qtyOnHand) || 0,
        min_stock_level: Number(minStock) || 0,
        unit_cost: Number(unitCost) || 0,
        storage_location: storageLoc,
        supplier_name: supplier,
      });
      setPartNumber("");
      setName("");
      setQtyOnHand("0");
      setUnitCost("0");
      setStorageLoc("");
      setSupplier("");
      setCreateOpen(false);
      invalidateCache(["spare-parts:", "analytics:"]);
      toast({ tone: "success", title: "Spare part SKU registered" });
    } catch (err) {
      toast({
        tone: "error",
        title: "Failed to register SKU",
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const openRestock = (part: SparePart) => {
    setRestockPart(part);
    setStockTxType("stock_in");
    setStockQty("10");
    setStockCost(String(part.unit_cost));
    setStockNotes("");
  };

  // Hybrid Smart: strictly DB-confirmed stock transaction (< 5ms local)
  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockPart) return;
    setRestocking(true);
    try {
      const updated = await api.stockInSparePart(restockPart.id, {
        quantity: Number(stockQty),
        transaction_type: stockTxType,
        unit_cost: stockCost !== "" ? Number(stockCost) : undefined,
        notes: stockNotes,
      });
      setRestockPart(null);
      invalidateCache(["spare-parts:", "analytics:"]);
      toast({
        tone: "success",
        title: `${updated.part_number} stock updated`,
        description: `Balance: ${updated.quantity_on_hand} ${updated.unit}`,
      });
    } catch (err) {
      toast({
        tone: "error",
        title: "Stock update failed",
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setRestocking(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="font-display text-3xl font-bold tracking-[0.04em] uppercase text-white">
            SPARE PARTS
          </h1>
          {canManage && (
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Register SKU
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-6 sm:gap-8">
          <div className="flex items-end gap-2.5">
            <span className="font-display text-[38px] leading-[0.9] font-medium tracking-[-0.04em] tabular-nums text-white">
              {allParts?.length ?? 0}
            </span>
            <div className="flex flex-col items-start gap-1 pb-0.5">
              <span className="inline-flex h-[18px] items-center rounded-full bg-[#4ADE80]/18 px-2 text-[10px] font-semibold text-[#6EE798]">
                active
              </span>
              <span className="text-[12px] leading-none font-medium text-zinc-400">
                SKUs
              </span>
            </div>
          </div>

          <span className="hidden h-8 w-px bg-white/[0.08] sm:block" />

          <div className="flex items-end gap-2.5">
            <span className="font-display text-[38px] leading-[0.9] font-medium tracking-[-0.04em] tabular-nums text-white">
              {lowStockCount}
            </span>
            <div className="flex flex-col items-start gap-1 pb-0.5">
              <span className="inline-flex h-[18px] items-center rounded-full bg-[#FF4D4F]/20 px-2 text-[10px] font-semibold text-[#FF787A]">
                restock
              </span>
              <span className="text-[12px] leading-none font-medium text-zinc-400">
                Low Stock
              </span>
            </div>
          </div>

          <span className="hidden h-8 w-px bg-white/[0.08] sm:block" />

          <div className="flex flex-col items-start gap-0.5">
            <span className="font-display text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums text-[#FFA23A]">
              {formatIDR(totalInventoryValue)}
            </span>
            <span className="text-[11px] font-medium text-zinc-400">
              Stock Valuation
            </span>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {categoryPills.map((pill) => {
            const active = activeFilter === pill.id;
            const Icon = pill.icon;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setActiveFilter(pill.id)}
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
            placeholder="Instant search SKU, rack..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-full border border-white/10 bg-[#141417] pr-4 pl-9 text-xs text-white placeholder:text-neutral-500 focus:border-[#FFA23A] focus:outline-none"
          />
        </div>
      </div>

      {isLoading && !allParts ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-[24px] border border-white/[0.06] bg-[#141417]"
            />
          ))}
        </div>
      ) : filteredParts.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-white/10 bg-[#111114] p-12 text-center text-sm text-neutral-500">
          Tidak ada spare part yang cocok dengan filter ini.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredParts.map((part) => {
            const low = part.is_low_stock;
            return (
              <NotchedCard
                key={part.id}
                featured={low}
                actions={
                  canManage ? (
                    <CircleActionButton
                      active={low}
                      title="Restock / Adjust Inventory"
                      onClick={() => openRestock(part)}
                    >
                      <RefreshCw className="h-4 w-4" />
                    </CircleActionButton>
                  ) : undefined
                }
              >
                <div className="flex h-full flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "flex h-9 w-9 items-center justify-center rounded-full",
                          low
                            ? "bg-neutral-950 text-[#FFA23A]"
                            : "bg-white/[0.07] text-[#FFA23A]"
                        )}
                      >
                        <Package className="h-4 w-4" />
                      </span>
                      <div>
                        <span
                          className={cn(
                            "font-mono text-xs font-bold",
                            low ? "text-neutral-950" : "text-[#FFA23A]"
                          )}
                        >
                          {part.part_number}
                        </span>
                        <p
                          className={cn(
                            "text-[11px]",
                            low ? "text-neutral-950/75" : "text-neutral-500"
                          )}
                        >
                          {part.storage_location || "Warehouse"} ·{" "}
                          {part.supplier_name || "OEM"}
                        </p>
                      </div>
                    </div>

                    <h3
                      className={cn(
                        "font-display mt-3.5 pr-12 text-[16px] leading-[1.3] font-semibold tracking-[-0.015em]",
                        low ? "text-neutral-950" : "text-white"
                      )}
                    >
                      {part.name}
                    </h3>
                  </div>

                  <div className="space-y-3 border-t border-current/10 pt-3">
                    <div className="flex items-end justify-between">
                      <div>
                        <span
                          className={cn(
                            "block text-[10px] uppercase tracking-wider",
                            low ? "text-neutral-950/65" : "text-neutral-500"
                          )}
                        >
                          On Hand / Min
                        </span>
                        <p
                          className={cn(
                            "font-mono text-xl font-bold",
                            low ? "text-neutral-950" : "text-white"
                          )}
                        >
                          {part.quantity_on_hand.toLocaleString()}{" "}
                          <span className="text-xs font-normal opacity-75">
                            / {part.min_stock_level} {part.unit}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        <Badge variant={low ? "dark" : "success"}>
                          {low ? "LOW STOCK" : "IN STOCK"}
                        </Badge>
                        <DotMeter level={stockMeterLevel(part)} inverted={low} />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 capitalize",
                          low
                            ? "bg-neutral-950/12 text-neutral-950"
                            : "bg-white/[0.06] text-neutral-300"
                        )}
                      >
                        {part.category}
                      </span>
                      <span
                        className={cn(
                          "font-mono font-semibold",
                          low ? "text-neutral-950" : "text-neutral-200"
                        )}
                      >
                        {formatIDR(part.unit_cost)} / {part.unit}
                      </span>
                    </div>
                  </div>
                </div>
              </NotchedCard>
            );
          })}
        </div>
      )}

      {/* INVENTORY MOVEMENT LEDGER */}
      <Card>
        <CardHeader>
          <CardTitle>Inventory Movement Ledger</CardTitle>
          <CardDescription>
            Riwayat atomik keluar-masuk spare part (Stock In, WO Consumption, dan Adjustment).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(transactions?.length || 0) === 0 ? (
            <p className="text-sm text-neutral-500">Belum ada transaksi stok.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[11px] uppercase tracking-wider text-neutral-500">
                    <th className="py-3 pr-4">Date</th>
                    <th className="py-3 pr-4">Part</th>
                    <th className="py-3 pr-4">Type</th>
                    <th className="py-3 pr-4">Delta</th>
                    <th className="py-3 pr-4">Work Order</th>
                    <th className="py-3 pr-4">Actor</th>
                    <th className="py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {(transactions || []).slice(0, 20).map((tx) => {
                    const isOut = tx.quantity_delta < 0;
                    return (
                      <tr key={tx.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-4 font-mono text-neutral-400">
                          {formatDateTime(tx.created_at)}
                        </td>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-white">{tx.part_name}</p>
                          <p className="font-mono text-[10px] text-neutral-500">
                            {tx.part_number}
                          </p>
                        </td>
                        <td className="py-3 pr-4">
                          <Badge
                            variant={
                              tx.transaction_type === "stock_in"
                                ? "success"
                                : tx.transaction_type === "stock_out"
                                ? "warning"
                                : "info"
                            }
                            className="uppercase"
                          >
                            {tx.transaction_type.replace("_", " ")}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 font-mono font-semibold">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1",
                              isOut ? "text-[#FFA23A]" : "text-[#4ADE80]"
                            )}
                          >
                            {isOut ? (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowDownLeft className="h-3.5 w-3.5" />
                            )}
                            {tx.quantity_delta > 0 ? "+" : ""}
                            {tx.quantity_delta} {tx.unit}
                          </span>
                        </td>
                        <td className="py-3 pr-4 font-mono">
                          {tx.work_order_id && tx.wo_number ? (
                            <Link
                              href={`/work-orders?open=${tx.work_order_id}`}
                              className="text-[#FFA23A] hover:underline"
                            >
                              {tx.wo_number}
                            </Link>
                          ) : (
                            <span className="text-neutral-600">—</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-neutral-300">
                          {tx.performed_by_name}
                        </td>
                        <td className="py-3 text-neutral-500">{tx.notes || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register New Spare Part SKU"
        subtitle="Stok awal > 0 akan otomatis dicatat ke buku besar part_transactions."
      >
        <form onSubmit={handleCreatePart} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Part Number</label>
              <Input
                required
                placeholder="FLT-9920"
                value={partNumber}
                onChange={(e) => setPartNumber(e.target.value.toUpperCase())}
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Part Name</label>
              <Input
                required
                placeholder="Hydraulic Return Filter Element"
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
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 w-full rounded-xl border border-white/10 bg-[#0E0E11] px-3 text-sm text-white focus:border-[#FFA23A] focus:outline-none"
              >
                <option value="hydraulic">Hydraulic</option>
                <option value="filters">Filters</option>
                <option value="lubricants">Lubricants</option>
                <option value="mechanical">Mechanical</option>
                <option value="electrical">Electrical</option>
                <option value="general">General</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Unit</label>
              <Input
                required
                placeholder="pcs / liter / set"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Opening Qty</label>
              <Input
                type="number"
                min="0"
                step="0.5"
                value={qtyOnHand}
                onChange={(e) => setQtyOnHand(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Min Stock Alert</label>
              <Input
                type="number"
                min="0"
                step="0.5"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Unit Cost (IDR)</label>
              <Input
                type="number"
                min="0"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Warehouse Bin</label>
              <Input
                placeholder="Rack A-04"
                value={storageLoc}
                onChange={(e) => setStorageLoc(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">Supplier</label>
              <Input
                placeholder="Trakindo / United Tractors"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving..." : "Register SKU"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(restockPart)}
        onClose={() => setRestockPart(null)}
        title={restockPart ? `Update Stock — ${restockPart.part_number}` : "Update Stock"}
        subtitle={
          restockPart
            ? `${restockPart.name} · Tersedia ${restockPart.quantity_on_hand} ${restockPart.unit}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRestockSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setStockTxType("stock_in")}
              className={cn(
                "h-9 rounded-full text-xs font-semibold cursor-pointer",
                stockTxType === "stock_in"
                  ? "bg-[#4ADE80] text-neutral-950"
                  : "border border-white/10 bg-[#0E0E11] text-neutral-300"
              )}
            >
              Stock In (+Restock)
            </button>
            <button
              type="button"
              onClick={() => setStockTxType("adjustment")}
              className={cn(
                "h-9 rounded-full text-xs font-semibold cursor-pointer",
                stockTxType === "adjustment"
                  ? "bg-[#FFA23A] text-neutral-950"
                  : "border border-white/10 bg-[#0E0E11] text-neutral-300"
              )}
            >
              Manual Adjustment (+/-)
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">
                {stockTxType === "stock_in" ? "Quantity Added" : "Delta (+/-)"}
              </label>
              <Input
                type="number"
                step="0.5"
                required
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-neutral-300">
                Updated Unit Cost (IDR)
              </label>
              <Input
                type="number"
                min="0"
                value={stockCost}
                onChange={(e) => setStockCost(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-neutral-300">PO / Reference Notes</label>
            <Input
              placeholder="Contoh: PO-2026-8812 diterima gudang utama"
              value={stockNotes}
              onChange={(e) => setStockNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRestockPart(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="orange" disabled={restocking}>
              {restocking ? "Verifying..." : "Commit Stock Transaction"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
