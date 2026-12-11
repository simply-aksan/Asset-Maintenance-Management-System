"use client";

import React, { useState } from "react";
import { Gauge, X } from "lucide-react";
import { useLatencyTelemetry } from "@/lib/latency";
import { cn } from "@/lib/utils";

export function LatencyPill() {
  const { latest, history } = useLatencyTelemetry();
  const [expanded, setExpanded] = useState(false);
  const [hidden, setHidden] = useState(false);

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        title="Show Latency Telemetry"
        className="fixed bottom-4 left-4 z-40 flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-[#141418]/90 text-neutral-500 hover:border-[#FFA23A]/50 hover:text-[#FFA23A] cursor-pointer"
      >
        <Gauge className="h-3.5 w-3.5" />
      </button>
    );
  }

  const seconds = (latest.clientMs / 1000).toFixed(4);
  const isFast = latest.clientMs < 10;

  return (
    <div className="fixed bottom-4 left-4 z-40">
      {expanded && (
        <div className="mb-2 w-72 rounded-2xl border border-white/10 bg-[#121216]/95 p-3.5 shadow-2xl backdrop-blur-md">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#FFA23A]">
              Zero-Delay Telemetry
            </span>
            <button
              type="button"
              onClick={() => setHidden(true)}
              className="rounded-full p-1 text-neutral-500 hover:text-white cursor-pointer"
              title="Minimize pill"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="space-y-1.5">
            {history.slice(0, 6).map((item, idx) => (
              <div
                key={`${item.timestamp}-${idx}`}
                className="flex items-center justify-between rounded-lg bg-white/[0.03] px-2.5 py-1.5 font-mono text-[10px]"
              >
                <span className="max-w-[130px] truncate text-neutral-400">
                  {item.endpoint}
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "rounded px-1 py-0.5 text-[9px] font-bold",
                      item.source === "CLIENT_CACHE" || item.source === "OPTIMISTIC"
                        ? "bg-[#4ADE80]/15 text-[#4ADE80]"
                        : item.source === "API_HIT"
                        ? "bg-[#FFA23A]/15 text-[#FFA23A]"
                        : "bg-sky-400/15 text-sky-300"
                    )}
                  >
                    {item.source === "CLIENT_CACHE"
                      ? "MEM"
                      : item.source === "OPTIMISTIC"
                      ? "OPT"
                      : item.source === "API_HIT"
                      ? "HIT"
                      : "DB"}
                  </span>
                  <span className="text-white">
                    {(item.clientMs / 1000).toFixed(4)}s
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#121216]/90 px-3 py-1.5 font-mono text-[11px] text-neutral-300 shadow-lg backdrop-blur-md transition-colors hover:border-white/25 hover:text-white cursor-pointer"
        title="Click to inspect live request & cache latency"
      >
        <span
          className={cn(
            "h-2 w-2 rounded-full",
            isFast ? "bg-[#4ADE80]" : "bg-[#FFA23A]"
          )}
        />
        <span className="font-semibold text-white">{seconds}s</span>
        <span className="text-[10px] text-neutral-500">
          {latest.source === "CLIENT_CACHE"
            ? "MEM"
            : latest.source === "OPTIMISTIC"
            ? "OPT"
            : latest.serverHeader
            ? `API ${latest.serverHeader}`
            : "LIVE"}
        </span>
      </button>
    </div>
  );
}
