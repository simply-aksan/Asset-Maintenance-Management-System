import React from "react";
import {
  Boxes,
  Car,
  Cog,
  Factory,
  Truck,
  Zap,
} from "lucide-react";
import type { AssetCategory } from "@/types/cmms";
import { cn } from "@/lib/utils";

const categoryIconMap: Record<
  string,
  React.ComponentType<{ className?: string }>
> = {
  heavy_equipment: Truck,
  machinery: Cog,
  vehicle: Car,
  facility: Factory,
  electrical: Zap,
  other: Boxes,
};

const categoryShortLabel: Record<string, string> = {
  heavy_equipment: "Heavy Equip",
  machinery: "Machinery",
  vehicle: "Vehicle",
  facility: "Facility",
  electrical: "Electrical",
  other: "General",
};

export function shortCategoryLabel(cat: AssetCategory | string): string {
  return categoryShortLabel[cat] || cat;
}

export function AssetEmblem({
  category,
  status,
  className,
}: {
  category: AssetCategory | string;
  status?: string;
  className?: string;
}) {
  const Icon = categoryIconMap[category] || Boxes;
  return (
    <span
      className={cn(
        "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#1C1C22] text-zinc-200",
        className
      )}
    >
      <Icon className="h-[18px] w-[18px]" />
      {status && (
        <span
          className={cn(
            "absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#141417]",
            status === "down"
              ? "bg-[#FF5252]"
              : status === "under_maintenance"
              ? "bg-[#FFA23A]"
              : status === "operational"
              ? "bg-[#4ADE80]"
              : "bg-zinc-500"
          )}
        />
      )}
    </span>
  );
}
