"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Eye,
  EyeOff,
  Save,
  ShieldCheck,
  ExternalLink,
  Zap,
  Copy,
  Check,
  Info,
} from "lucide-react";
import { authedFetch } from "@/lib/auth/authedFetch";
import { useContentStore } from "@/lib/store/contentStore";
import { resolvePaymentProvider } from "@/lib/checkout/paymentProvider";

export function MidtransSettingsCard() {
  const plannerPaymentProvider = useContentStore((s) => s.content.pricing?.plannerPaymentProvider);
  const activeGateway = resolvePaymentProvider(plannerPaymentProvider);

  const [serverKey, setServerKey] = useState("");
  const [clientKey, setClientKey] = useState("");
  const [merchantId, setMerchantId] = useState("");
  const [isProduction, setIsProduction] = useState(false);
  const [showServerKey, setShowServerKey] = useState(false);

  const [status, setStatus] = useState<"healthy" | "unauthorized" | "error" | "unconfigured" | "loading">("loading");
  const [statusMessage, setStatusMessage] = useState("");
  const [keySource, setKeySource] = useState<"database" | "env" | "none">("none");
  const [serverKeyHint, setServerKeyHint] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error" | "info"; message: string } | null>(null);

  const [isChecking, setIsChecking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhook/midtrans`
      : "https://froyek.com/api/webhook/midtrans";

  const loadStatus = useCallback(async (forceCheck = false) => {
    try {
      setIsChecking(true);
      const res = await authedFetch(`/api/health/midtrans${forceCheck ? "?check=1" : ""}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (data) {
        setStatus(data.status || "unconfigured");
        setStatusMessage(typeof data.message === "string" ? data.message : "");
        setKeySource(data.source || "none");
        setServerKeyHint(typeof data.serverKeyHint === "string" ? data.serverKeyHint : "");
        if (typeof data.clientKey === "string" && data.clientKey) setClientKey(data.clientKey);
        if (typeof data.merchantId === "string" && data.merchantId) setMerchantId(data.merchantId);
        if (typeof data.isProduction === "boolean") setIsProduction(data.isProduction);
      }
    } catch {
      setStatus("error");
      setStatusMessage("Gagal memeriksa status koneksi Midtrans.");
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleTestKey = async () => {
    if (!serverKey.trim()) {
      setFeedback({ type: "error", message: "Masukkan Server Key Midtrans terlebih dahulu untuk diuji." });
      return;
    }

    try {
      setIsChecking(true);
      setFeedback(null);
      const res = await authedFetch("/api/health/midtrans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testOnly: true,
          serverKey: serverKey.trim(),
          clientKey: clientKey.trim(),
          merchantId: merchantId.trim(),
          isProduction,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && data.status === "healthy") {
        setFeedback({
          type: "success",
          message: `${data.message} Klik 'Simpan Kunci Midtrans' agar aktif di semua checkout.`,
        });
        setStatus("healthy");
        setStatusMessage(data.message);
      } else {
        setFeedback({
          type: "error",
          message: data.message || data.error || "Gagal memverifikasi kunci Midtrans.",
        });
        setStatus(data.status === "unauthorized" ? "unauthorized" : "error");
      }
    } catch (err: any) {
      setFeedback({ type: "error", message: err?.message || "Pengujian koneksi Midtrans gagal" });
    } finally {
      setIsChecking(false);
    }
  };

  const handleSaveKey = async () => {
    if (!serverKey.trim() || !clientKey.trim()) {
      setFeedback({
        type: "error",
        message: "Server Key dan Client Key Midtrans keduanya wajib diisi untuk popup Snap seamless.",
      });
      return;
    }

    try {
      setIsSaving(true);
      setFeedback(null);
      const res = await authedFetch("/api/health/midtrans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverKey: serverKey.trim(),
          clientKey: clientKey.trim(),
          merchantId: merchantId.trim(),
          isProduction,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setFeedback({
          type: "success",
          message: data.message || "Kredensial Midtrans berhasil disimpan!",
        });
        setStatus("healthy");
        setStatusMessage(data?.health?.message || "Koneksi Midtrans aktif.");
        setKeySource("database");
        setServerKeyHint(data?.health?.serverKeyHint || "");
        setServerKey("");
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("mayar-health-updated"));
        }
      } else {
        setFeedback({
          type: "error",
          message: data.message || data.error || "Gagal menyimpan kredensial Midtrans.",
        });
      }
    } catch (err: any) {
      setFeedback({ type: "error", message: err?.message || "Gagal menyimpan kredensial" });
    } finally {
      setIsSaving(false);
    }
  };

  const copyWebhookUrl = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const sourceLabel =
    keySource === "database"
      ? "Database Supabase"
      : keySource === "env"
        ? "Environment Server"
        : "Belum dikonfigurasi";

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-7 space-y-6 shadow-xs">
      <div className="border-b border-slate-100 dark:border-slate-800 pb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold border ${
                activeGateway === "midtrans"
                  ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                  : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
              }`}
            >
              Gateway Utama Aktif: {activeGateway === "midtrans" ? "Midtrans Snap (Default)" : activeGateway === "mayar" ? "Mayar" : "Lynk.id"}
            </span>
            <Link
              href="/admin/pricing"
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              Ubah Urutan Gateway →
            </Link>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                Midtrans Snap Payment Gateway (Default Utama)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Checkout seamless in-app popup (QRIS, VA BCA/Mandiri/BRI/BNI, GoPay, ShopeePay, Kartu) dengan fallback otomatis ke Mayar &rarr; Lynk.id.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {status === "healthy" ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-black">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>TERHUBUNG ({isProduction ? "PRODUCTION" : "SANDBOX"})</span>
            </div>
          ) : status === "unauthorized" ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-300 text-xs font-black">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>UNAUTHORIZED (401)</span>
            </div>
          ) : status === "loading" ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Memeriksa...</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-black">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>{status === "unconfigured" ? "SIAP DIPASANG (AUTO-FALLBACK AKTIF)" : "ERROR KONEKSI"}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void loadStatus(true)}
            disabled={isChecking}
            title="Cek ulang koneksi Midtrans"
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isChecking ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Sumber Kredensial
          </span>
          <span className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 block">
            {sourceLabel}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Hint Server Key
          </span>
          <span className="font-mono font-bold text-slate-800 dark:text-slate-200 mt-0.5 block truncate">
            {serverKeyHint || "Belum diisi"}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Detail Status
          </span>
          <span className="font-semibold text-slate-700 dark:text-slate-300 mt-0.5 block truncate" title={statusMessage}>
            {statusMessage || "Menunggu"}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-start gap-2.5 ${
            feedback.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
              : "bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800 text-red-900 dark:text-red-200"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{feedback.message}</span>
        </div>
      )}

      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
              Environment Midtrans
            </label>
            <select
              value={isProduction ? "production" : "sandbox"}
              onChange={(e) => setIsProduction(e.target.value === "production")}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 text-xs text-slate-900 dark:text-white"
            >
              <option value="sandbox">Sandbox (Uji Coba / Simulator)</option>
              <option value="production">Production Live (app.midtrans.com)</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
              Merchant ID (Opsional)
            </label>
            <input
              type="text"
              value={merchantId}
              onChange={(e) => setMerchantId(e.target.value)}
              placeholder="G123456789"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-2.5 px-3 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
            Client Key Midtrans (Untuk Snap.js Popup di Browser)
          </label>
          <input
            type="text"
            value={clientKey}
            onChange={(e) => setClientKey(e.target.value)}
            placeholder={isProduction ? "Mid-client-..." : "SB-Mid-client-..."}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-2.5 px-3.5 text-xs font-mono text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
            Server Key Midtrans (Rahasia — Disimpan di Server Cloud)
          </label>
          <div className="relative">
            <input
              type={showServerKey ? "text" : "password"}
              value={serverKey}
              onChange={(e) => setServerKey(e.target.value)}
              placeholder={isProduction ? "Mid-server-..." : "SB-Mid-server-..."}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl py-2.5 pl-3.5 pr-10 text-xs font-mono text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => setShowServerKey(!showServerKey)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showServerKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleTestKey()}
            disabled={isChecking || !serverKey.trim()}
            className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            <span>{isChecking ? "Menguji..." : "Uji Server Key"}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveKey()}
            disabled={isSaving || !serverKey.trim() || !clientKey.trim()}
            className="py-2.5 px-5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black shadow-md shadow-emerald-900/20 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? "Menyimpan..." : "Simpan Kunci Midtrans"}</span>
          </button>
        </div>
      </div>

      {/* Webhook Notification URL Box */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Payment Notification URL (Tempel di Midtrans Dashboard)</span>
          </span>
          <a
            href="https://dashboard.midtrans.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            <span>Buka Midtrans Dashboard</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
        <div className="flex items-center gap-2">
          <code className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-[11px] font-mono text-slate-800 dark:text-slate-200 truncate">
            {webhookUrl}
          </code>
          <button
            type="button"
            onClick={copyWebhookUrl}
            className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
          >
            {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedWebhook ? "Disalin" : "Salin"}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <span>
            Rantai Anti-Gagal Aktif: selama Server Key Midtrans belum diisi atau jika Midtrans gangguan, transaksi otomatis dialihkan ke <strong>Mayar &rarr; Lynk.id</strong> tanpa gagal bayar.
          </span>
        </p>
      </div>
    </div>
  );
}

