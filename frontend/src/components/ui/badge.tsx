import * as React from "react";
import { cn } from "@/lib/utils";

type BadgeVariant = "neutral" | "success" | "warning" | "danger" | "info" | "dark";

const styles: Record<BadgeVariant, string> = {
  neutral: "bg-white/8 text-neutral-300 border-white/10",
  dark: "bg-black/20 text-neutral-900 border-black/15",
  success: "bg-[#4ADE80]/15 text-[#6EE798] border-[#4ADE80]/30",
  warning: "bg-[#FFA23A]/15 text-[#FFB766] border-[#FFA23A]/35",
  danger: "bg-rose-500/15 text-rose-400 border-rose-500/35",
  info: "bg-sky-400/15 text-sky-300 border-sky-400/30",
};

export function Badge({
  className,
  variant = "neutral",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}
