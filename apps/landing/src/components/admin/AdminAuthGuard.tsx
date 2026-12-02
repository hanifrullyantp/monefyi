"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, LogOut, ShieldAlert } from "lucide-react";
import { useAuthStore } from "@/lib/store/authStore";
import { useUIStore } from "@/lib/store/uiStore";

export function AdminAuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const hydrated = useAuthStore((s) => s.hydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const hydrate = useAuthStore((s) => s.hydrate);
  const logout = useAuthStore((s) => s.logout);
  const setAdmin = useUIStore((s) => s.setAdmin);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;

    if (!isAuthenticated) {
      setChecked(false);
      const currentSearch = typeof window !== "undefined" ? window.location.search : "";
      const currentTarget = `${pathname || "/admin"}${currentSearch}`;
      const nextParam = currentTarget.startsWith("/admin") && !currentTarget.startsWith("/admin/login")
        ? currentTarget
        : "/admin";
      router.replace(`/admin/login?next=${encodeURIComponent(nextParam)}`);
      return;
    }

    if (!user?.isAdmin) {
      setChecked(true);
      return;
    }

    setAdmin(true);
    setChecked(true);
  }, [hydrated, isAuthenticated, user, pathname, router, setAdmin]);

  if (!hydrated || !checked) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  if (!user?.isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center shadow-sm space-y-4">
          <ShieldAlert className="w-12 h-12 text-amber-500 mx-auto" />
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
              Akses Admin Ditolak
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Akun <strong className="text-slate-800 dark:text-slate-200">{user?.email || "saat ini"}</strong> tidak memiliki izin admin. Login dengan akun administrator.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={async () => {
                await logout();
                setAdmin(false);
                router.replace("/admin/login");
              }}
              className="flex-1 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-bold hover:bg-emerald-700 flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar &amp; Masuk Akun Admin</span>
            </button>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-bold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
