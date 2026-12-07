import * as React from "react";
import { cn } from "@/lib/utils";

interface NotchedCardProps extends React.HTMLAttributes<HTMLDivElement> {
  featured?: boolean;
  actions?: React.ReactNode;
}

/**
 * Signature CMMS card adapted from the Obsidian + Electric Orange reference:
 * rounded 24px surface with an obsidian top-right corner notch housing circular action buttons.
 */
export function NotchedCard({
  featured = false,
  actions,
  className,
  children,
  ...props
}: NotchedCardProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[24px] p-5 transition-all duration-200",
        featured
          ? "bg-gradient-to-br from-[#FFA947] to-[#FF9424] text-neutral-950 shadow-[0_12px_36px_-12px_rgba(255,159,56,0.38)]"
          : "border border-white/8 bg-[#151518] text-neutral-100 hover:border-white/16 hover:bg-[#18181C]",
        className
      )}
      {...props}
    >
      {actions && (
        <div
          className={cn(
            "absolute top-0 right-0 z-10 flex items-center gap-2 rounded-bl-[24px] bg-[#08080A] pt-1.5 pr-1.5 pb-2.5 pl-3"
          )}
        >
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}

interface CircleActionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

export function CircleActionButton({
  active = false,
  className,
  children,
  ...props
}: CircleActionProps) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-10 w-10 items-center justify-center rounded-full border transition-all cursor-pointer",
        active
          ? "border-[#FFA23A] bg-[#FFA23A]/15 text-[#FFA23A]"
          : "border-white/15 bg-[#121215] text-neutral-200 hover:border-[#FFA23A]/60 hover:text-white",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
