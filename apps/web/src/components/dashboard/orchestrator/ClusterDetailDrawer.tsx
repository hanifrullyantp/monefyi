import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DOMAIN_LABELS,
  IMPACT_KIND_META,
  type OperationalDomain,
} from '@agent-core/businessAuditor';
import type { RootCauseCluster } from '@agent-core/planOrchestrator';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import type {
  AgentFindingRecord,
  AgentPlanStepRecord,
  ClusterChoiceEntry,
  ClusterDecisionOption,
} from '../../../services/agentPlanService';

interface ClusterDetailDrawerProps {
  open: boolean;
  cluster: RootCauseCluster | null;
  findings: readonly AgentFindingRecord[];
  relatedStep: AgentPlanStepRecord | null;
  savedChoice?: ClusterChoiceEntry;
  onClose: () => void;
  onSaveChoice: (
    option: ClusterDecisionOption,
    ignoreReason?: string,
    directive?: string,
  ) => Promise<boolean>;
  onSavePolicy: (
    policyKey: string,
    policyValue: Record<string, unknown>,
    answerLabel?: string,
  ) => Promise<boolean>;
  onApproveAndRunStep?: (stepId: string) => Promise<void>;
  onOpenFindingsModal: (filter?: { domain?: string; detector?: string }) => void;
  onOpenChatWithContext: (promptText: string, clusterTitle: string, rootCauseKey: string) => void;
  onNavigateRoute: (route: string) => void;
}

const OPTION_CARDS: Array<{
  id: ClusterDecisionOption;
  title: string;
  desc: string;
  safety: string;
}> = [
  {
    id: 'A',
    title: 'A. Biarkan AI rapikan yang aman & bisa dibatalkan',
    desc: 'AI menyiapkan atau menyelaraskan data rutin sesuai batas aturan aman. Tidak mengirim pesan ke klien dan tidak menghapus data.',
    safety: 'Paling praktis · Bisa dibatalkan kapan saja',
  },
  {
    id: 'B',
    title: 'B. Siapkan draf & minta izin saya dulu',
    desc: 'AI hanya membuat draf pemeriksaan. Perubahan baru berjalan setelah Anda klik Setujui.',
    safety: 'Kontrol penuh · Cocok untuk uang/tagihan',
  },
  {
    id: 'C',
    title: 'C. Saya cek & lengkapi sendiri di halaman modul',
    desc: 'Simpan sebagai pengingat di daftar Anda agar bisa langsung dilengkapi di halaman keuangan/proyek.',
    safety: 'Tanpa sentuhan AI',
  },
  {
    id: 'D',
    title: 'D. Abaikan kelompok masalah ini (beri alasan)',
    desc: 'Tandai tidak perlu diperiksa lagi pada pindai berikutnya agar tidak mengganggu skor usaha Anda.',
    safety: 'Bisa diaktifkan kembali kapan saja',
  },
];

const WHY_IMPORTANT: Record<string, string> = {
  penagihan_piutang_terlambat:
    'Tagihan yang lewat tanggal bisa membuat uang masuk tertahan padahal pekerjaan sudah keluar biaya.',
  disiplin_bukti_keuangan:
    'Bukti nota memastikan angka biaya yang keluar benar dan mudah dicocokkan saat tutup buku atau pemeriksaan pajak.',
  integritas_buku_besar:
    'Jika saldo kas tercatat minus atau debit tidak sama dengan kredit, laporan untung-rugi dan sisa uang usaha bisa menipu.',
  keterlambatan_jadwal_proyek:
    'Proyek yang melewati jadwal membuat modal tertahan dan berisiko dikomplain oleh klien.',
  kontrol_rap_realisasi:
    'Jika belanja proyek tidak dicocokkan ke anggaran awal (RAP), pemilik sulit melihat proyek mana yang rugi atau boros.',
  master_pihak_belum_terbentuk:
    'Menghubungkan transaksi ke daftar kontak resmi memudahkan melihat total tagihan atau hutang per pelanggan dan supplier.',
};

