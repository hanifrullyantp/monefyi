import { useMemo } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Layers, ShieldCheck, TrendingDown, XCircle } from 'lucide-react';
import type { ReadinessLedger } from '../AdminHelicopterReadinessTab';
import {
  DRIFT_ITEMS,
  INTEGRATION_ARROWS,
  READY_NOW_MATRIX,
  TRUTH_LAYERS,
  computeWorkspaceSnapshot,
} from '../../../data/developerWorkspaceData';
import { Card, LayerBadge, ProgressBar, SectionTitle, SeverityBadge, StatusBadge, type WorkspaceTab } from './workspaceUi';

interface WorkspaceCockpitTabProps {
  ledger: ReadinessLedger;
  onNavigate: (tab: WorkspaceTab) => void;
  onOpenModule: (code: string) => void;
}

export default function WorkspaceCockpitTab({ ledger, onNavigate, onOpenModule }: WorkspaceCockpitTabProps) {
  const snap = useMemo(() => computeWorkspaceSnapshot(ledger), [ledger]);
  const brokenExamples = useMemo(
    () => ['A6', 'D11'].map((id) => INTEGRATION_ARROWS.find((a) => a.id === id)).filter(Boolean),
    [],
  );
  const highPriorityBroken = useMemo(
    () =>
      INTEGRATION_ARROWS.filter(
        (a) => a.status === 'BELUM_RUSAK' || a.status === 'BELUM_DICEK' || a.prioritas === 'P0',
      ).slice(0, 6),
    [],
  );
  const allowedCount = READY_NOW_MATRIX.filter((r) => r.verdict !== 'JANGAN_DULU').length;
  const blockedCount = READY_NOW_MATRIX.length - allowedCount;

  return (
    <div className="space-y-5">
      <SectionTitle
        title="Cockpit Kesiapan Jujur"
        subtitle={`Satu layar untuk melihat dua kebenaran berdampingan: skor internal ${ledger.modules.length} modul dan kesiapan sambungan end-to-end. Semua angka dihitung langsung dari data/readiness/froyek-readiness.json dan data/readiness/froyek-workspace.json.`}
        right={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('workflow')}
              className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Buka Peta Alur Kerja
            </button>
            <button
              type="button"
              onClick={() => onNavigate('backlog')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Lihat {snap.backlogTotal} PR Backlog
            </button>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="border-slate-300">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Skor Kesiapan {ledger.modules.length} Modul
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-4xl font-black text-slate-900">{snap.moduleScore}</span>
            <span className="text-base font-semibold text-slate-500">/100</span>
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-800">{snap.verdictLabel}</p>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Skor mentah berbobot {snap.rawWeightedScore} · target {snap.targetScore} · {snap.criticalBlockers} blocker kritis terbuka.
          </p>
          {snap.capReason ? (
            <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs leading-relaxed text-rose-900">
              <span className="font-bold">Cap aktif:</span> {snap.capReason}
            </p>
          ) : null}
        </Card>

        <Card className="border-slate-300">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
            <Layers className="h-4 w-4" aria-hidden="true" /> Kesehatan Sambungan End-to-End
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-4xl font-black text-slate-900">{snap.integration.persentaseSiap}%</span>
            <span className="text-xs font-semibold text-slate-600">
              {snap.integration.siap}/{snap.integration.total} panah SIAP
            </span>
          </div>
          <ProgressBar value={snap.integration.persentaseSiap} tone="bg-emerald-600" />
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-900">{snap.integration.siap} SIAP</span>
            <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-900">{snap.integration.sebagian} SEBAGIAN</span>
            <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-rose-900">{snap.integration.belumRusak} BELUM/RUSAK</span>
            <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-slate-800">{snap.integration.belumDicek} BELUM DICEK</span>
          </div>
        </Card>

        <Card className="border-slate-300">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
            <TrendingDown className="h-4 w-4" aria-hidden="true" /> Skor Rantai Terlemah (Bottleneck)
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-4xl font-black text-slate-900">{snap.bottleneckScore}%</span>
            <span className="text-xs font-semibold text-slate-600">Alur {snap.bottleneckFlow}</span>
          </div>
          <p className="mt-1 text-xs font-semibold leading-snug text-slate-800">{snap.bottleneckFlowTitle}</p>
          <div className="mt-2 space-y-1.5">
            {Object.values(snap.integration.byFlow).map((flow) => (
              <div key={flow.flow} className="text-[11px]">
                <div className="flex items-center justify-between gap-2 text-slate-700">
                  <span className="font-semibold">Alur {flow.flow}</span>
                  <span>
                    {flow.siap}/{flow.total} SIAP · {flow.persentaseSiap}%
                  </span>
                </div>
                <ProgressBar value={flow.persentaseSiap} tone={flow.flow === snap.bottleneckFlow ? 'bg-rose-500' : 'bg-slate-500'} />
              </div>
            ))}
          </div>
        </Card>

        <Card className="border-slate-300">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Drift Deploy Radar
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-4xl font-black text-slate-900">{snap.driftTotal}</span>
            <span className="text-xs font-semibold text-slate-600">item drift / belum live</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Kode lokal atau migrasi yang belum dideploy dihitung terpisah agar tidak terlihat seperti sudah live.
          </p>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-1 text-[11px] leading-snug text-slate-700">
            {TRUTH_LAYERS.map((layer) => (
              <li key={layer.id} className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-1">
                <span className="font-semibold">{layer.label}</span>
                <span>{snap.driftByLayer[layer.id] ?? 0} item</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="border-amber-300 bg-amber-50/60">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div className="min-w-0 space-y-2">
            <h3 className="text-sm font-bold text-amber-950">
              Kenapa skor {ledger.modules.length} modul terlihat tinggi tetapi rantai end-to-end tetap pecah di hilir?
            </h3>
            <p className="text-sm leading-relaxed text-amber-950/90">
              Skor modul menilai kualitas internal tiap modul. Ia tidak menjamin data berpindah utuh antar-modul: panah
              integrasi bisa berstatus SEBAGIAN, BELUM_RUSAK, atau BELUM_DICEK walaupun kedua modul ujungnya punya skor
              tinggi. Contoh nyata dari dataset kanonik (diperiksa {snap.latestArrowCheck}):
            </p>
            <div className="grid gap-2 lg:grid-cols-2">
              {brokenExamples.map((arrow) =>
                arrow ? (
                  <div key={arrow.id} className="rounded-xl border border-amber-300 bg-white p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-slate-900">{arrow.id}</span>
                      <StatusBadge status={arrow.status} />
                      <LayerBadge layer={arrow.lapisan} />
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-900">
                      {arrow.dari} → {arrow.ke}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">{arrow.kekurangan}</p>
                  </div>
                ) : null,
              )}
            </div>
            <p className="text-xs font-semibold text-amber-950">
              Rencana perbaikan tersedia di {snap.backlogTotal} PR backlog dan {snap.gapTotal} butir gap audit pada zona berikutnya.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <SectionTitle
            title={`Matriks “Siap Dipakai Sekarang vs Jangan Dipakai Dulu” (${snap.readyNowTotal})`}
            subtitle="Skenario pengguna nyata beserta batas kejujurannya. Hijau = boleh dipakai dengan catatan; merah = jangan dipakai dulu."
            right={
              <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-900">{allowedCount} boleh terbatas</span>
                <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-rose-900">{blockedCount} jangan dulu</span>
              </div>
            }
          />
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {READY_NOW_MATRIX.map((item) => {
              const allowed = item.verdict !== 'JANGAN_DULU';
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 ${allowed ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-200 bg-rose-50/50'}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {allowed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-700" aria-hidden="true" />
                    )}
                    <span className={`text-xs font-bold ${allowed ? 'text-emerald-950' : 'text-rose-950'}`}>{item.verdictLabel}</span>
                    <LayerBadge layer={item.layer} />
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-slate-900">{item.skenario}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">{item.alasan}</p>
                  {item.syarat?.length ? (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-snug text-slate-700">
                      {item.syarat.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <SectionTitle
              title={`Titik Putus Prioritas (${highPriorityBroken.length} dari ${INTEGRATION_ARROWS.length} panah)`}
              subtitle="Panah berstatus BELUM_RUSAK, BELUM_DICEK, atau prioritas P0 yang paling perlu dicek lebih dulu."
            />
            <ul className="mt-3 space-y-2">
              {highPriorityBroken.map((arrow) => (
                <li key={arrow.id} className="rounded-xl border border-slate-200 p-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-black text-slate-900">{arrow.id}</span>
                    <StatusBadge status={arrow.status} />
                    <span className="text-[11px] font-semibold text-slate-500">P{arrow.prioritas.replace('P', '')}</span>
                    <LayerBadge layer={arrow.lapisan} />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    {arrow.dari} → {arrow.ke}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{arrow.ringkas || arrow.kekurangan}</p>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => onNavigate('workflow')}
              className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Jelajahi semua panah & node di Peta Alur <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </Card>

          <Card>
            <SectionTitle title="Drift Deploy — Daftar Lengkap" subtitle="Item yang belum sinkron antara repo lokal dan server produksi." />
            <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
              {DRIFT_ITEMS.map((d) => (
                <li key={d.id} className="rounded-lg border border-slate-200 p-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SeverityBadge severity={d.severity} />
                    <LayerBadge layer={d.layer} />
                    <button
                      type="button"
                      onClick={() => onOpenModule(d.moduleCode)}
                      className="text-[11px] font-bold text-slate-700 underline decoration-dotted hover:text-slate-950"
                    >
                      Modul {d.moduleCode}
                    </button>
                  </div>
                  <p className="mt-1 font-semibold text-slate-900">{d.title}</p>
                  <p className="mt-0.5 leading-relaxed text-slate-600">{d.action}</p>
                </li>
              ))}
            </ul>
          </Card>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('gaps')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-left font-semibold text-slate-800 hover:bg-slate-50"
            >
              {snap.gapTotal} Gap Audit
              <span className="mt-0.5 block text-[11px] font-normal text-slate-500">Matriks kebenaran & cek live DB</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('modules')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-left font-semibold text-slate-800 hover:bg-slate-50"
            >
              {ledger.modules.length} Modul & Dokumen
              <span className="mt-0.5 block text-[11px] font-normal text-slate-500">Rubrik, riwayat, ekspor</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
