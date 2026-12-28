"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CreditCard,
  Megaphone,
  MessageSquare,
  Sparkles,
  RefreshCw,
  AlertTriangle,
  X,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  Sun,
  Moon,
  Activity,
  Settings,
} from "lucide-react";
import { useUIStore } from "@/lib/store/uiStore";
import { useContentStore } from "@/lib/store/contentStore";
import { resolvePaymentProvider } from "@/lib/checkout/paymentProvider";
import { cn } from "@/lib/utils/cn";
import { AdminNotificationCenter } from "@/components/admin/AdminNotificationCenter";
import { authedFetch } from "@/lib/auth/authedFetch";

interface IntegrationStatus {
  connected: boolean;
  name: string;
  message: string;
}

interface HealthResponse {
  ok: boolean;
  allConnected: boolean;
  integrations: {
    midtrans?: IntegrationStatus;
    mayar: IntegrationStatus;
    meta: IntegrationStatus;
    wa: IntegrationStatus;
    ai: IntegrationStatus;
    timestamp: string;
  };
}

export function AdminTopBar({
  onOpenMobileSidebar,
}: {
  onOpenMobileSidebar?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isAdminSidebarOpen = useUIStore((s) => s.isAdminSidebarOpen);
  const toggleAdminSidebar = useUIStore((s) => s.toggleAdminSidebar);
  const adminTheme = useUIStore((s) => s.adminTheme);
  const toggleAdminTheme = useUIStore((s) => s.toggleAdminTheme);
  const plannerPaymentProvider = useContentStore((s) => s.content.pricing?.plannerPaymentProvider);
  const activeGateway = resolvePaymentProvider(plannerPaymentProvider);

  const [loading, setLoading] = useState(false);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [healthData, setHealthData] = useState<HealthResponse["integrations"]>({
    midtrans: { connected: false, name: "Midtrans", message: "Memeriksa..." },
    mayar: { connected: true, name: "Mayar", message: "Memeriksa..." },
    meta: { connected: true, name: "Meta Ads", message: "Memeriksa..." },
    wa: { connected: true, name: "WhatsApp", message: "Memeriksa..." },
    ai: { connected: true, name: "AI Engine", message: "Memeriksa..." },
    timestamp: new Date().toISOString(),
  });

  // Tentukan nama halaman berdasarkan rute aktif
  const getPageTitle = (path: string): string => {
    if (path === "/admin") return "Dashboard";
    if (path.startsWith("/admin/winning-engine")) return "Winning Engine (5 Pilar)";
    if (path.startsWith("/admin/marketing")) return "Ads Manager";
    if (path.startsWith("/admin/crm-template")) return "Template WhatsApp";
    if (path.startsWith("/admin/crm")) return "CRM";
    if (path.startsWith("/admin/analytics")) return "Page Analytic";
    if (path.startsWith("/admin/settings")) return "Page Setup";
    if (path.startsWith("/admin/froyek/pesanan")) return "Pesanan Froyek";
    if (path.startsWith("/admin/froyek")) return "Landing Froyek";
    if (path.startsWith("/admin/whatsapp")) return "Bot WhatsApp";
    if (path.startsWith("/admin/pricing")) return "Pricing & Gateway";
    if (path.startsWith("/admin/readiness")) return "Readiness Command Center";
    if (path.startsWith("/admin/konten")) return "Konten Landing";
    if (path.startsWith("/admin/seo")) return "SEO & Tracking";
    return "Admin";
  };

  const pageTitle = getPageTitle(pathname);

  const checkIntegrations = useCallback(async (triggerAlertOnFail = false) => {
    setLoading(true);
    try {
      const res = await authedFetch("/api/health/integrations", { cache: "no-store" });
      if (res.ok) {
        const data: HealthResponse = await res.json();
        if (data && data.integrations) {
          setHealthData(data.integrations);
          if (triggerAlertOnFail && !data.allConnected) {
            setShowWarningModal(true);
          }
        }
      }
    } catch (err) {
      console.warn("Failed checking integrations:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void checkIntegrations(false);
    }, 0);
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void checkIntegrations(false);
    }, 5 * 60 * 1000);
    const handleMayarUpdated = () => {
      void checkIntegrations(false);
    };
    window.addEventListener("mayar-health-updated", handleMayarUpdated);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener("mayar-health-updated", handleMayarUpdated);
    };
  }, [checkIntegrations]);

  const paymentGatewayConnected = Boolean(healthData.midtrans?.connected || healthData.mayar.connected);
  const connectedCount = [
    paymentGatewayConnected,
    healthData.meta.connected,
    healthData.wa.connected,
    healthData.ai.connected,
  ].filter(Boolean).length;

  const gatewayLabel =
    activeGateway === "midtrans" ? "Midtrans" : activeGateway === "mayar" ? "Mayar" : "Lynk.id";

  const hasDisconnected = connectedCount < 4;

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          {/* Sisi Kiri: Sidebar Toggle & Page Title */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Mobile menu button */}
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="lg:hidden p-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex-shrink-0 cursor-pointer"
              aria-label="Buka Menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Desktop Collapse Toggle */}
            <button
              type="button"
              onClick={toggleAdminSidebar}
              className="hidden lg:flex p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title={isAdminSidebarOpen ? "Perkecil Sidebar" : "Perluas Sidebar"}
            >
              {isAdminSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            <div className="flex items-baseline gap-2 min-w-0">
              <h1 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white tracking-tight truncate">
                {pageTitle}
              </h1>
              <span className="hidden md:inline-block text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                Froyek Enterprise
              </span>
            </div>
          </div>

          {/* Sisi Kanan: Status Koneksi API, Test Koneksi, Notif, Theme Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            {/* Ringkasan Status API untuk Layar HP (< sm) */}
            <button
              type="button"
              onClick={() => setShowWarningModal(true)}
              className={cn(
                "sm:hidden flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-[11px] font-extrabold transition-all cursor-pointer",
                hasDisconnected
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
              )}
              title="Lihat status koneksi Mayar, Meta, WhatsApp, dan AI"
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{connectedCount}/4</span>
            </button>

            {/* Gateway Checkout Aktif */}
            <Link
              href="/admin/pricing"
              className={cn(
                "hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-colors",
                activeGateway === "midtrans" || activeGateway === "mayar"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20"
                  : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
              )}
              title={`Gateway checkout aktif saat ini: ${gatewayLabel} (klik untuk ubah)`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Gateway: {gatewayLabel}</span>
            </Link>

            {/* Indikator Status API Individual (Tablet & Desktop sm+) */}
            <div className="hidden sm:flex items-center gap-1.5 bg-slate-100/90 dark:bg-slate-800/90 px-2 py-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
              {/* Payment (Midtrans / Mayar) */}
              <button
                type="button"
                onClick={() => setShowWarningModal(true)}
                className={cn(
                  "p-1.5 rounded-lg transition-all group relative cursor-pointer",
                  paymentGatewayConnected
                    ? "text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                    : "text-slate-400 dark:text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
                title={`Midtrans: ${healthData.midtrans?.message || "-"} | Mayar: ${healthData.mayar.message}`}
              >
                <CreditCard className="w-4 h-4" />
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full",
                    paymentGatewayConnected ? "bg-emerald-500" : "bg-red-500"
                  )}
                />
              </button>

              {/* Meta Ads */}
              <button
                type="button"
                onClick={() => setShowWarningModal(true)}
                className={cn(
                  "p-1.5 rounded-lg transition-all group relative cursor-pointer",
                  healthData.meta.connected
                    ? "text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                    : "text-slate-400 dark:text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
                title={`Meta Ads: ${healthData.meta.connected ? "Terhubung (ON)" : "Terputus (OFF) - " + healthData.meta.message}`}
              >
                <Megaphone className="w-4 h-4" />
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full",
                    healthData.meta.connected ? "bg-blue-500" : "bg-slate-400"
                  )}
                />
              </button>

              {/* WhatsApp */}
              <button
                type="button"
                onClick={() => setShowWarningModal(true)}
                className={cn(
                  "p-1.5 rounded-lg transition-all group relative cursor-pointer",
                  healthData.wa.connected
                    ? "text-emerald-500 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                    : "text-slate-400 dark:text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
                title={`WhatsApp: ${healthData.wa.connected ? "Terhubung (ON)" : "Terputus (OFF) - " + healthData.wa.message}`}
              >
                <MessageSquare className="w-4 h-4" />
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full",
                    healthData.wa.connected ? "bg-emerald-500" : "bg-slate-400"
                  )}
                />
              </button>

              {/* AI Engine */}
              <button
                type="button"
                onClick={() => setShowWarningModal(true)}
                className={cn(
                  "p-1.5 rounded-lg transition-all group relative cursor-pointer",
                  healthData.ai.connected
                    ? "text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40"
                    : "text-slate-400 dark:text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
                title={`AI Engine: ${healthData.ai.connected ? "Terhubung (ON)" : "Terputus (OFF) - " + healthData.ai.message}`}
              >
                <Sparkles className="w-4 h-4" />
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full",
                    healthData.ai.connected ? "bg-purple-500" : "bg-slate-400"
                  )}
                />
              </button>
            </div>

            {/* Tombol Test Koneksi */}
            <button
              type="button"
              onClick={() => void checkIntegrations(true)}
              disabled={loading}
              className={cn(
                "flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-xs active:scale-95 cursor-pointer",
                hasDisconnected
                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/20"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              )}
              title="Periksa koneksi seluruh API secara instan"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
              <span className="hidden sm:inline">Test Koneksi</span>
            </button>

            {/* Notification Center (HP & Laptop) */}
            <AdminNotificationCenter />

            {/* Dark / Light Mode Toggle */}
            <button
              type="button"
              onClick={toggleAdminTheme}
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title={adminTheme === "dark" ? "Mode Terang" : "Mode Gelap"}
            >
              {adminTheme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            {/* Page Setup */}
            <Link
              href="/admin/settings"
              className={cn(
                "p-1.5 rounded-xl transition-colors cursor-pointer",
                pathname.startsWith("/admin/settings")
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              )}
              title="Page Setup"
              aria-label="Page Setup"
            >
              <Settings className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* POPUP STATUS API & PERINGATAN DISCONNECT */}
      {showWarningModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-amber-500">
                <div className="p-2 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Status Koneksi API
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {hasDisconnected
                      ? "Ada koneksi integrasi yang terputus atau belum aktif"
                      : "Seluruh integrasi terhubung dan aktif"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWarningModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {/* Midtrans */}
              {healthData.midtrans && (
                <div
                  className={cn(
                    "flex items-center justify-between gap-2 p-3 rounded-2xl border text-xs",
                    healthData.midtrans.connected
                      ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-300"
                  )}
                >
                  <div className="flex items-center gap-2 shrink-0">
                    <CreditCard className="w-4 h-4" />
                    <span className="font-bold">Midtrans (Utama)</span>
                  </div>
                  <span className="font-semibold text-right truncate">{healthData.midtrans.message}</span>
                </div>
              )}

              {/* Mayar */}
              <div
                className={cn(
                  "flex items-center justify-between gap-2 p-3 rounded-2xl border text-xs",
                  healthData.mayar.connected
                    ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                    : "border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-300"
                )}
              >
                <div className="flex items-center gap-2 shrink-0">
                  <CreditCard className="w-4 h-4" />
                  <span className="font-bold">Mayar Gateway</span>
                </div>
                <span className="font-semibold text-right truncate">{healthData.mayar.message}</span>
              </div>

              {/* Meta */}
              <div
                className={cn(
                  "flex items-center justify-between gap-2 p-3 rounded-2xl border text-xs",
                  healthData.meta.connected
                    ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                    : "border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-300"
                )}
              >
                <div className="flex items-center gap-2 shrink-0">
                  <Megaphone className="w-4 h-4" />
                  <span className="font-bold">Meta Ads API</span>
                </div>
                <span className="font-semibold text-right truncate">{healthData.meta.message}</span>
              </div>

              {/* WA */}
              <div
                className={cn(
                  "flex items-center justify-between gap-2 p-3 rounded-2xl border text-xs",
                  healthData.wa.connected
                    ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                    : "border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-300"
                )}
              >
                <div className="flex items-center gap-2 shrink-0">
                  <MessageSquare className="w-4 h-4" />
                  <span className="font-bold">WhatsApp Bot</span>
                </div>
                <span className="font-semibold text-right truncate">{healthData.wa.message}</span>
              </div>

              {/* AI */}
              <div
                className={cn(
                  "flex items-center justify-between gap-2 p-3 rounded-2xl border text-xs",
                  healthData.ai.connected
                    ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                    : "border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-300"
                )}
              >
                <div className="flex items-center gap-2 shrink-0">
                  <Sparkles className="w-4 h-4" />
                  <span className="font-bold">AI Engine</span>
                </div>
                <span className="font-semibold text-right truncate">{healthData.ai.message}</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              {!paymentGatewayConnected && (
                <button
                  type="button"
                  onClick={() => {
                    setShowWarningModal(false);
                    router.push("/admin/settings?tab=payment");
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <span>Konfigurasi Midtrans / Mayar</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowWarningModal(false);
                  router.push("/admin/settings");
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <span>Buka Page Setup</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void checkIntegrations(false)}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                Coba Lagi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