export default function ClusterDetailDrawer({
  open,
  cluster,
  findings,
  relatedStep,
  savedChoice,
  onClose,
  onSaveChoice,
  onSavePolicy,
  onApproveAndRunStep,
  onOpenFindingsModal,
  onOpenChatWithContext,
  onNavigateRoute,
}: ClusterDetailDrawerProps) {
  const [selectedOption, setSelectedOption] = useState<ClusterDecisionOption>(
    savedChoice?.option ?? 'B',
  );
  const [ignoreReason, setIgnoreReason] = useState(savedChoice?.ignoreReason ?? '');
  const [directive, setDirective] = useState(savedChoice?.directive ?? '');
  const [saving, setSaving] = useState(false);
  const [savingPolicyKey, setSavingPolicyKey] = useState<string | null>(null);

  useEffect(() => {
    if (cluster) {
      setSelectedOption(savedChoice?.option ?? (relatedStep?.fixClass === 'A_otomatis_reversible' ? 'A' : 'B'));
      setIgnoreReason(savedChoice?.ignoreReason ?? '');
      setDirective(savedChoice?.directive ?? '');
    }
  }, [cluster, savedChoice, relatedStep]);

  if (!open || !cluster) return null;

  const clusterFindings = findings.filter(
    (f) => f.rootCauseKey === cluster.rootCauseKey || (f.domain === cluster.domain && cluster.detectors.includes(f.detector)),
  );
  const examples = clusterFindings.slice(0, 3);
  const kindMeta = IMPACT_KIND_META[cluster.primaryImpactKind];
  const whyText =
    WHY_IMPORTANT[cluster.rootCauseKey] ||
    'Menjaga data usaha tetap rapi membuat laporan keuntungan dan posisi kas harian benar.';
  const showReceiptPolicy =
    cluster.rootCauseKey === 'disiplin_bukti_keuangan' ||
    cluster.detectors.includes('transaksi_tanpa_bukti_atau_ref');

  const starterChips = [
    `Jelaskan sederhana soal "${cluster.title}" dan apa bahayanya jika dibiarkan`,
    `Untuk "${cluster.title}", mana contoh yang paling mendesak dibereskan dulu?`,
    `Apakah temuan "${cluster.title}" ini benar masalah atau sekadar catatan lama?`,
    `Tunjukkan cara paling cepat merapikan ${cluster.findingCount} kasus ini tanpa salah angka`,
  ];

  const handleSave = async (runAfter = false) => {
    if (selectedOption === 'D' && !ignoreReason.trim()) return;
    setSaving(true);
    try {
      const ok = await onSaveChoice(
        selectedOption,
        selectedOption === 'D' ? ignoreReason.trim() : undefined,
        directive.trim() || undefined,
      );
      if (ok && runAfter && selectedOption === 'A' && relatedStep && onApproveAndRunStep) {
        await onApproveAndRunStep(relatedStep.id);
      }
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex justify-end bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail kelompok ${cluster.title}`}
      data-testid="cluster-detail-drawer"
    >
      <div className="flex flex-col w-full sm:max-w-xl h-full bg-white text-[#0F172A] shadow-2xl border-l border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-[#F8FAF9] px-4 py-3.5">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 font-bold">
                {DOMAIN_LABELS[cluster.domain as OperationalDomain] ?? cluster.domain}
              </span>
              <span className="rounded-md bg-amber-100 text-amber-950 px-2 py-0.5 font-bold">
                {cluster.findingCount} catatan
              </span>
              {cluster.totalRupiahImpact > 0 && (
                <span className="rounded-md bg-rose-50 border border-rose-200 text-rose-900 px-2 py-0.5 font-mono font-bold">
                  {formatHonestIdr(cluster.totalRupiahImpact)}
                </span>
              )}
            </div>
            <h3 className="text-base font-black text-[#0F172A] leading-snug">{cluster.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup laci detail"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* 1. Apa masalahnya + 3 contoh */}
          <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-black text-[#0F172A]">1. Apa masalahnya? ({examples.length} contoh nyata)</div>
              <button
                type="button"
                onClick={() =>
                  onOpenFindingsModal({ domain: cluster.domain, detector: cluster.detectors[0] })
                }
                className="inline-flex items-center gap-1 font-bold text-emerald-800 hover:underline"
              >
                Lihat semua ({cluster.findingCount})
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
            {examples.length === 0 ? (
              <p className="text-[#475569]">
                Kelompok ini mencakup {cluster.findingCount} catatan yang perlu diperiksa satu per satu.
              </p>
            ) : (
              <div className="space-y-1.5">
                {examples.map((ex) => (
                  <div
                    key={ex.id}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A] truncate">
                        {ex.entityDisplayName || ex.title}
                      </div>
                      <div className="text-[11px] text-[#475569] truncate">
                        {ex.eventDate ? `${ex.eventDate} · ` : ''}
                        {ex.reasonFlagged}
                      </div>
                    </div>
                    {ex.rupiahImpact > 0 && (
                      <span className="font-mono font-bold text-[#0F172A] shrink-0">
                        {formatHonestIdr(ex.rupiahImpact)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Kenapa penting + 3. Dugaan awal AI */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1">
              <div className="font-black text-[#0F172A]">2. Kenapa penting?</div>
              <p className="text-[#334155] leading-relaxed">{whyText}</p>
              <p className="text-[11px] text-[#475569] pt-1">
                <strong>Jenis dampak:</strong> {kindMeta?.label} — {kindMeta?.disclaimer}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-1">
              <div className="font-black text-amber-950 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                3. Dugaan awal AI
              </div>
              <p className="text-[#334155] leading-relaxed">
                {cluster.llmSummary ||
                  'Kemungkinan catatan belum sempat dilengkapi saat input lapangan atau transaksi lama belum ditutup.'}
              </p>
            </div>
          </div>

          {/* 4. Yang akan dilakukan AI & Jaminan */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2">
            <div className="font-black text-emerald-950 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              4. Yang akan dilakukan AI
            </div>
            <p className="text-[#0F172A] leading-relaxed">
              {relatedStep?.description ||
                'AI menyusun langkah terukur dan menunggu pilihan Anda terlebih dahulu.'}
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px] font-bold text-emerald-900">
              <span className="rounded-full bg-white border border-emerald-300 px-2.5 py-0.5">
                ✓ Tidak kirim WA/Email otomatis
              </span>
              <span className="rounded-full bg-white border border-emerald-300 px-2.5 py-0.5">
                ✓ Tidak hapus data lama
              </span>
              <span className="rounded-full bg-white border border-emerald-300 px-2.5 py-0.5">
                ✓ Bisa dibatalkan (Undo)
              </span>
            </div>
          </div>

          {/* Pertanyaan Aturan Usaha untuk nota kecil */}
          {showReceiptPolicy && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-2">
              <div className="font-black text-sky-950">Aturan Nota Usaha Anda</div>
              <p className="text-[#334155]">
                Pengeluaran kecil (seperti bensin/parkir/es) sering tidak punya foto nota. Pilih batas nota untuk usaha Anda:
              </p>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: 'Di bawah Rp 100 rb bebas nota', amount: 100_000 },
                  { label: 'Di bawah Rp 500 rb bebas nota', amount: 500_000 },
                  { label: 'Semua tetap wajib nota', amount: 0 },
                ].map((opt) => (
                  <button
                    key={opt.amount}
                    type="button"
                    disabled={savingPolicyKey !== null}
                    onClick={async () => {
                      setSavingPolicyKey(String(opt.amount));
                      try {
                        await onSavePolicy(
                          'receipt_exempt_below_rp',
                          { amount: opt.amount },
                          opt.label,
                        );
                      } finally {
                        setSavingPolicyKey(null);
                      }
                    }}
                    className="min-h-[44px] rounded-xl border border-sky-300 bg-white hover:bg-sky-100 px-3 py-1.5 text-xs font-bold text-sky-950"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 5. Pilihan Anda A / B / C / D */}
          <div className="space-y-2">
            <div className="font-black text-[#0F172A]">5. Pilih apa yang harus dilakukan</div>
            <div className="space-y-2">
              {OPTION_CARDS.map((opt) => {
                const active = selectedOption === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedOption(opt.id)}
                    className={`w-full min-h-[44px] rounded-xl border p-3 text-left transition-colors space-y-1 ${
                      active
                        ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">{opt.title}</span>
                      {active && <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[#334155]">{opt.desc}</p>
                    <div className="text-[10.5px] font-semibold text-emerald-800">{opt.safety}</div>
                  </button>
                );
              })}
            </div>

            {selectedOption === 'D' && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-1.5">
                <label className="block font-bold text-[#0F172A]">
                  Alasan mengabaikan (wajib diisi agar AI ingat):
                </label>
                <input
                  type="text"
                  value={ignoreReason}
                  onChange={(e) => setIgnoreReason(e.target.value)}
                  placeholder="Contoh: Nota lama tahun lalu sudah tutup buku"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                />
              </div>
            )}

            {(selectedOption === 'A' || selectedOption === 'B') && (
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                  Catatan tambahan untuk AI (opsional):
                </label>
                <input
                  type="text"
                  value={directive}
                  onChange={(e) => setDirective(e.target.value)}
                  placeholder="Contoh: Fokuskan proyek aktif bulan ini dulu"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
            )}

            {selectedOption === 'C' && examples[0]?.appRoute && (
              <button
                type="button"
                onClick={() => onNavigateRoute(examples[0].appRoute)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-[#F8FAF9] px-3.5 py-2 font-bold text-[#0F172A]"
              >
                Buka Halaman Terkait Sekarang <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 6. Pertanyaan siap klik ke Chat AI */}
          <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 space-y-2">
            <div className="font-black text-[#0F172A] flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-emerald-700" />
              Masih ragu? Tanya AI dengan satu klik
            </div>
            <div className="flex flex-wrap gap-1.5">
              {starterChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() =>
                    onOpenChatWithContext(chip, cluster.title, cluster.rootCauseKey)
                  }
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white hover:border-emerald-500 px-3 py-1.5 text-left text-[11px] font-semibold text-[#0F172A]"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="border-t border-slate-200 bg-[#F8FAF9] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenChatWithContext(
                `Bantu saya mengambil keputusan terbaik untuk kelompok masalah "${cluster.title}" (${cluster.findingCount} kasus).`,
                cluster.title,
                cluster.rootCauseKey,
              )
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-[#0F172A]"
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-700" />
            Lanjutkan di Chat Utama
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || (selectedOption === 'D' && !ignoreReason.trim())}
              onClick={() => void handleSave(false)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-700 bg-white hover:bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 disabled:opacity-45"
            >
              {saving ? 'Menyimpan...' : 'Simpan pilihan'}
            </button>
            {selectedOption === 'A' && relatedStep && onApproveAndRunStep && relatedStep.fixClass === 'A_otomatis_reversible' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-45"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Setujui &amp; Rapikan Sekarang
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
