"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { authedFetch } from "@/lib/auth/authedFetch";
import type { ContentHubStatePayload } from "./types";

export interface ToastNotice {
  msg: string;
  tone: "emerald" | "amber" | "rose";
}

export function useContentHub() {
  const [data, setData] = useState<ContentHubStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string, tone: ToastNotice["tone"] = "emerald") => {
    setToast({ msg, tone });
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4200);
  }, []);

  const refreshState = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await authedFetch("/api/admin/content/state", {
        cache: "no-store",
        signal,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Gagal memuat data (${res.status})`);
      }
      setData(json as ContentHubStatePayload);
      setError(null);
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Gagal terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshState(controller.signal);
    return () => controller.abort();
  }, [refreshState]);

  const callAction = useCallback(
    async <T = any>(
      key: string,
      url: string,
      init: RequestInit,
      successMsg?: string,
    ): Promise<T | null> => {
      setBusyKey(key);
      try {
        const headers = new Headers(init.headers || {});
        if (init.body && !headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }
        const res = await authedFetch(url, { ...init, headers });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.ok === false) {
          throw new Error(json.error || `Permintaan gagal (${res.status})`);
        }
        await refreshState();
        if (successMsg) notify(successMsg, "emerald");
        return json as T;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Terjadi kesalahan.";
        notify(msg, "rose");
        return null;
      } finally {
        setBusyKey(null);
      }
    },
    [notify, refreshState],
  );

  return {
    data,
    loading,
    busyKey,
    error,
    toast,
    notify,
    refreshState,
    callAction,
  };
}

