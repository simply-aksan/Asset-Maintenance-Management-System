import type { AssetCategory, AssetStatus, Criticality, WorkOrderStatus } from "@/types/cmms";

export function assetHealthDots(status: AssetStatus, criticality: Criticality): number {
  if (status === "down") return 1;
  if (status === "under_maintenance") return 2;
  if (status === "retired") return 1;
  if (criticality === "critical") return 4;
  return 5;
}

export function priorityDots(priority: Criticality): number {
  switch (priority) {
    case "critical":
      return 5;
    case "high":
      return 4;
    case "medium":
      return 3;
    default:
      return 2;
  }
}

export function formatCategory(cat: AssetCategory | string): string {
  return cat
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function formatStatus(status: AssetStatus | WorkOrderStatus | string): string {
  return status
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function statusBadgeVariant(
  status: AssetStatus | WorkOrderStatus | string
): "success" | "warning" | "danger" | "info" | "neutral" {
  switch (status) {
    case "operational":
    case "completed":
      return "success";
    case "under_maintenance":
    case "in_progress":
    case "on_hold":
      return "warning";
    case "down":
    case "critical":
      return "danger";
    case "assigned":
    case "open":
      return "info";
    default:
      return "neutral";
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}
