"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Megaphone,
  BarChart3,
  Settings,
} from "lucide-react";
import { Sidebar } from "@/components/admin/Sidebar";
import { AdminTopBar } from "@/components/admin/AdminTopBar";
import { AdminAuthGuard } from "@/components/admin/AdminAuthGuard";
import { ContentHydrator } from "@/components/landing/ContentHydrator";
import { AuthHydrator } from "@/components/landing/AuthHydrator";
import { useUIStore } from "@/lib/store/uiStore";
import { isEstimatorHost } from "@/lib/config/publicHosts";
import { AdminPwaInstallPrompt } from "@/components/admin/AdminPwaInstallPrompt";
import { MayarStatusBanner } from "@/components/admin/MayarStatusBanner";
import { AdminInAppToast } from "@/components/admin/AdminInAppToast";
import { MarketingConfigModal } from "@/components/admin/marketing/MarketingConfigModal";
import { cn } from "@/lib/utils/cn";
import { setAccessTokenProvider } from "@/lib/auth/authedFetch";
import { getSupabaseClient } from "@/lib/supabase/client";
import { ReadinessSidebarContext } from "./ReadinessSidebarContext";

setAccessTokenProvider(async () => {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
});

export function AdminLayoutClient({ children }: { children: React.ReactNode }) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isGlobalAiConfigOpen, setIsGlobalAiConfigOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const isReadinessRoute = pathname === "/admin/readiness";
  const isAdminSidebarOpen = useUIStore((s) => s.isAdminSidebarOpen);
  const adminTheme = useUIStore((s) => s.adminTheme);
  const isLoginRoute =
    pathname === "/admin/login" || pathname?.startsWith("/admin/login/");

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined" && isEstimatorHost(window.location.hostname)) {
      const target = `https://froyek.com${window.location.pathname}${window.location.search}`;
      window.location.replace(target);
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      if (adminTheme === "dark") {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
    }
  }, [adminTheme]);

  if (isLoginRoute) {
    return <>{children}</>;
  }

  if (!mounted) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-slate-200 dark:border-slate-800 border-t-emerald-600 animate-spin" />
      </div>
    );
  }

  return (
    <AdminAuthGuard>
      <AuthHydrator />
      <ContentHydrator />
      <div
        className={cn(
          "bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col relative transition-colors duration-200",
          isReadinessRoute ? "h-dvh overflow-hidden" : "min-h-screen overflow-x-clip",
          adminTheme === "dark" && "dark"
        )}
      >
        {/* PWA Install Prompt Banner */}
        {!isReadinessRoute && <AdminPwaInstallPrompt />}
        {/* Floating In-App System Toast */}
        <AdminInAppToast />

        <div className="flex-1 flex relative min-h-0">
          {/* Desktop Sidebar (Selalu ada: w-64 jika terbuka, w-16 icon-only jika ciut) */}
          <div
            className={cn(
              "hidden lg:flex flex-col fixed inset-y-0 left-0 z-30 transition-all duration-300 ease-in-out",
              isReadinessRoute && !isAdminSidebarOpen && "-translate-x-full pointer-events-none"
            )}
            aria-hidden={isReadinessRoute && !isAdminSidebarOpen}
            inert={isReadinessRoute && !isAdminSidebarOpen ? true : undefined}
          >
            <Sidebar />
          </div>

          {/* Mobile Drawer */}
          {mobileSidebarOpen && (
            <>
              <div
                className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
                onClick={() => setMobileSidebarOpen(false)}
              />
              <div className="fixed inset-y-0 left-0 z-50 lg:hidden">
                <Sidebar
                  onClose={() => setMobileSidebarOpen(false)}
                  isMobileDrawer={true}
                />
              </div>
            </>
          )}

          {/* Main Content Area */}
          <div
            className={cn(
              "flex-1 transition-all duration-300 ease-in-out min-w-0 min-h-0",
              isReadinessRoute ? cn("flex flex-col overflow-hidden pb-[calc(3.25rem+env(safe-area-inset-bottom))] lg:pb-0", isAdminSidebarOpen ? "lg:ml-64" : "lg:ml-0") : "pb-24 lg:pb-8"
            )}
          >
            {/* Top Bar Terpadu: Nama Halaman, Status Koneksi API (Mayar, Meta, WA, AI), Test Koneksi */}
            {!isReadinessRoute && <AdminTopBar onOpenMobileSidebar={() => setMobileSidebarOpen(true)} />}
            {/* Mayar Payment Gateway Status & Alert Banner */}
            {!isReadinessRoute && <MayarStatusBanner />}

            <main className={cn("min-h-0", isReadinessRoute && "flex-1 overflow-hidden")}>
              <ReadinessSidebarContext.Provider value={() => setMobileSidebarOpen(true)}>
                {children}
              </ReadinessSidebarContext.Provider>
            </main>
          </div>
        </div>

        {/* Mobile Bottom Navigation Bar (5 Tab Utama Sesuai Urutan Baru) */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200/80 dark:border-slate-800 px-1.5 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-lg">
          <div className={cn("grid gap-1 text-center", isReadinessRoute ? "grid-cols-4 text-xs" : "grid-cols-5")}>
            <Link
              href="/admin"
              className={cn(
                "flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl text-[9px] font-extrabold transition-all",
                pathname === "/admin"
                  ? "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              )}
            >
              <LayoutDashboard className="w-4 h-4 mb-0.5" />
              <span className={isReadinessRoute ? "text-xs" : undefined}>{isReadinessRoute ? "Dasbor" : "Dash"}</span>
            </Link>

            <Link
              href="/admin/marketing"
              className={cn(
                "flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl text-[9px] font-extrabold transition-all",
                pathname.startsWith("/admin/marketing")
                  ? "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-400"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
              )}
            >
              <Megaphone className="w-4 h-4 mb-0.5" />
              <span className={isReadinessRoute ? "text-xs" : undefined}>{isReadinessRoute ? "Iklan" : "Ads"}</span>
            </Link>

            {!isReadinessRoute && <Link
              href="/admin/crm"
              className={cn(
                "flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl text-[9px] font-extrabold transition-all relative",
                pathname.startsWith("/admin/crm")
                  ? "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-400"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
              )}
            >
              <Users className="w-4 h-4 mb-0.5" />
              <span>CRM</span>
            </Link>}

            <Link
              href="/admin/analytics"
              className={cn(
                "flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl text-[9px] font-extrabold transition-all",
                pathname.startsWith("/admin/analytics")
                  ? "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-400"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
              )}
            >
              <BarChart3 className="w-4 h-4 mb-0.5" />
              <span className={isReadinessRoute ? "text-xs" : undefined}>{isReadinessRoute ? "Analitik" : "Analytic"}</span>
            </Link>

            <Link
              href="/admin/settings"
              className={cn(
                "flex flex-col items-center justify-center py-1.5 px-0.5 rounded-xl text-[9px] font-extrabold transition-all",
                pathname.startsWith("/admin/settings")
                  ? "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-400"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
              )}
            >
              <Settings className="w-4 h-4 mb-0.5" />
              <span className={isReadinessRoute ? "text-xs" : undefined}>{isReadinessRoute ? "Pengaturan" : "Setup"}</span>
            </Link>
          </div>
        </div>

        {/* Global Super Admin AI & Multi-LLM Config Modal */}
        <MarketingConfigModal
          isOpen={isGlobalAiConfigOpen}
          onClose={() => setIsGlobalAiConfigOpen(false)}
        />
      </div>
    </AdminAuthGuard>
  );
}

