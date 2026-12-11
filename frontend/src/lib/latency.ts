"use client";

import { useEffect, useState } from "react";

export type LatencySource = "CLIENT_CACHE" | "API_HIT" | "API_MISS" | "OPTIMISTIC";

export interface LatencySample {
  source: LatencySource;
  clientMs: number;
  serverHeader?: string;
  endpoint: string;
  timestamp: number;
}

const listeners = new Set<() => void>();
let latestSample: LatencySample = {
  source: "CLIENT_CACHE",
  clientMs: 0.1,
  endpoint: "workspace",
  timestamp: Date.now(),
};
let historySamples: LatencySample[] = [];

export function recordLatency(sample: Omit<LatencySample, "timestamp">) {
  const full: LatencySample = { ...sample, timestamp: Date.now() };
  latestSample = full;
  historySamples = [full, ...historySamples].slice(0, 12);
  listeners.forEach((fn) => fn());
}

export function getLatencySnapshot() {
  return { latest: latestSample, history: historySamples };
}

export function useLatencyTelemetry() {
  const [snap, setSnap] = useState(getLatencySnapshot);

  useEffect(() => {
    const update = () => setSnap(getLatencySnapshot());
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  return snap;
}
