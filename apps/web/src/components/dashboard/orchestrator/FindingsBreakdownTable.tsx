import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ExternalLink, ListFilter } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeFindingsReconciliation,
  DOMAIN_LABELS,
  IMPACT_KIND_META,
  type OperationalDomain,
} from '@agent-core/businessAuditor';
import type { RootCauseCluster } from '@agent-core/planOrchestrator';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import type { AgentFindingRecord } from '../../../services/agentPlanService';

interface FindingsBreakdownTableProps {
  findings: readonly AgentFindingRecord[];
  clusters: readonly RootCauseCluster[];
  onOpenFindingsModal: (filter?: { domain?: string; detector?: string }) => void;
}

const DETECTOR_PLAIN_LABELS: Record<string, string> = {
  piutang_jatuh_tempo: 'Tagihan klien belum dibayar lewat jatuh tempo',
  transaksi_tanpa_bukti_atau_ref: 'Pengeluaran tanpa foto nota / nomor bukti',
  saldo_janggal: 'Saldo kas/bank tercatat negatif (janggal)',
  duplikat_transaksi: 'Dugaan catatan pengeluaran ganda / kembar',
  hutang_tanpa_jadwal: 'Hutang vendor tanpa tanggal bayar / lewat tempo',
  jurnal_tidak_seimbang: 'Catatan debit & kredit tidak seimbang',
  total_turunan_tidak_cocok: 'Total proyek tidak cocok dengan rincian biaya/masuk',
  outlier_nominal: 'Nominal pengeluaran jauh lebih besar dari biasanya',
  tenggat_terlewat: 'Target tanggal selesai proyek sudah lewat',
  proyek_lama_tidak_diperbarui: 'Proyek aktif sangat lama belum diperbarui',
  proyek_stagnan_n_hari: 'Progres proyek berhenti / belum ada catatan baru',
  realisasi_tanpa_rap: 'Biaya keluar belum dihubungkan ke pos anggaran (RAP)',
  realisasi_melebihi_rap: 'Biaya keluar melebihi batas anggaran (RAP)',
  status_proyek_tidak_sesuai: 'Status proyek (Aktif/Selesai) tidak cocok dengan progres',
  progres_tanpa_bukti: 'Kemajuan proyek aktif belum ada foto lapangan',
  work_item_tanpa_bobot: 'Daftar pekerjaan belum diberi bobot porsi kerja',
  proyek_metadata_tidak_lengkap: 'Data inti proyek (klien/anggaran/jadwal) masih kosong',
  pihak_master_kosong: 'Tagihan/transaksi belum terhubung ke kontak resmi',
  absensi_janggal: 'Catatan absen ganda atau di luar area proyek',
  data_karyawan_tidak_lengkap: 'Data jabatan/HP/rekening pekerja belum lengkap',
  tidak_absen_n_hari: 'Pekerja aktif beberapa hari tidak tercatat absen',
  anggota_belum_aktivasi: 'Anggota tim diundang namun belum aktif masuk',
  peran_akses_janggal: 'Peran akses anggota tim tidak biasa',
  pr_menggantung: 'Permintaan beli barang menunggu jadi pesanan (PO)',
  po_tanpa_penerimaan: 'Pesanan barang belum ada bukti barang diterima',
  harga_po_menyimpang_rap: 'Harga pesanan barang melebihi rencana anggaran',
  vendor_tanpa_data: 'Pesanan barang belum terhubung ke data supplier',
  portal_klien_basi: 'Tautan portal klien sudah lewat masa berlaku',
  tiket_klien_belum_dijawab: 'Keluhan/pertanyaan klien menunggu tanggapan',
  estimasi_menggantung: 'Penawaran harga sudah dikirim tapi belum ditindaklanjuti',
  referensi_yatim: 'Catatan merujuk data proyek/akun yang tidak ditemukan',
  tanggal_tidak_masuk_akal: 'Tanggal tercatat salah ketik / tidak wajar',
  kolom_penting_kosong: 'Kolom utama data master masih kosong',
  duplikat_master_data: 'Nama proyek atau kontak tercatat lebih dari sekali',
};

