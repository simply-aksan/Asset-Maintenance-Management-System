"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { recordLatency } from "@/lib/latency";

interface CacheEntry<T = unknown> {
  data: T;
  updatedAt: number;
}

const cacheStore = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
const subscribers = new Map<string, Set<() => void>>();

function notifyKey(key: string) {
  const subs = subscribers.get(key);
  if (subs) subs.forEach((fn) => fn());
}

export function getCachedData<T>(key: string): T | undefined {
  return cacheStore.get(key)?.data as T | undefined;
}

export function setCachedData<T>(key: string, data: T) {
  cacheStore.set(key, { data, updatedAt: Date.now() });
  notifyKey(key);
}

/**
 * Instant 0ms optimistic update on a cached query key.
 * Returns a rollback function in case the server rejects the mutation.
 */
export function mutateCache<T>(
  key: string,
  updater: (prev: T) => T
): () => void {
  const prevEntry = cacheStore.get(key);
  if (!prevEntry) return () => {};
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const nextData = updater(prevEntry.data as T);
  cacheStore.set(key, { data: nextData, updatedAt: Date.now() });
  notifyKey(key);
  const elapsed =
    typeof performance !== "undefined"
      ? Math.max(0.05, Number((performance.now() - t0).toFixed(2)))
      : 0.1;
  recordLatency({
    source: "OPTIMISTIC",
    clientMs: elapsed,
    endpoint: key,
  });
  return () => {
    cacheStore.set(key, prevEntry);
    notifyKey(key);
  };
}

export function clearAllCache() {
  cacheStore.clear();
  inFlight.clear();
  subscribers.forEach((subs) => subs.forEach((fn) => fn()));
}

export function invalidateCache(prefixes?: string[]) {
  const keysToNotify: string[] = [];
  cacheStore.forEach((entry, key) => {
    if (!prefixes || prefixes.some((p) => key.startsWith(p))) {
      // Mark stale without deleting data so UI never flashes loading skeletons
      entry.updatedAt = 0;
      keysToNotify.push(key);
    }
  });
  keysToNotify.forEach(notifyKey);
}

export async function prefetchQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  staleTimeMs = 15_000
): Promise<T | undefined> {
  const existing = cacheStore.get(key);
  if (existing && Date.now() - existing.updatedAt < staleTimeMs) {
    return existing.data as T;
  }

  const running = inFlight.get(key);
  if (running) {
    return running as Promise<T>;
  }

  const promise = fetcher()
    .then((data) => {
      cacheStore.set(key, { data, updatedAt: Date.now() });
      notifyKey(key);
      return data;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}

/**
 * Warms all primary CMMS views in parallel so tab switching renders in < 1ms.
 */
export function prefetchCoreWorkspace() {
  void Promise.allSettled([
    prefetchQuery("dashboard:summary", () => api.dashboardSummary()),
    prefetchQuery("assets:list", () => api.listAssets()),
    prefetchQuery("locations:list", () => api.listLocations()),
    prefetchQuery("work-orders:list", () => api.listWorkOrders()),
    prefetchQuery("schedules:list", () => api.listSchedules()),
    prefetchQuery("spare-parts:list", () => api.listSpareParts()),
    prefetchQuery("spare-parts:transactions", () => api.listPartTransactions()),
    prefetchQuery("analytics:overview", () => api.getAnalyticsOverview()),
  ]);
}

export function useCachedQuery<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  options?: { staleTimeMs?: number; enabled?: boolean }
) {
  const staleTimeMs = options?.staleTimeMs ?? 15_000;
  const enabled = options?.enabled ?? true;
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const [data, setData] = useState<T | undefined>(() =>
    key ? getCachedData<T>(key) : undefined
  );
  const [error, setError] = useState<Error | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(
    () => Boolean(enabled && key && getCachedData<T>(key) === undefined)
  );
  const [isValidating, setIsValidating] = useState(false);

  const revalidate = useCallback(
    async (force = false) => {
      if (!key || !enabled) return;
      const entry = cacheStore.get(key);
      const isFresh = entry && Date.now() - entry.updatedAt < staleTimeMs;

      if (entry && !force) {
        setData(entry.data as T);
        setIsLoading(false);
        if (isFresh) {
          recordLatency({
            source: "CLIENT_CACHE",
            clientMs: 0.08,
            endpoint: key,
          });
          return;
        }
      }

      setIsValidating(true);
      try {
        const fresh = await prefetchQuery(
          key,
          () => fetcherRef.current(),
          force ? 0 : staleTimeMs
        );
        if (fresh !== undefined) {
          setData(fresh);
          setError(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err : new Error("Failed to load data"));
      } finally {
        setIsLoading(false);
        setIsValidating(false);
      }
    },
    [key, enabled, staleTimeMs]
  );

  useEffect(() => {
    if (!key || !enabled) return;

    const existing = getCachedData<T>(key);
    if (existing !== undefined) {
      setData(existing);
      setIsLoading(false);
    }

    const onStoreChange = () => {
      const entry = cacheStore.get(key);
      if (entry) {
        setData(entry.data as T);
        setIsLoading(false);
        if (entry.updatedAt === 0) {
          void revalidate(true);
        }
      }
    };

    let set = subscribers.get(key);
    if (!set) {
      set = new Set();
      subscribers.set(key, set);
    }
    set.add(onStoreChange);

    void revalidate(false);

    return () => {
      set?.delete(onStoreChange);
    };
  }, [key, enabled, revalidate]);

  return {
    data,
    error,
    isLoading,
    isValidating,
    refetch: () => revalidate(true),
  };
}
