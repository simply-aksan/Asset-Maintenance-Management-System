import { cn } from "@/lib/utils";

interface DotMeterProps {
  /** 1 to 5 filled dots */
  level: number;
  /** Optional tone override */
  inverted?: boolean;
  className?: string;
}

const dotPalette = [
  "bg-[#FF5A5F]", // 1: coral red
  "bg-[#FF8A3D]", // 2: orange
  "bg-[#FACC15]", // 3: amber yellow
  "bg-[#84CC16]", // 4: lime
  "bg-[#4ADE80]", // 5: emerald green
];

/**
 * 5-dot visual health / priority meter inspired by the reference design.
 */
export function DotMeter({ level, inverted = false, className }: DotMeterProps) {
  const clamped = Math.max(0, Math.min(5, Math.round(level)));
  return (
    <div className={cn("inline-flex items-center gap-1.5", className)}>
      {[0, 1, 2, 3, 4].map((idx) => {
        const active = idx < clamped;
        return (
          <span
            key={idx}
            className={cn(
              "h-2 w-2 rounded-full transition-colors",
              active
                ? dotPalette[idx]
                : inverted
                ? "bg-black/20"
                : "bg-white/15"
            )}
          />
        );
      })}
    </div>
  );
}