export default function FindingsBreakdownTable({
  findings,
  clusters,
  onOpenFindingsModal,
}: FindingsBreakdownTableProps) {
  const [expandedDomains, setExpandedDomains] = useState<Record<string, boolean>>({
    keuangan: true,
    proyek: true,
    sdm: false,
    kualitas_data: false,
    purchasing: false,
    cs: false,
  });

  const operationalFindings = useMemo(
    () => findings.filter((f) => f.domain !== 'kandidat_detektor'),
    [findings],
  );

  const domainGroups = useMemo(() => {
    const domMap = new Map<
      string,
      {
        domain: string;
        label: string;
        count: number;
        maxAgeDays: number;
        detectors: Map<
          string,
          {
            detector: string;
            label: string;
            count: number;
            impactKind: AgentFindingRecord['impactKind'];
            entityRpMap: Map<string, number>;
            oldestAgeDays: number;
            mendesakCount: number;
          }
        >;
      }
    >();

    for (const f of operationalFindings) {
      let domEntry = domMap.get(f.domain);
      if (!domEntry) {
        domEntry = {
          domain: f.domain,
          label: DOMAIN_LABELS[f.domain as OperationalDomain] || f.domain,
          count: 0,
          maxAgeDays: 0,
          detectors: new Map(),
        };
        domMap.set(f.domain, domEntry);
      }
      domEntry.count += 1;
      if (f.ageDays > domEntry.maxAgeDays) domEntry.maxAgeDays = f.ageDays;

      let detEntry = domEntry.detectors.get(f.detector);
      if (!detEntry) {
        detEntry = {
          detector: f.detector,
          label: DETECTOR_PLAIN_LABELS[f.detector] || f.detector.replace(/_/g, ' '),
          count: 0,
          impactKind: f.impactKind,
          entityRpMap: new Map(),
          oldestAgeDays: 0,
          mendesakCount: 0,
        };
        domEntry.detectors.set(f.detector, detEntry);
      }
      detEntry.count += 1;
      if (f.ageDays > detEntry.oldestAgeDays) detEntry.oldestAgeDays = f.ageDays;
      if (f.priorityTier === 'mendesak') detEntry.mendesakCount += 1;
      if (IMPACT_KIND_META[f.impactKind]?.countsAsMoney) {
        const eKey = `${f.entityType}:${f.entityId}`;
        const prev = detEntry.entityRpMap.get(eKey) ?? 0;
        if (f.rupiahImpact > prev) detEntry.entityRpMap.set(eKey, f.rupiahImpact);
      }
    }

    return Array.from(domMap.values())
      .map((d) => ({
        ...d,
        detectorsList: Array.from(d.detectors.values())
          .map((det) => {
            let totalRp = 0;
            for (const v of det.entityRpMap.values()) totalRp += v;
            return { ...det, totalRp };
          })
          .sort((a, b) => b.mendesakCount - a.mendesakCount || b.count - a.count),
      }))
      .sort((a, b) => b.count - a.count);
  }, [operationalFindings]);

  const reconciliation = useMemo(() => {
    const drafts = operationalFindings.map((f) => ({
      domain: f.domain as OperationalDomain,
      detector: f.detector,
      severity: f.severity,
      title: f.title,
      description: f.description,
      rupiahImpact: f.rupiahImpact,
      impactKind: f.impactKind,
      entityType: f.entityType,
      entityId: f.entityId,
      evidenceRefs: f.evidenceRefs,
      dedupeKey: f.dedupeKey,
      rootCauseKey: f.rootCauseKey || `${f.domain}:${f.detector}`,
      ageDays: f.ageDays,
      metadata: f.metadata,
    }));
    const clustersSum =
      clusters.length > 0 ? clusters.reduce((s, c) => s + c.findingCount, 0) : drafts.length;
    return computeFindingsReconciliation({
      findings: drafts,
      clustersCountBySum: clustersSum,
      listRowCount: operationalFindings.length,
    });
  }, [clusters, operationalFindings]);

  return (
    <section
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3 text-[#0F172A]"
      data-testid="findings-breakdown-table"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-black text-[#0F172A]">
            Rincian Catatan per Bidang ({operationalFindings.length} item)
          </h3>
          <p className="text-xs text-[#475569]">
            Klik jenis masalah mana saja untuk membuka daftar satu per satu, mencari nama/nominal, atau mengunduh file Excel (CSV).
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenFindingsModal()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-[#F8FAF9] hover:bg-slate-100 px-3.5 py-2 text-xs font-bold text-[#0F172A]"
        >
          <ListFilter className="w-4 h-4 text-emerald-700" />
          Buka Daftar Lengkap ({operationalFindings.length})
        </button>
      </div>

      {domainGroups.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-5 text-center text-xs text-[#475569]">
          Belum ada temuan terbuka di daftar saat ini.
        </div>
      ) : (
        <div className="space-y-2">
          {domainGroups.map((dom) => {
            const isOpen = expandedDomains[dom.domain] ?? false;
            return (
              <div
                key={dom.domain}
                className="rounded-xl border border-slate-200 bg-[#F8FAF9] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedDomains((prev) => ({ ...prev, [dom.domain]: !isOpen }))
                  }
                  className="w-full min-h-[44px] flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-100/80 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-600 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span className="font-bold text-xs sm:text-sm text-[#0F172A]">
                      {dom.label}
                    </span>
                    <span className="rounded-full bg-white border border-slate-300 px-2 py-0.5 font-mono text-[11px] font-bold text-[#0F172A]">
                      {dom.count} item
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#475569]">
                    <span>{dom.detectorsList.length} jenis masalah</span>
                    {dom.maxAgeDays > 0 && <span>· terlama {dom.maxAgeDays} hari</span>}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-200 bg-white divide-y divide-slate-100">
                    {dom.detectorsList.map((det) => {
                      const kindMeta = IMPACT_KIND_META[det.impactKind];
                      return (
                        <button
                          key={det.detector}
                          type="button"
                          onClick={() =>
                            onOpenFindingsModal({ domain: dom.domain, detector: det.detector })
                          }
                          className="w-full min-h-[48px] flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-emerald-50/40 transition-colors"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="text-xs font-bold text-[#0F172A] flex flex-wrap items-center gap-1.5">
                              <span>{det.label}</span>
                              {det.mendesakCount > 0 && (
                                <span className="rounded bg-rose-100 text-rose-900 px-1.5 py-0.5 text-[10px] font-bold">
                                  {det.mendesakCount} mendesak
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#475569] flex flex-wrap items-center gap-2">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-[#334155]">
                                {kindMeta?.shortLabel || det.impactKind}
                              </span>
                              {det.oldestAgeDays > 0 && <span>Terlama: {det.oldestAgeDays} hari</span>}
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <div className="font-mono text-xs font-bold text-[#0F172A]">
                                {det.count} item
                              </div>
                              <div className="font-mono text-[11px] text-[#475569]">
                                {kindMeta?.countsAsMoney && det.totalRp > 0
                                  ? formatHonestIdr(det.totalRp)
                                  : 'Bukan hitungan uang'}
                              </div>
                            </div>
                            <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Footer Rekonsiliasi Otomatis */}
      <div
        className={`rounded-xl border px-3.5 py-2.5 text-[11.5px] flex flex-wrap items-center justify-between gap-2 ${
          reconciliation.reconciled
            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
            : 'border-amber-300 bg-amber-50 text-amber-950'
        }`}
        data-testid="reconciliation-footer"
      >
        <div className="flex items-center gap-2 font-semibold">
          {reconciliation.reconciled ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          )}
          <span>
            {reconciliation.reconciled
              ? 'Semua jumlah catatan cocok (100%): '
              : `Ada selisih jumlah catatan yang perlu dicek ulang (${reconciliation.mismatches.join(' ')}) `}
          </span>
        </div>
        <div className="font-mono text-[11px]">
          Total {reconciliation.totalFindings} = Jumlah Bidang {reconciliation.sumByDomain} = Kelompok{' '}
          {reconciliation.sumByCluster} = Baris Daftar {reconciliation.listRowCount}
        </div>
      </div>
    </section>
  );
}
