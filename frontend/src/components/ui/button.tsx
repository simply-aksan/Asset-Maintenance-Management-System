import * as React from "react";
import { cn } from "@/lib/utils";

type ButtonVariant =
  | "primary"
  | "orange"
  | "outline"
  | "ghost"
  | "danger"
  | "dark";
type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  // Crisp pure white pill button (reference "+ New Task" signature)
  primary:
    "bg-white text-neutral-950 hover:bg-neutral-200 active:bg-neutral-300 font-semibold shadow-sm",
  // Signature Electric Orange accent button
  orange:
    "bg-[#FFA23A] text-neutral-950 hover:bg-[#FFB25A] active:bg-[#EE8E24] font-semibold shadow-sm",
  // Elevated charcoal pill
  dark:
    "bg-[#1C1C21] text-neutral-100 border border-white/10 hover:bg-[#25252B] hover:border-white/20",
  outline:
    "border border-white/15 bg-transparent text-neutral-200 hover:bg-white/8 hover:border-white/25",
  ghost: "text-neutral-300 hover:bg-white/8 hover:text-white",
  danger: "bg-rose-500/90 text-white hover:bg-rose-500",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3.5 text-xs rounded-full",
  md: "h-10 px-5 text-sm rounded-full",
  lg: "h-11 px-6 text-sm rounded-full",
  icon: "h-9 w-9 rounded-full p-0",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center gap-2 font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-45",
          variantClasses[variant],
          sizeClasses[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
