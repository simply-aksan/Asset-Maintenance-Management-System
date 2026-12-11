"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  Clock,
  DollarSign,
  Package,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { api } from "@/lib/api";
import { useCachedQuery } from "@/lib/store";
import {
  formatCategory,
  formatIDR,
  formatStatus,
  statusBadgeVariant,
} from "@/lib/cmms-helpers";
import { CircleActionButton, NotchedCard } from "@/components/ui/notched-card";
import { DotMeter } from "@/components/ui/dot-meter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

function formatCompactIDR(val: number): string {
  if (val >= 1_000_000_000) return `Rp ${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `Rp ${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `Rp ${(val / 1_000).toFixed(0)}K`;
  return `Rp ${Math.round(val)}`;
}

export default function AnalyticsPage() {
  const { data, isLoading, isValidating, refetch } = useCachedQuery(
    "analytics:overview",
    () => api.getAnalyticsOverview()
  );

  const maxMonthlyTotal = Math.max(
    ...(data?.monthly_trend.map((m) => m.total_cost) || [1]),
    1
  );
  const maxAssetTotal = Math.max(
    ...(data?.top_cost_assets.map((a) => a.total_cost) || [1]),
    1
  );
  const maxCategoryTotal = Math.max(
    ...(data?.by_asset_category.map((c) => c.total_cost) || [1]),
    1
  );

  const totalCost = data?.total_maintenance_cost || 0;
  const partsPct = totalCost > 0 ? ((data?.total_parts_cost || 0) / totalCost) * 100 : 0;
  const laborPct = totalCost > 0 ? ((data?.total_labor_cost || 0) / totalCost) * 100 : 0;
  const vendorPct = totalCost > 0 ? ((data?.total_vendor_cost || 0) / totalCost) * 100 : 0;

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-[0.04em] uppercase text-white">
            COST ANALYTICS
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Ringkasan finansial pemeliharaan, tren biaya 6 bulan, rasio PM vs CM, MTTR, dan peringkat aset.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {data && (
            <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#141417] px-4 py-2 text-xs text-neutral-300">
              <Package className="h-3.5 w-3.5 text-[#FFA23A]" />
              Stock Value:{" "}
              <strong className="font-mono text-white">
                {formatIDR(data.inventory_value)}
              </strong>
              {data.low_stock_skus > 0 && (
                <Badge variant="danger">{data.low_stock_skus} Low</Badge>
              )}
            </div>
          )}
          <Button variant="dark" size="sm" onClick={() => void refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isValidating ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </section>

      {isLoading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-[24px] border border-white/[0.06] bg-[#141417]"
            />
          ))}
        </div>
      ) : data ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <NotchedCard featured>
              <div className="flex h-full flex-col justify-between gap-5">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-950 text-[#FFA23A]">
                    <DollarSign className="h-4 w-4" />
                  </span>
                  <Badge variant="dark">CUMULATIVE SPEND</Badge>
                </div>
                <div>
                  <p className="font-display text-[26px] leading-tight font-bold tracking-[-0.03em] tabular-nums text-neutral-950">
                    {formatIDR(data.total_maintenance_cost)}
                  </p>
                  <p className="mt-1 text-xs font-medium text-neutral-950/75">
                    {data.total_work_orders} Work Orders ({data.completed_work_orders} completed)
                  </p>
                </div>
              </div>
            </NotchedCard>

            <NotchedCard>
              <div className="flex h-full flex-col justify-between gap-5">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-[#4ADE80]">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <DotMeter level={Math.max(1, Math.round(data.pm_ratio_percent / 20))} />
                </div>
                <div>
                  <div className="flex items-baseline gap-2">
                    <p className="font-display text-[38px] leading-none font-medium tracking-[-0.04em] tabular-nums text-white">
                      {data.pm_ratio_percent}%
                    </p>
                    <span className="text-xs text-[#4ADE80]">Preventive</span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-neutral-500">
                    {data.preventive_count} PM vs {data.corrective_count} Corrective
                  </p>
                </div>
              </div>
            </NotchedCard>

            <NotchedCard>
              <div className="flex h-full flex-col justify-between gap-5">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-sky-400">
                    <TrendingUp className="h-4 w-4" />
                  </span>
                  <Badge variant="info">MTTR</Badge>
                </div>
                <div>
                  <div className="flex items-baseline gap-2">
                    <p className="font-display text-[38px] leading-none font-medium tracking-[-0.04em] tabular-nums text-white">
                      {data.avg_mttr_hours}
                    </p>
                    <span className="text-xs text-neutral-500">hrs / repair</span>
                  </div>
                  <p className="mt-1 text-xs text-neutral-500">
                    Mean Time To Repair
                  </p>
                </div>
              </div>
            </NotchedCard>

            <NotchedCard>
              <div className="flex h-full flex-col justify-between gap-5">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-rose-400">
                    <Clock className="h-4 w-4" />
                  </span>
                  <Badge variant="danger">DOWNTIME</Badge>
                </div>
                <div>
                  <div className="flex items-baseline gap-2">
                    <p className="font-display text-[38px] leading-none font-medium tracking-[-0.04em] tabular-nums text-white">
                      {(data.total_downtime_minutes / 60).toFixed(1)}
                    </p>
                    <span className="text-xs text-neutral-500">hours total</span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-neutral-500">
                    {data.total_downtime_minutes.toLocaleString()} minutes logged
                  </p>
                </div>
              </div>
            </NotchedCard>
          </section>

          <section className="grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <BarChart3 className="h-4 w-4 text-[#FFA23A]" />
                      6-Month Maintenance Cost Trend
                    </CardTitle>
                    <CardDescription>
                      Perbandingan Spare Parts, Internal Labor, dan External Vendor per bulan.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-neutral-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#FFA23A]" />
                      Parts
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-white" />
                      Labor
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                      Vendor
                    </span>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid h-64 grid-cols-6 items-end gap-3 pt-6">
                  {data.monthly_trend.map((pt) => {
                    const totalH = Math.max(
                      (pt.total_cost / maxMonthlyTotal) * 100,
                      pt.total_cost > 0 ? 10 : 2
                    );
                    const pShare =
                      pt.total_cost > 0 ? (pt.parts_cost / pt.total_cost) * 100 : 0;
                    const lShare =
                      pt.total_cost > 0 ? (pt.labor_cost / pt.total_cost) * 100 : 0;
                    const vShare =
                      pt.total_cost > 0 ? (pt.vendor_cost / pt.total_cost) * 100 : 0;

                    return (
                      <div
                        key={pt.month}
                        className="group flex h-full flex-col items-center justify-end gap-2"
                      >
                        <span className="font-mono text-[10px] text-neutral-500 transition-colors group-hover:text-[#FFA23A]">
                          {pt.total_cost > 0 ? formatCompactIDR(pt.total_cost) : "Rp 0"}
                        </span>

                        <div className="flex w-full max-w-[52px] flex-1 items-end">
                          <div
                            className="flex w-full flex-col-reverse overflow-hidden rounded-t-xl border border-white/[0.08] bg-[#0D0D10] transition-all duration-150 group-hover:border-[#FFA23A]/60"
                            style={{ height: `${totalH}%` }}
                            title={`${pt.label}: Parts ${formatIDR(pt.parts_cost)} | Labor ${formatIDR(pt.labor_cost)} | Vendor ${formatIDR(pt.vendor_cost)}`}
                          >
                            {pShare > 0 && (
                              <div className="w-full bg-[#FFA23A]" style={{ height: `${pShare}%` }} />
                            )}
                            {lShare > 0 && (
                              <div className="w-full bg-white" style={{ height: `${lShare}%` }} />
                            )}
                            {vShare > 0 && (
                              <div className="w-full bg-sky-400" style={{ height: `${vShare}%` }} />
                            )}
                          </div>
                        </div>

                        <div className="text-center">
                          <p className="font-mono text-xs font-medium text-neutral-200">
                            {pt.label}
                          </p>
                          <p className="font-mono text-[10px] text-neutral-500">
                            {pt.wo_count} WO
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Cost Structure &amp; PM vs CM</CardTitle>
                <CardDescription>Komposisi biaya &amp; tipe pemeliharaan</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-3">
                  {[
                    {
                      label: "Spare Parts",
                      amount: data.total_parts_cost,
                      pct: partsPct,
                      barClass: "bg-[#FFA23A]",
                    },
                    {
                      label: "Internal Labor",
                      amount: data.total_labor_cost,
                      pct: laborPct,
                      barClass: "bg-white",
                    },
                    {
                      label: "External Vendor",
                      amount: data.total_vendor_cost,
                      pct: vendorPct,
                      barClass: "bg-sky-400",
                    },
                  ].map((row) => (
                    <div key={row.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-300">{row.label}</span>
                        <span className="font-mono font-semibold text-white">
                          {formatIDR(row.amount)}{" "}
                          <span className="text-neutral-500">({row.pct.toFixed(0)}%)</span>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className={`h-full rounded-full ${row.barClass}`}
                          style={{ width: `${Math.min(100, row.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2.5 border-t border-white/[0.06] pt-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    Spend by Maintenance Type
                  </p>
                  {data.by_maintenance_type.map((t) => (
                    <div
                      key={t.maintenance_type}
                      className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-[#0D0D10] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold uppercase text-white">
                          {t.maintenance_type}
                        </p>
                        <p className="font-mono text-[10px] text-neutral-500">
                          {t.wo_count} Work Orders
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[#FFA23A]">
                        {formatIDR(t.total_cost)}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Top Maintenance Cost Assets</CardTitle>
                <CardDescription>
                  Unit dengan total biaya pemeliharaan tertinggi (Parts + Labor + Vendor).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.06] text-[11px] uppercase tracking-wider text-neutral-500">
                        <th className="py-3 pr-4">Asset</th>
                        <th className="py-3 pr-4">Status</th>
                        <th className="py-3 pr-4">WOs / Down</th>
                        <th className="py-3 pr-4">Parts + Labor</th>
                        <th className="py-3 pr-4">Total Cost</th>
                        <th className="py-3 text-right">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {data.top_cost_assets.map((asset) => {
                        const intensity = Math.max(
                          1,
                          Math.ceil((asset.total_cost / maxAssetTotal) * 5)
                        );
                        return (
                          <tr key={asset.asset_id} className="hover:bg-white/[0.02]">
                            <td className="py-3.5 pr-4">
                              <div className="flex items-center gap-2.5">
                                <span className="rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[11px] font-bold text-[#FFA23A]">
                                  {asset.asset_code}
                                </span>
                                <div>
                                  <p className="font-medium text-white">
                                    {asset.asset_name}
                                  </p>
                                  <p className="text-[10px] text-neutral-500">
                                    {formatCategory(asset.category)}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 pr-4">
                              <Badge variant={statusBadgeVariant(asset.status)}>
                                {formatStatus(asset.status)}
                              </Badge>
                            </td>
                            <td className="py-3.5 pr-4 font-mono text-neutral-300">
                              {asset.wo_count} WO · {(asset.downtime_minutes / 60).toFixed(1)}h
                            </td>
                            <td className="py-3.5 pr-4 font-mono text-neutral-400">
                              {formatCompactIDR(asset.parts_cost)} +{" "}
                              {formatCompactIDR(asset.labor_cost)}
                            </td>
                            <td className="py-3.5 pr-4">
                              <div className="flex flex-col gap-1">
                                <span className="font-mono font-bold text-white">
                                  {formatIDR(asset.total_cost)}
                                </span>
                                <DotMeter level={intensity} />
                              </div>
                            </td>
                            <td className="py-3.5 text-right">
                              <Link href={`/assets/${asset.asset_id}`}>
                                <CircleActionButton className="h-8 w-8">
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </CircleActionButton>
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Spend by Asset Category</CardTitle>
                <CardDescription>Distribusi biaya berdasarkan tipe armada</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.by_asset_category.map((cat) => {
                  const pct = (cat.total_cost / maxCategoryTotal) * 100;
                  return (
                    <div key={cat.category} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <div>
                          <p className="font-medium text-white">
                            {formatCategory(cat.category)}
                          </p>
                          <p className="font-mono text-[10px] text-neutral-500">
                            {cat.asset_count} units · {cat.wo_count} WOs
                          </p>
                        </div>
                        <span className="font-mono font-bold text-[#FFA23A]">
                          {formatIDR(cat.total_cost)}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#FF9F38] to-[#FFD08A]"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </section>
        </>
      ) : null}
    </div>
  );
}
