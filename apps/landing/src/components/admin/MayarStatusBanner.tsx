"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw, ArrowRight, X } from "lucide-react";
import { authedFetch } from "@/lib/auth/authedFetch";

export function MayarStatusBanner() {
  const [status, setStatus] = useState<"healthy" | "unauthorized" | "error" | "unconfigured" | "loading">("loading");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [isChecking, setIsChecking] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const fetchHealth = useCallback(async (forceCheck = false) => {
    try {
      setIsChecking(true);
      const res = await authedFetch(`/api/health/mayar${forceCheck ? "?check=1" : ""}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (data?.status) {
        setStatus(data.status);
        setStatusMessage(typeof data.message === "string" ? data.message : "");
      }
    } catch {
      setStatus("error");
      setStatusMessage("Gagal memeriksa koneksi Mayar.");
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void fetchHealth(false);
    // Pengecekan berkala setiap 5 menit
    const interval = setInterval(() => {
      void fetchHealth(false);
    }, 5 * 60 * 1000);
    const handleMayarUpdated = () => {
      setDismissed(false);
      void fetchHealth(false);
    };
    window.addEventListener("mayar-health-updated", handleMayarUpdated);
    return () => {
      clearInterval(interval);
      window.removeEventListener("mayar-health-updated", handleMayarUpdated);
    };
  }, [fetchHealth]);

  if (dismissed || status === "healthy" || status === "loading") {
    return null;
  }

  const isUnauthorized = status === "unauthorized";
  const isUnconfigured = status === "unconfigured";

  return (
    <div className="bg-red-600 text-white px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm font-medium shadow-md relative z-20 transition-all flex flex-wrap items-center justify-between gap-2 border-b border-red-700">
      <div className="flex items-start sm:items-center gap-2.5 flex-1 min-w-0">
        <div className="p-1 rounded-lg bg-red-700/80 shrink-0 animate-pulse mt-0.5 sm:mt-0">
          <AlertTriangle className="w-4 h-4 text-amber-300" />
        </div>
        <div className="min-w-0">
          <span className="font-extrabold tracking-wide uppercase mr-1.5 text-amber-200">
            {isUnauthorized
              ? "Mayar 401 Unauthorized"
              : isUnconfigured
                ? "Mayar Belum Terkonfigurasi"
                : "Koneksi Mayar Bermasalah"}
          </span>
          <span className="text-white/90 break-words">
            {statusMessage ||
              (isUnauthorized
                ? "API Key Mayar kedaluwarsa/tidak valid. Pembeli otomatis dialihkan ke Fallback."
                : "Gateway pembayaran Mayar belum aktif atau mengalami gangguan.")}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Link
          href="/admin/settings?tab=payment"
          className="inline-flex items-center gap-1 px-3 py-1 bg-white hover:bg-red-50 text-red-700 font-extrabold rounded-lg transition-all shadow-sm active:scale-95 text-xs cursor-pointer"
        >
          <span>Perbarui API Key</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>

        <button
          type="button"
          onClick={() => void fetchHealth(true)}
          disabled={isChecking}
          title="Cek ulang status Mayar"
          className="p-1.5 rounded-lg bg-red-700/70 hover:bg-red-700 text-white transition-all cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
        </button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          title="Tutup pemberitahuan sementara"
          className="p-1.5 rounded-lg hover:bg-red-700/60 text-white/80 hover:text-white transition-all cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
