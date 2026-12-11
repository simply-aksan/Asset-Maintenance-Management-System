"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getStoredToken, setStoredToken } from "@/lib/api";
import { clearAllCache, prefetchCoreWorkspace } from "@/lib/store";
import type { User } from "@/types/cmms";

const USER_CACHE_KEY = "cmms_cached_user";

function getCachedUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function setCachedUser(u: User | null) {
  if (typeof window === "undefined") return;
  if (u) {
    window.localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
  } else {
    window.localStorage.removeItem(USER_CACHE_KEY);
  }
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    department: string;
  }) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Instant synchronous hydration from localStorage to eliminate session-check flicker
  const [user, setUser] = useState<User | null>(() => {
    const token = getStoredToken();
    return token ? getCachedUser() : null;
  });
  const [loading, setLoading] = useState<boolean>(() => {
    const token = getStoredToken();
    if (!token) return false;
    return getCachedUser() === null;
  });

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setCachedUser(null);
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const profile = await api.me(token);
      setCachedUser(profile);
      setUser(profile);
      prefetchCoreWorkspace();
    } catch {
      setStoredToken(null);
      setCachedUser(null);
      clearAllCache();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getStoredToken()) {
      prefetchCoreWorkspace();
    }
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setStoredToken(res.token);
    setCachedUser(res.user);
    setUser(res.user);
    prefetchCoreWorkspace();
  }, []);

  const register = useCallback(
    async (payload: {
      full_name: string;
      email: string;
      password: string;
      department: string;
    }) => {
      const res = await api.register(payload);
      setStoredToken(res.token);
      setCachedUser(res.user);
      setUser(res.user);
      prefetchCoreWorkspace();
    },
    []
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setCachedUser(null);
    clearAllCache();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
