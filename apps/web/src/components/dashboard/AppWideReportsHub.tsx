import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Calendar,
  Copy,
  Share2,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import BottomSheet from '../ui/BottomSheet';
import {
  StudioAIInsightCard,
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioEyebrow,
} from '../ui/StudioPrimitives';
import type { AppWideReportModel } from '../../lib/dashboard/agentOfficeModel';
import { buildWhatsappShareUrl } from '../../lib/dashboard/dashboardHelpers';
import { showToast } from '../../store/uiStore';
import { cn } from '../../utils/cn';

interface AppWideReportsHubProps {
  reports: AppWideReportModel[];
  cashflow30d: Array<{ date: string; inflow: number; outflow: number; net: number }>;
  recentLogs: Array<{ description: string; date: string; source: 'lapangan' | 'agent' }>;
  selectedReport: AppWideReportModel | null;
  onSelectReport: (report: AppWideReportModel | null) => void;
  onNavigateModule: (tab: string) => void;
}

export default function AppWideReportsHub({
  reports,
  cashflow30d,
  recentLogs,
  selectedReport,
  onSelectReport,
  onNavigateModule,
}: AppWideReportsHubProps) {
  useEffect(() => {
    if (!selectedReport) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSelectReport(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedReport, onSelectReport]);

  const kpiColor = (tone: AppWideReportModel['kpiTone']) => {
    if (tone === 'blue') return 'text-[#1D4ED8]';
    if (tone === 'violet') return 'text-[#6D28D9]';
    if (tone === 'amber') return 'text-[#B45309]';
    return 'text-[#0D6B50]';
  };

  const summaryTone = (tone?: string) => {
    if (tone === 'green') return 'text-[#047857]';
    if (tone === 'amber') return 'text-[#B45309]';
    if (tone === 'red') return 'text-[#B91C1C]';
    if (tone === 'blue') return 'text-[#1D4ED8]';
    return 'text-[#162B23]';
  };

  const copySummary = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Ringkasan laporan disalin ke clipboard', 'success');
    } catch {
      showToast('Gagal menyalin teks laporan', 'error');
    }
  };

  const renderReportDetail = (rep: AppWideReportModel) => (
    <div className="flex flex-col h-full">
      <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-[#EEF2F0] bg-[#FBFDFC] shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <StudioEyebrow tone="finance" dash>
              Laporan Keseluruhan Aplikasi · {rep.category}
            </StudioEyebrow>
            <h3 className="text-[17px] sm:text-[19px] font-extrabold tracking-[-0.025em] text-[#162B23] mt-0.5 truncate">
              {rep.title}
            </h3>
            <p className="text-[11.5px] text-[#5B6B7A] mt-0.5">
              {rep.periodLabel} · {rep.authorLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectReport(null)}
            aria-label="Tutup laporan aplikasi"
            className="hidden md:flex w-9 h-9 rounded-xl border border-[#E5EAE8] bg-white hover:bg-[#F4F7F5] text-[#5B6B7A] items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
        <div className="grid grid-cols-2 gap-2.5 tabular-nums">
          {rep.summaryKpis.map(k => (
            <div key={k.label} className="rounded-[13px] border border-[#E5EAE8] bg-[#FBFDFC] p-3">
              <div className="text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-[#71847A]">
                {k.label}
              </div>
              <div className={cn('text-[16px] font-extrabold mt-0.5', summaryTone(k.tone))}>
                {k.value}
              </div>
            </div>
          ))}
        </div>

        {rep.id === 'finance_cashflow' && cashflow30d.length > 0 && (
          <div className="rounded-[14px] border border-[#E5EAE8] bg-white p-3">
            <div className="flex items-center justify-between text-[11.5px] font-bold text-[#162B23] mb-2">
              <span>Tren Arus Kas 30 Hari (jt Rp)</span>
              <span className="text-[10.5px] text-[#5B6B7A] font-semibold">
                <span className="text-[#157F5F]">● Masuk</span> &nbsp;
                <span className="text-[#EF4444]">● Keluar</span>
              </span>
            </div>
            <ResponsiveContainer width="100%" height={145}>
              <AreaChart data={cashflow30d}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F4F7F5" />
                <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#5B6B7A' }} />
                <YAxis tick={{ fontSize: 9, fill: '#5B6B7A' }} />
                <Tooltip
                  formatter={(v: unknown, n: unknown) => [
                    `Rp ${Number(v || 0).toFixed(1)} jt`,
                    n === 'inflow' ? 'Masuk' : n === 'outflow' ? 'Keluar' : 'Net',
                  ]}
                />
                <Area type="monotone" dataKey="inflow" stroke="#157F5F" fill="#157F5F18" strokeWidth={2} />
                <Area type="monotone" dataKey="outflow" stroke="#EF4444" fill="#EF444412" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="rounded-[14px] border border-[#E5EAE8] overflow-x-auto bg-white">
          <table className="w-full text-left border-collapse text-[11.5px] tabular-nums">
            <thead>
              <tr className="bg-[#F4F7F5] border-b border-[#E5EAE8]">
                {rep.tableHeaders.map(h => (
                  <th
                    key={h}
                    className="px-3 py-2 text-[9.5px] font-extrabold uppercase tracking-[0.09em] text-[#71847A] whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F0]">
              {rep.tableRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[#FBFDFC]">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={cn(
                        'px-3 py-2.5 text-[#0F172A]',
                        cIdx === 0 ? 'font-bold text-[#162B23]' : 'font-medium',
                      )}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <StudioAIInsightCard title={`Kesimpulan ${rep.authorLabel}`}>
          <p className="leading-relaxed">{rep.aiConclusion}</p>
        </StudioAIInsightCard>
      </div>

      <div className="px-4 sm:px-6 py-3 border-t border-[#EEF2F0] bg-[#FBFDFC] shrink-0 grid grid-cols-3 gap-2">
        <StudioButton
          variant="secondary"
          size="sm"
          onClick={() => void copySummary(rep.shareText)}
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Salin</span>
        </StudioButton>

        <a
          href={buildWhatsappShareUrl(rep.shareText)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#A7D7C6] bg-[#EAF7F1] text-[#0D6B50] hover:bg-[#DCF3E9] text-[12px] font-bold transition-colors"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>WhatsApp</span>
        </a>

        <StudioButton
          size="sm"
          onClick={() => {
            onNavigateModule(rep.moduleTab);
            onSelectReport(null);
          }}
        >
          <span className="truncate">{rep.moduleLabel}</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </StudioButton>
      </div>
    </div>
  );

  return (
    <>
      <StudioCard className="p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <StudioEyebrow tone="muted" dash>
              Level 2 → 3 · Pelaporan Menyeluruh
            </StudioEyebrow>
            <h2 className="text-[16px] sm:text-[17px] font-extrabold tracking-[-0.025em] text-[#162B23] mt-0.5">
              Laporan Keseluruhan Aplikasi (6 Bidang)
            </h2>
            <p className="text-[11.5px] text-[#5B6B7A]">
              Klik kartu laporan untuk membuka rincian tabel lengkap, kesimpulan AI, &amp; bagikan ke WhatsApp
            </p>
          </div>
          <StudioBadge tone="green">Sinkron Otomatis</StudioBadge>
        </div>

        {/* 6 App-Wide Report Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {reports.map(rep => (
            <button
              key={rep.id}
              type="button"
              onClick={() => onSelectReport(rep)}
              className="text-left rounded-[14px] border border-[#E5EAE8] hover:border-[#C9D9CC] bg-[#FBFDFC] hover:bg-white p-3 flex flex-col justify-between gap-2 transition-all active:scale-[0.99]"
            >
              <div>
                <div className="text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-[#71847A]">
                  {rep.category}
                </div>
                <div className="text-[12.5px] font-extrabold text-[#162B23] leading-snug mt-0.5">
                  {rep.title}
                </div>
              </div>

              <div className={cn('text-[17px] font-extrabold tracking-[-0.02em] tabular-nums', kpiColor(rep.kpiTone))}>
                {rep.kpiValue}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EEF2F0] text-[10.5px]">
                <span className="text-[#5B6B7A] font-medium truncate">{rep.subMeta}</span>
                <span className="font-extrabold text-[#157F5F] shrink-0">Buka →</span>
              </div>
            </button>
          ))}
        </div>

        {/* 30-Day Cashflow Chart + Field & Agent Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 rounded-[14px] border border-[#E5EAE8] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-[12px] font-extrabold text-[#162B23]">
                Arus Kas 30 Hari{' '}
                <span className="text-[10.5px] font-semibold text-[#71847A]">(jt Rp)</span>
              </div>
              <div className="text-[10.5px] font-semibold text-[#5B6B7A] whitespace-nowrap">
                <span className="text-[#157F5F]">● Masuk</span> &nbsp;
                <span className="text-[#EF4444]">● Keluar</span>
              </div>
            </div>

            {cashflow30d.length === 0 ? (
              <div className="h-[145px] flex items-center justify-center text-[11.5px] text-[#5B6B7A]">
                Belum ada mutasi kas dalam 30 hari terakhir.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={145}>
                <AreaChart data={cashflow30d}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F4F7F5" />
                  <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#5B6B7A' }} />
                  <YAxis tick={{ fontSize: 9, fill: '#5B6B7A' }} />
                  <Tooltip
                    formatter={(v: unknown, n: unknown) => [
                      `Rp ${Number(v || 0).toFixed(1)} jt`,
                      n === 'inflow' ? 'Masuk' : n === 'outflow' ? 'Keluar' : 'Net',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="inflow"
                    stroke="#157F5F"
                    fill="#157F5F18"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="outflow"
                    stroke="#EF4444"
                    fill="#EF444412"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="lg:col-span-5 rounded-[14px] border border-[#E5EAE8] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-[12px] font-extrabold text-[#162B23] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#157F5F]" />
                <span>Log Lapangan &amp; Audit</span>
              </div>
              <span className="text-[10.5px] font-semibold text-[#5B6B7A] flex items-center gap-1 tabular-nums">
                <Calendar className="w-3 h-3" />
                {recentLogs.length}
              </span>
            </div>

            <div className="space-y-1 max-h-[145px] overflow-y-auto thin-scrollbar">
              {recentLogs.length === 0 ? (
                <p className="text-[11.5px] text-[#5B6B7A] text-center py-8">Belum ada log aktivitas</p>
              ) : (
                recentLogs.slice(0, 6).map((log, i) => (
                  <div
                    key={i}
                    className="py-1.5 border-b border-[#EEF2F0] last:border-0 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate text-[#0F172A] font-medium">
                      {log.source === 'agent' && (
                        <span className="inline-block mr-1 px-1 py-0.2 rounded bg-[#F5F3FF] text-[#6D28D9] text-[9px] font-bold">
                          AI
                        </span>
                      )}
                      {log.description}
                    </span>
                    <span className="text-[#8A99A6] shrink-0 font-semibold tabular-nums">
                      {log.date}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </StudioCard>

      {/* Detail Report Drawer (Desktop) + BottomSheet (Mobile) */}
      <div className="hidden md:block">
        <AnimatePresence>
          {selectedReport && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[70] flex justify-end"
            >
              <button
                type="button"
                aria-label="Tutup rincian laporan"
                onClick={() => onSelectReport(null)}
                className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]"
              />
              <motion.aside
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                className="relative z-10 w-full max-w-[640px] h-full bg-white border-l border-[#E5EAE8] shadow-2xl flex flex-col"
              >
                {renderReportDetail(selectedReport)}
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="md:hidden">
        <BottomSheet
          open={Boolean(selectedReport)}
          onClose={() => onSelectReport(null)}
          title={selectedReport ? `${selectedReport.category} · Laporan` : ''}
          height="90vh"
        >
          {selectedReport && (
            <div className="-mx-4 -my-4 h-[calc(90vh-90px)]">{renderReportDetail(selectedReport)}</div>
          )}
        </BottomSheet>
      </div>
    </>
  );
}

