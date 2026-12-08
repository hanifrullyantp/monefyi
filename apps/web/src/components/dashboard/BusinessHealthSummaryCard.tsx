import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronRight, ScanSearch } from 'lucide-react';
import {
  getOrComputePeriodHealthSnapshot,
  type BusinessHealthPeriodSnapshot,
} from '../../services/businessHealthSnapshotService';
import type { ExtendedAgentOfficeRawData } from '../../services/hqAgentOfficeService';

interface BusinessHealthSummaryCardProps {
  orgId: string;
  rawData: ExtendedAgentOfficeRawData | null;
  onScanAndFix: () => void;
  onAskDetail: () => void;
}

export function BusinessHealthSummaryCard({
  orgId,
  rawData,
  onScanAndFix,
  onAskDetail,
}: BusinessHealthSummaryCardProps) {
  const [snapshot, setSnapshot] = useState<BusinessHealthPeriodSnapshot>(() =>
    getOrComputePeriodHealthSnapshot({ orgId, rawData })
  );

  useEffect(() => {
    setSnapshot(getOrComputePeriodHealthSnapshot({ orgId, rawData }));
  }, [orgId, rawData]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const sync = () => setSnapshot(getOrComputePeriodHealthSnapshot({ orgId, rawData }));
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
    };
  }, [orgId, rawData]);

  const scoreLabel = snapshot.skor === null ? 'Belum dipindai' : `${snapshot.skor}/100`;
  const hasIssues = snapshot.jumlahPerluPerhatian > 0;
  const delta = snapshot.trendDelta;

  return (
    <div
      data-testid="business-health-summary-card"
      className="rounded-xl border border-line bg-[var(--lift)] p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11.5px] font-semibold text-muted">
              Skor Kesehatan Bisnis ({snapshot.periode})
            </span>
            {delta !== null && delta !== 0 && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                  delta > 0
                    ? 'bg-emerald/15 text-emerald'
                    : 'bg-rose/15 text-rose'
                }`}
              >
                {delta > 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                {delta > 0 ? `+${delta}` : delta}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-baseline gap-2.5">
            <span
              data-testid="business-health-score"
              className="num text-xl font-bold tracking-tight text-bone sm:text-2xl"
            >
              {scoreLabel}
            </span>
            <span className="text-xs text-mist">
              {hasIssues
                ? `${snapshot.jumlahPerluPerhatian} hal perlu perhatian`
                : 'Semua data terlihat rapi'}
            </span>
          </div>

          {hasIssues && (
            <p className="text-[11px] text-muted">
              {snapshot.jumlahBisaDibereskanAi > 0
                ? `${snapshot.jumlahBisaDibereskanAi} bisa AI rapikan otomatis, ${snapshot.jumlahButuhKeputusan} menunggu keputusan Anda.`
                : `${snapshot.jumlahButuhKeputusan} hal menunggu keputusan Anda.`}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="btn-scan-perbaiki"
            onClick={onScanAndFix}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald px-4 py-2 text-xs font-semibold text-on-accent shadow-sm transition hover:bg-[#34d399]"
          >
            <ScanSearch size={15} />
            <span>Scan &amp; perbaiki</span>
          </button>
          <button
            type="button"
            onClick={onAskDetail}
            className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-line bg-panel px-3 py-2 text-xs font-medium text-mist hover:border-emerald/40 hover:text-bone"
          >
            <span>Lihat rincian</span>
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}
