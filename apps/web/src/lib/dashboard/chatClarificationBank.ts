import type { AgentFindingRecord, AgentPlanRecord } from '../../services/agentPlanService';

export interface ClarificationTemplate {
  detectorOrRootKey: string;
  questionSummary: string;
  chips: string[];
  nextActions: Array<{
    label: string;
    action: 'open_plan' | 'open_findings' | 'prefill';
    prefillText?: string;
  }>;
}

export const CHAT_CLARIFICATION_BANK: Record<string, ClarificationTemplate> = {
  piutang_jatuh_tempo: {
    detectorOrRootKey: 'piutang_jatuh_tempo',
    questionSummary:
      'Tagihan pelanggan sudah melewati tanggal jatuh tempo. Sebelum menagih, pastikan apakah ini tagihan klien betulan atau catatan stok internal.',
    chips: [
      'Mana tagihan yang paling besar dan paling mendesak?',
      'Buatkan draf sopan untuk menagih pelanggan (jangan kirim otomatis)',
      'Jika tertulis WORKSHOP atau internal, bagaimana cara merapikannya?',
    ],
    nextActions: [
      { label: 'Buka Rencana Perbaikan', action: 'open_plan' },
      { label: 'Tanya cara menagih aman', action: 'prefill', prefillText: 'Bagaimana cara menindaklanjuti tagihan jatuh tempo tanpa salah kirim ke pelanggan?' },
    ],
  },
  transaksi_tanpa_bukti_atau_ref: {
    detectorOrRootKey: 'transaksi_tanpa_bukti_atau_ref',
    questionSummary:
      'Ada pengeluaran yang belum punya foto struk/nota. Anda bisa menetapkan batas uang kecil yang tidak wajib foto agar pencatatan tidak merepotkan.',
    chips: [
      'Kelompokkan nota yang nilainya di atas Rp 1 juta saja',
      'Atur pengeluaran kecil di bawah Rp 500 ribu bebas foto nota',
      'Mana transaksi besar tanpa nota yang belum masuk buku pembukuan?',
    ],
    nextActions: [
      { label: 'Buka Rencana Perbaikan', action: 'open_plan' },
      { label: 'Cek pengeluaran tanpa nota', action: 'open_findings' },
    ],
  },
  saldo_janggal: {
    detectorOrRootKey: 'saldo_janggal',
    questionSummary:
      'Saldo akun kas tercatat negatif. Biasanya terjadi karena pengeluaran sudah dicatat tetapi kas masuknya belum dicatat atau salah pilih dompet.',
    chips: [
      'Akun kas mana yang saldonya minus dan sejak kapan?',
      'Apakah ada transaksi pengeluaran yang tercatat dua kali?',
      'Langkah aman memperbaiki saldo kas tanpa hapus data lama',
    ],
    nextActions: [
      { label: 'Buka Rencana Perbaikan', action: 'open_plan' },
      { label: 'Cek catatan kas', action: 'open_findings' },
    ],
  },
  tenggat_terlewat: {
    detectorOrRootKey: 'tenggat_terlewat',
    questionSummary:
      'Proyek melewati tanggal target selesai. Beri tahu AI apakah proyek ini sebenarnya sudah beres di lapangan atau memang butuh perpanjangan waktu.',
    chips: [
      'Proyek mana saja yang sudah selesai tapi statusnya masih Aktif?',
      'Proyek aktif mana yang paling kritis lewat jadwal?',
      'Bagaimana cara perbarui progres lapangan yang benar?',
    ],
    nextActions: [
      { label: 'Buka Rencana Perbaikan', action: 'open_plan' },
    ],
  },
  realisasi_tanpa_rap: {
    detectorOrRootKey: 'realisasi_tanpa_rap',
    questionSummary:
      'Ada biaya yang sudah keluar tetapi belum dikaitkan ke pos anggaran proyek (RAP), sehingga laporan untung-rugi per proyek belum lengkap.',
    chips: [
      'Tunjukkan 5 pengeluaran terbesar yang belum masuk pos RAP',
      'Cara cepat menghubungkan biaya ke pos anggaran tanpa mengubah kas',
    ],
    nextActions: [
      { label: 'Buka Rencana Perbaikan', action: 'open_plan' },
    ],
  },
  absensi_janggal: {
    detectorOrRootKey: 'absensi_janggal',
    questionSummary:
      'Ada catatan hadir ganda di hari yang sama atau absen di luar lokasi proyek. Pastikan apakah tukang memang kerja lembur atau lupa checkout.',
    chips: [
      'Siapa pekerja yang absennya tercatat di luar lokasi proyek?',
      'Apakah ini memengaruhi hitungan gaji minggu ini?',
    ],
    nextActions: [
      { label: 'Buka Rencana Perbaikan', action: 'open_plan' },
    ],
  },
  pihak_master_kosong: {
    detectorOrRootKey: 'pihak_master_kosong',
    questionSummary:
      'Beberapa tagihan atau belanja belum tersambung ke kontak resmi supplier/klien sehingga rekap per orang belum rapi.',
    chips: [
      'Daftar nama pelanggan atau supplier yang paling sering muncul',
      'Bisakah AI membantu kelompokkan kontak tanpa mengubah nominal?',
    ],
    nextActions: [
      { label: 'Buka Rencana Perbaikan', action: 'open_plan' },
    ],
  },
};

