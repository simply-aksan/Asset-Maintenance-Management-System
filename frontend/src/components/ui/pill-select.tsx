"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PillOption<T extends string = string> {
  value: T;
  label: string;
}

interface PillSelectProps<T extends string> {
  value: T;
  options: PillOption<T>[];
  onChange: (value: T) => void;
  inverted?: boolean;
  disabled?: boolean;
  className?: string;
}

export function PillSelect<T extends string>({
  value,
  options,
  onChange,
  inverted = false,
  disabled = false,
  className,
}: PillSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value);

  return (
    <div
      ref={rootRef}
      className={cn("relative inline-block", className)}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex h-8 w-full items-center justify-between gap-2 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50",
          inverted
            ? "border border-neutral-950/15 bg-neutral-950/12 text-neutral-950 hover:bg-neutral-950/18"
            : "border border-white/10 bg-[#0D0D10] text-neutral-200 hover:border-white/25 hover:text-white"
        )}
      >
        <span className="truncate">{current?.label || value}</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-150",
            open && "rotate-180"
          )}
        />
      </button>

      {open && (
        <div className="absolute right-0 bottom-full z-40 mb-1.5 min-w-[152px] overflow-hidden rounded-2xl border border-white/12 bg-[#16161B] p-1 shadow-2xl backdrop-blur-md">
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setOpen(false);
                  if (opt.value !== value) onChange(opt.value);
                }}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs transition-colors cursor-pointer",
                  selected
                    ? "bg-[#FFA23A]/15 font-semibold text-[#FFA23A]"
                    : "text-neutral-300 hover:bg-white/6 hover:text-white"
                )}
              >
                <span>{opt.label}</span>
                {selected && <Check className="h-3.5 w-3.5" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
