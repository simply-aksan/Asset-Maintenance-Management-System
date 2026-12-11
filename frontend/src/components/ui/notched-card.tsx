import * as React from "react";
import { cn } from "@/lib/utils";

interface NotchedCardProps extends React.HTMLAttributes<HTMLDivElement> {
  featured?: boolean;
  actions?: React.ReactNode;
}

/**
 * Signature CMMS card with true smooth concave corner fillets inspired by the Obsidian + Orange reference.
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
        "relative rounded-[24px] p-5 transition-all duration-150 will-change-transform",
        featured
          ? "bg-gradient-to-br from-[#FFAA4C] via-[#FFA036] to-[#F58B1F] text-neutral-950 shadow-[0_14px_38px_-14px_rgba(255,159,56,0.42)]"
          : "border border-white/[0.06] bg-[#141417] text-neutral-100 hover:border-white/[0.13] hover:bg-[#17171B]",
        className
      )}
      {...props}
    >
      {actions && (
        <div className="absolute -top-px -right-px z-10 flex items-center gap-2 rounded-bl-[24px] bg-[#08080A] pt-1.5 pr-1.5 pb-2.5 pl-3">
          {/* Left concave fillet connecting top edge smoothly into notch */}
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="pointer-events-none absolute top-0 -left-[19px] h-5 w-5 text-[#08080A]"
          >
            <path d="M20 0H0C11.0457 0 20 8.9543 20 20V0Z" fill="currentColor" />
          </svg>
          {/* Bottom concave fillet connecting right edge smoothly into notch */}
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="pointer-events-none absolute -bottom-[19px] right-0 h-5 w-5 text-[#08080A]"
          >
            <path d="M20 0H0C11.0457 0 20 8.9543 20 20V0Z" fill="currentColor" />
          </svg>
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
        "inline-flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-150 cursor-pointer",
        active
          ? "border-[#FFA23A]/80 bg-[#FFA23A]/15 text-[#FFA23A] hover:bg-[#FFA23A] hover:text-neutral-950"
          : "border-white/12 bg-[#131317] text-neutral-300 hover:border-white/30 hover:bg-[#1C1C22] hover:text-white",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