export function resolveChatStarterContext(params: {
  quotedText?: string | null;
  scopeLabel?: string | null;
  scopeId?: string | null;
  activePlan?: AgentPlanRecord | null;
  findings?: readonly AgentFindingRecord[];
}): {
  hasSpecificContext: boolean;
  greetingTitle: string;
  greetingSubtitle: string;
  chips: string[];
  nextActions: ClarificationTemplate['nextActions'];
} {
  const hay = `${params.quotedText || ''} ${params.scopeLabel || ''} ${params.scopeId || ''}`.toLowerCase();
  for (const key of Object.keys(CHAT_CLARIFICATION_BANK)) {
    const cleanKey = key.replace(/_/g, ' ');
    if (hay.includes(key) || hay.includes(cleanKey)) {
      const tpl = CHAT_CLARIFICATION_BANK[key];
      return {
        hasSpecificContext: true,
        greetingTitle: params.scopeLabel
          ? `Membahas: ${params.scopeLabel}`
          : 'Konteks Masalah Dipilih',
        greetingSubtitle: tpl.questionSummary,
        chips: tpl.chips,
        nextActions: tpl.nextActions,
      };
    }
  }

  if (params.quotedText || params.scopeLabel) {
    return {
      hasSpecificContext: true,
      greetingTitle: params.scopeLabel
        ? `Membahas: ${params.scopeLabel}`
        : 'Konteks Catatan Dipilih',
      greetingSubtitle:
        params.quotedText ||
        'Silakan pilih salah satu pertanyaan di bawah atau ketik pertanyaan Anda sendiri.',
      chips: [
        'Jelaskan masalah ini pakai bahasa sederhana (apa dampaknya ke uang saya?)',
        'Mana tindakan yang paling aman dan bisa dibatalkan?',
        'Langkah apa yang sebaiknya saya pilih sekarang?',
      ],
      nextActions: [{ label: 'Buka Rencana Perbaikan', action: 'open_plan' }],
    };
  }

  const openCount = (params.findings ?? []).filter((f) => f.domain !== 'kandidat_detektor').length;
  return {
    hasSpecificContext: false,
    greetingTitle: 'Halo! Ada yang ingin dicek di usaha Anda hari ini?',
    greetingSubtitle:
      openCount > 0
        ? `Saat ini ada ${openCount} catatan yang menunggu dicek. Pilih topik di bawah untuk langsung mulai:`
        : 'Saya siap membantu mengecek kesehatan kas, tagihan pelanggan, proyek berjalan, atau mencatat biaya baru.',
    chips: [
      'Apa 3 hal terpenting yang harus saya bereskan hari ini?',
      'Siapa pelanggan yang tagihannya sudah lewat jatuh tempo?',
      'Proyek mana yang jadwalnya terlambat atau belum ada update?',
      'Bagaimana kondisi kas masuk dan keluar bulan ini?',
    ],
    nextActions: params.activePlan
      ? [{ label: 'Buka Rencana Perbaikan', action: 'open_plan' }]
      : [],
  };
}
