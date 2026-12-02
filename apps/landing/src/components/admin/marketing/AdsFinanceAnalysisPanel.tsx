"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Coins,
  CreditCard,
  DollarSign,
  Percent,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useMarketingStore } from "@/lib/store/marketingStore";
import { authedFetch } from "@/lib/auth/authedFetch";
import { cn } from "@/lib/utils/cn";

interface PaidOrderRow {
  id: string;
  name?: string;
  email?: string;
  amount?: number;
  planTier?: string;
  paymentProvider?: string;
  paymentMethod?: string;
  verifiedViaMayar?: boolean;
  verifiedViaLynk?: boolean;
  capiPurchaseSent?: boolean;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface FinanceAssumptions {
  metaTaxPercent: number;
  gatewayFeePercent: number;
  cogsPercent: number;
}

const DEFAULT_ASSUMPTIONS: FinanceAssumptions = {
  metaTaxPercent: 11,
  gatewayFeePercent: 2.5,
  cogsPercent: 0,
};

const STORAGE_KEY = "monefyi_ads_finance_assumptions_v1";

function formatRp(value: number): string {
  const rounded = Math.round(value);
  const abs = Math.abs(rounded).toLocaleString("id-ID");
  return rounded < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
}

function presetToDays(preset: string): number | null {
  switch (preset) {
    case "today":
      return 1;
    case "yesterday":
      return 2;
    case "last_3d":
      return 3;
    case "last_7d":
      return 7;
    case "last_14d":
      return 14;
    case "last_30d":
      return 30;
    case "this_month":
      return new Date().getDate();
    default:
      return null;
  }
}

function isWithinDays(iso: string | undefined, days: number | null): boolean {
  if (!days || !iso) return true;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return true;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return ts >= start.getTime();
}

export function AdsFinanceAnalysisPanel() {
  const { campaigns, datePreset, isLiveMeta, metaAccountName, accountBilling } =
    useMarketingStore();

  const [assumptions, setAssumptions] = useState<FinanceAssumptions>(() => {
    if (typeof window === "undefined") return DEFAULT_ASSUMPTIONS;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FinanceAssumptions>;
        return {
          metaTaxPercent: Number.isFinite(Number(parsed.metaTaxPercent))
            ? Number(parsed.metaTaxPercent)
            : DEFAULT_ASSUMPTIONS.metaTaxPercent,
          gatewayFeePercent: Number.isFinite(Number(parsed.gatewayFeePercent))
            ? Number(parsed.gatewayFeePercent)
            : DEFAULT_ASSUMPTIONS.gatewayFeePercent,
          cogsPercent: Number.isFinite(Number(parsed.cogsPercent))
            ? Number(parsed.cogsPercent)
            : DEFAULT_ASSUMPTIONS.cogsPercent,
        };
      }
    } catch {
      // Abaikan jika localStorage tidak valid
    }
    return DEFAULT_ASSUMPTIONS;
  });

  const [paidOrders, setPaidOrders] = useState<PaidOrderRow[]>([]);
  const [mayarBalance, setMayarBalance] = useState<number | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [windowMode, setWindowMode] = useState<"match_meta" | "all" | "today" | "7d" | "30d">(
    "match_meta"
  );

  const updateAssumptions = (patch: Partial<FinanceAssumptions>) => {
    setAssumptions((prev) => {
      const next = { ...prev, ...patch };
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      }
      return next;
    });
  };

  const loadFinanceData = useCallback(async () => {
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      const [leadRes, mayarRes] = await Promise.all([
        authedFetch("/api/crm/lead?limit=2000", { cache: "no-store" }),
        authedFetch("/api/crm/mayar-stats", { cache: "no-store" }).catch(() => null),
      ]);

      if (!leadRes.ok) {
        throw new Error(`Gagal memuat data order CRM (${leadRes.status})`);
      }
      const leadJson = await leadRes.json();
      const rows: PaidOrderRow[] = Array.isArray(leadJson?.leads) ? leadJson.leads : [];
      const wonPaid = rows.filter(
        (r) =>
          (r.status === "won" || r.verifiedViaMayar || r.verifiedViaLynk) &&
          Number(r.amount || 0) > 0
      );
      setPaidOrders(wonPaid);

      if (mayarRes && mayarRes.ok) {
        const mayarJson = await mayarRes.json().catch(() => null);
        if (mayarJson && typeof mayarJson.mayarBalance === "number") {
          setMayarBalance(mayarJson.mayarBalance);
        }
      }
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : "Gagal memuat data keuangan");
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    void loadFinanceData();
  }, [loadFinanceData]);

  const filterDays = useMemo(() => {
    if (windowMode === "all") return null;
    if (windowMode === "today") return 1;
    if (windowMode === "7d") return 7;
    if (windowMode === "30d") return 30;
    return presetToDays(datePreset);
  }, [windowMode, datePreset]);

  const filteredOrders = useMemo(
    () => paidOrders.filter((o) => isWithinDays(o.updatedAt || o.createdAt, filterDays)),
    [paidOrders, filterDays]
  );

  const summary = useMemo(() => {
    const baseAdSpend = campaigns.reduce((s, c) => s + Number(c.spend || 0), 0);
    const metaTaxAmount = baseAdSpend * (assumptions.metaTaxPercent / 100);
    const totalAdCost = baseAdSpend + metaTaxAmount;

    const metaPurchases = campaigns.reduce((s, c) => s + Number(c.purchases || 0), 0);
    const metaLeads = campaigns.reduce((s, c) => s + Number(c.leads || 0), 0);
    const metaRevenue = campaigns.reduce(
      (s, c) => s + Number(c.spend || 0) * Number(c.roas || 0),
      0
    );

    let realRevenue = 0;
    let mayarRevenue = 0;
    let mayarCount = 0;
    let lynkRevenue = 0;
    let lynkCount = 0;
    let missingCapiCount = 0;

    for (const o of filteredOrders) {
      const amt = Number(o.amount || 0);
      realRevenue += amt;
      const isLynk =
        Boolean(o.verifiedViaLynk) ||
        o.paymentProvider === "lynk" ||
        String(o.paymentMethod || "").toLowerCase().includes("lynk");
      if (isLynk) {
        lynkRevenue += amt;
        lynkCount += 1;
      } else {
        mayarRevenue += amt;
        mayarCount += 1;
      }
      if (!o.capiPurchaseSent) {
        missingCapiCount += 1;
      }
    }

    const gatewayFeeAmount = realRevenue * (assumptions.gatewayFeePercent / 100);
    const cogsAmount = realRevenue * (assumptions.cogsPercent / 100);
    const totalCosts = totalAdCost + gatewayFeeAmount + cogsAmount;
    const netProfit = realRevenue - totalCosts;
    const netMarginPercent = realRevenue > 0 ? (netProfit / realRevenue) * 100 : 0;

    const realRoas = baseAdSpend > 0 ? realRevenue / baseAdSpend : 0;
    const realRoasAfterTax = totalAdCost > 0 ? realRevenue / totalAdCost : 0;
    const metaRoas = baseAdSpend > 0 ? metaRevenue / baseAdSpend : 0;

    const contributionRatio = Math.max(
      0.01,
      1 - assumptions.gatewayFeePercent / 100 - assumptions.cogsPercent / 100
    );
    const breakEvenRoas = (1 + assumptions.metaTaxPercent / 100) / contributionRatio;

    const realCount = filteredOrders.length;
    const aov = realCount > 0 ? realRevenue / realCount : 0;
    const realCac = realCount > 0 ? totalAdCost / realCount : 0;
    const profitPerCustomer = realCount > 0 ? netProfit / realCount : 0;
    const trackingGap = realRevenue - metaRevenue;

    return {
      baseAdSpend,
      metaTaxAmount,
      totalAdCost,
      metaPurchases,
      metaLeads,
      metaRevenue,
      realRevenue,
      realCount,
      mayarRevenue,
      mayarCount,
      lynkRevenue,
      lynkCount,
      missingCapiCount,
      gatewayFeeAmount,
      cogsAmount,
      totalCosts,
      netProfit,
      netMarginPercent,
      realRoas,
      realRoasAfterTax,
      metaRoas,
      breakEvenRoas,
      aov,
      realCac,
      profitPerCustomer,
      trackingGap,
    };
  }, [campaigns, filteredOrders, assumptions]);

  const campaignRows = useMemo(() => {
    return [...campaigns]
      .filter((c) => Number(c.spend || 0) > 0 || Number(c.purchases || 0) > 0)
      .sort((a, b) => Number(b.spend || 0) - Number(a.spend || 0))
      .map((c) => {
        const spend = Number(c.spend || 0);
        const spendWithTax = spend * (1 + assumptions.metaTaxPercent / 100);
        const roas = Number(c.roas || 0);
        const estRev = spend * roas;
        const fees =
          estRev * ((assumptions.gatewayFeePercent + assumptions.cogsPercent) / 100);
        const estNetProfit = estRev - spendWithTax - fees;
        const statusLabel =
          spend === 0
            ? "NO SPEND"
            : roas >= summary.breakEvenRoas * 1.15
              ? "PROFIT"
              : roas >= summary.breakEvenRoas * 0.9
                ? "IMPAS"
                : "RUGI";
        return {
          id: c.id,
          name: c.name,
          status: c.status,
          spend,
          spendWithTax,
          purchases: Number(c.purchases || 0),
          leads: Number(c.leads || 0),
          roas,
          estRev,
          estNetProfit,
          statusLabel,
        };
      });
  }, [campaigns, assumptions, summary.breakEvenRoas]);

  const isProfitable = summary.netProfit > 0;

  return (
    <div className="space-y-4">
      {/* Header + Filter Periode + Asumsi Biaya */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                Analisa Keuangan &amp; Laba Bersih Iklan ({metaAccountName || "Meta Ads"})
              </h2>
              <span
                className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-black border",
                  isProfitable
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                    : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30"
                )}
              >
                {summary.realRevenue === 0 && summary.baseAdSpend === 0
                  ? "BELUM ADA DATA"
                  : isProfitable
                    ? "NET PROFIT"
                    : "NET LOSS"}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Menggabungkan biaya iklan riil Meta ({isLiveMeta ? "Live API" : "Belum sinkron"}) dengan omzet lunas riil dari Mayar &amp; Lynk.id.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={windowMode}
              onChange={(e) => setWindowMode(e.target.value as typeof windowMode)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              <option value="match_meta">Ikuti Periode Meta ({datePreset})</option>
              <option value="today">Hari Ini</option>
              <option value="7d">7 Hari Terakhir</option>
              <option value="30d">30 Hari Terakhir</option>
              <option value="all">Semua Waktu</option>
            </select>
            <button
              type="button"
              onClick={() => void loadFinanceData()}
              disabled={loadingOrders}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loadingOrders && "animate-spin")} />
              <span>Sync Order Riil</span>
            </button>
          </div>
        </div>

        {/* Parameter Pajak & Fee yang Bisa Diedit */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <label className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Percent className="w-3.5 h-3.5 text-amber-500" />
              PPN Iklan Meta (%)
            </span>
            <input
              type="number"
              min={0}
              max={30}
              step={0.5}
              value={assumptions.metaTaxPercent}
              onChange={(e) =>
                updateAssumptions({ metaTaxPercent: Math.max(0, Number(e.target.value || 0)) })
              }
              className="w-16 text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold"
            />
          </label>

          <label className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-blue-500" />
              Fee Gateway (%)
            </span>
            <input
              type="number"
              min={0}
              max={20}
              step={0.1}
              value={assumptions.gatewayFeePercent}
              onChange={(e) =>
                updateAssumptions({
                  gatewayFeePercent: Math.max(0, Number(e.target.value || 0)),
                })
              }
              className="w-16 text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold"
            />
          </label>

          <label className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-purple-500" />
              COGS / Operasional (%)
            </span>
            <input
              type="number"
              min={0}
              max={80}
              step={0.5}
              value={assumptions.cogsPercent}
              onChange={(e) =>
                updateAssumptions({ cogsPercent: Math.max(0, Number(e.target.value || 0)) })
              }
              className="w-16 text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold"
            />
          </label>
        </div>

        {ordersError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{ordersError}</span>
          </div>
        )}
      </div>

      {/* 4 Kartu Metrik Utama P&L */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-bold">Omzet Riil Masuk</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-xl font-black text-slate-900 dark:text-white mt-1.5">
            {formatRp(summary.realRevenue)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {summary.realCount} order lunas · AOV {formatRp(summary.aov)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-bold">Total Biaya Iklan + Pajak</span>
            <Wallet className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-xl font-black text-slate-900 dark:text-white mt-1.5">
            {formatRp(summary.totalAdCost)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Spend {formatRp(summary.baseAdSpend)} + PPN {formatRp(summary.metaTaxAmount)}
          </p>
        </div>

        <div
          className={cn(
            "border rounded-2xl p-4 shadow-xs",
            isProfitable
              ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
              : "bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800"
          )}
        >
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span className="font-bold">Laba Bersih (Net Profit)</span>
            {isProfitable ? (
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            )}
          </div>
          <p
            className={cn(
              "text-xl font-black mt-1.5",
              isProfitable
                ? "text-emerald-700 dark:text-emerald-300"
                : "text-rose-700 dark:text-rose-300"
            )}
          >
            {formatRp(summary.netProfit)}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
            Margin bersih{" "}
            <strong>{summary.netMarginPercent.toFixed(1)}%</strong> ·{" "}
            {formatRp(summary.profitPerCustomer)}/buyer
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-bold">ROAS Riil vs Break-Even</span>
            {summary.realRoas >= summary.breakEvenRoas ? (
              <ArrowUpRight className="w-4 h-4 text-emerald-500" />
            ) : (
              <ArrowDownRight className="w-4 h-4 text-rose-500" />
            )}
          </div>
          <p className="text-xl font-black text-slate-900 dark:text-white mt-1.5">
            {summary.realRoas.toFixed(2)}x{" "}
            <span className="text-xs font-semibold text-slate-400">
              (BE {summary.breakEvenRoas.toFixed(2)}x)
            </span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Meta Pixel ROAS: {summary.metaRoas.toFixed(2)}x · CAC Riil {formatRp(summary.realCac)}
          </p>
        </div>
      </div>

      {/* Rekonsiliasi Gateway & Deteksi Kebocoran Pixel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Laporan Laba Rugi (P&amp;L) Iklan &amp; Gateway
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300">
                Omzet Mayar ({summary.mayarCount} transaksi)
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {formatRp(summary.mayarRevenue)}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300">
                Omzet Lynk.id ({summary.lynkCount} transaksi)
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {formatRp(summary.lynkRevenue)}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300">
                Biaya Iklan Meta (Gross + PPN {assumptions.metaTaxPercent}%)
              </span>
              <span className="font-bold text-rose-600 dark:text-rose-400">
                -{formatRp(summary.totalAdCost)}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300">
                Estimasi Fee Gateway ({assumptions.gatewayFeePercent}%) &amp; COGS ({assumptions.cogsPercent}%)
              </span>
              <span className="font-bold text-rose-600 dark:text-rose-400">
                -{formatRp(summary.gatewayFeeAmount + summary.cogsAmount)}
              </span>
            </div>
            <div className="flex justify-between pt-1.5 text-sm">
              <span className="font-black text-slate-900 dark:text-white">
                Laba Bersih Iklan
              </span>
              <span
                className={cn(
                  "font-black",
                  isProfitable
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {formatRp(summary.netProfit)}
              </span>
            </div>
          </div>
          {mayarBalance !== null && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Saldo Live Mayar Saat Ini:</span>
              <strong className="text-emerald-600 dark:text-emerald-400">
                {formatRp(mayarBalance)}
              </strong>
            </div>
          )}
        </div>

        {/* Audit Akurasi Tracking Meta Pixel vs CRM */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Audit Rekonsiliasi: Meta Ads Manager vs Kas Riil
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300">
                Purchase Terdata di Meta ({summary.metaPurchases} tx)
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {formatRp(summary.metaRevenue)}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300">
                Purchase Riil CRM ({summary.realCount} tx)
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {formatRp(summary.realRevenue)}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-300">
                Selisih Tidak Terlapor di Ads Manager
              </span>
              <span
                className={cn(
                  "font-bold",
                  summary.trackingGap > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                )}
              >
                {formatRp(summary.trackingGap)}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-600 dark:text-slate-300">
                Tagihan Berjalan Akun Iklan Meta
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {formatRp(accountBilling?.balance || 0)}
              </span>
            </div>
          </div>

          {summary.missingCapiCount > 0 ? (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Ditemukan <strong>{summary.missingCapiCount} transaksi lunas</strong> yang belum ditandai terkirim CAPI. Klik <strong>Sync Order Riil</strong> atau buka halaman CRM untuk backfill event Purchase ke Meta.
              </span>
            </div>
          ) : (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Seluruh order lunas pada periode ini sudah bertanda CAPI Purchase terkirim.</span>
            </div>
          )}
        </div>
      </div>

      {/* Tabel Profitabilitas Per Kampanye */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Profitabilitas Per Kampanye (Berdasarkan ROAS Meta &amp; Pajak {assumptions.metaTaxPercent}%)
          </h3>
          <span className="text-[11px] text-slate-400">{campaignRows.length} kampanye</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Kampanye</th>
                <th className="px-3 py-2.5 text-right">Spend</th>
                <th className="px-3 py-2.5 text-right">Spend + PPN</th>
                <th className="px-3 py-2.5 text-right">Purchase</th>
                <th className="px-3 py-2.5 text-right">ROAS Meta</th>
                <th className="px-3 py-2.5 text-right">Est. Omzet Meta</th>
                <th className="px-3 py-2.5 text-right">Est. Net Profit</th>
                <th className="px-4 py-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {campaignRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-400">
                    Belum ada kampanye dengan spend pada periode terpilih.
                  </td>
                </tr>
              ) : (
                campaignRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white max-w-[260px] truncate">
                      {row.name}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                      {formatRp(row.spend)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                      {formatRp(row.spendWithTax)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold">{row.purchases}</td>
                    <td className="px-3 py-2.5 text-right font-bold">{row.roas.toFixed(2)}x</td>
                    <td className="px-3 py-2.5 text-right text-slate-700 dark:text-slate-200">
                      {formatRp(row.estRev)}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2.5 text-right font-black",
                        row.estNetProfit >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      )}
                    >
                      {formatRp(row.estNetProfit)}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-black",
                          row.statusLabel === "PROFIT"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : row.statusLabel === "IMPAS"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        )}
                      >
                        {row.statusLabel}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
