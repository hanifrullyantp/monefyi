import type { Decision, ProjectItem } from './futuristicAdapter';
import { formatHonestIdr } from './honestNumberFormat';

export interface DecisionActionOption {
  id: string;
  label: string;
  description: string;
  buttonLabel: string;
  tone: 'emerald' | 'amber' | 'sky';
  isDefault?: boolean;
}

export type DecisionSourceKind = 'receivables' | 'project' | 'finance' | 'hr';

export interface StructuredDecisionView {
  headline: string;
  categoryLabel: string;
  projectName: string;
  projectId?: string;
  subjectLabel: string;
  subjectValue: string;
  amountRp: number | null;
  amountText: string;
  riskLabel: string;
  isSafeRisk: boolean;
  openSourceLabel: string;
  openSourceKind: DecisionSourceKind;
  purposeSummary: string;
  reasonText: string;
  impactText: string;
  actionOptions: DecisionActionOption[];
}

const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatIsoDateShortId(isoOrText: string): string {
  const m = String(isoOrText || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoOrText;
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = MONTHS_SHORT_ID[monthIdx] ?? m[2];
  return `${day} ${monthName} ${year}`;
}

function normalizeInlineRupiah(raw: string): string {
  // Ubah format "Rp 1,504,000" menjadi "Rp 1.504.000" agar seragam Indonesia
  return raw.replace(/Rp\s*([\d,]+)/gi, (full, numStr: string) => {
    if (!numStr.includes(',')) return full;
    const digits = numStr.replace(/,/g, '');
    const parsed = Number(digits);
    if (!Number.isFinite(parsed) || parsed <= 0) return full;
    return formatHonestIdr(parsed, { exact: true });
  });
}

function stripRawDraftPrefix(text: string): string {
  return String(text || '')
    .replace(
      /^(?:DRAF|DRAFT)\s+aman\s*(?:\([^)]*\))?\s*:\s*/i,
      '',
    )
    .replace(/^(?:DRAF|DRAFT)\s*:\s*/i, '')
    .replace(/\bDRAF\s+aman\s*/gi, '')
    .trim();
}

function extractAmountRpFromDecision(d: Decision): number | null {
  if (typeof d.exactAmountRp === 'number' && Number.isFinite(d.exactAmountRp) && d.exactAmountRp > 0) {
    return Math.round(d.exactAmountRp);
  }
  const combined = `${d.title} ${d.detail}`;
  const m = combined.match(/Rp\s*([\d.,]+)/i);
  if (!m) return null;
  const digits = m[1].replace(/[.,]/g, '');
  const num = Number(digits);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function findMatchingProject(
  d: Decision,
  projects: ProjectItem[],
): { name: string; id?: string } {
  if (d.projectId) {
    const exact = projects.find((p) => p.id === d.projectId);
    if (exact) return { name: exact.name, id: exact.id };
  }

  const hay = `${d.title} ${d.detail}`.toLowerCase();
  // Cari kecocokan nama proyek terpanjang dulu agar lebih spesifik
  const sorted = [...projects].sort((a, b) => b.name.length - a.name.length);
  for (const p of sorted) {
    const pname = p.name.trim().toLowerCase();
    if (pname.length >= 4 && hay.includes(pname)) {
      return { name: p.name, id: p.id };
    }
  }

  // Cocokkan kata kunci khas workshop / kanopi
  if (hay.includes('workshop')) {
    const workshopProj = projects.find((p) =>
      p.name.toLowerCase().includes('workshop'),
    );
    if (workshopProj) {
      return { name: workshopProj.name, id: workshopProj.id };
    }
    return { name: 'Umum / Workshop' };
  }

  return { name: 'Umum (lintas proyek)' };
}

function stripSubjectPrefix(title: string): string {
  return String(title || '')
    .replace(
      /^(?:Tindak Lanjut Piutang|Konfirmasi Piutang|Pembayaran Piutang|Tindak Lanjut|Konfirmasi|Review|Cek)\s*:\s*/i,
      '',
    )
    .trim();
}

function isReceivableDecision(d: Decision): boolean {
  const hay = `${d.title} ${d.detail} ${d.kind}`.toLowerCase();
  return (
    hay.includes('piutang') ||
    hay.includes('tagih') ||
    hay.includes('jatuh tempo') ||
    d.kind === 'finance_reminder'
  );
}

function isInternalReceivableLookalike(subject: string, detail: string): boolean {
  const hay = `${subject} ${detail}`.toLowerCase();
  return (
    /\bworkshop\b/.test(hay) ||
    /\bowner\b/.test(hay) ||
    /\binternal\b/.test(hay) ||
    /\b(?:galvanis|holo|hollow|semen|pasir|engsel|besi|cat|btg)\b/.test(hay)
  );
}

export function buildStructuredDecisionView(
  d: Decision,
  projects: ProjectItem[] = [],
  agentCall?: string,
): StructuredDecisionView {
  const matchedProj = findMatchingProject(d, projects);
  const amountRp = extractAmountRpFromDecision(d);
  const amountText =
    amountRp !== null ? formatHonestIdr(amountRp, { exact: true }) : 'Tidak bernominal';

  const rawCostLower = String(d.cost || '').toLowerCase();
  const isSafeRisk =
    !rawCostLower.includes('tinggi') && !rawCostLower.includes('bahaya');
  const riskLabel = isSafeRisk ? 'Aman (bisa dibatalkan)' : 'Perlu dicek dulu';

  const cleanDetailRaw = normalizeInlineRupiah(stripRawDraftPrefix(d.detail));
  const cleanDetailDates = cleanDetailRaw.replace(/\d{4}-\d{2}-\d{2}/g, (iso) =>
    formatIsoDateShortId(iso),
  );

  if (isReceivableDecision(d)) {
    const subject = stripSubjectPrefix(d.title) || 'Tagihan pelanggan';
    const internalLook = isInternalReceivableLookalike(subject, d.detail);
    const dueMatch = String(d.detail || '').match(/jatuh\s*tempo\s*(\d{4}-\d{2}-\d{2})/i);
    const dueText = dueMatch ? formatIsoDateShortId(dueMatch[1]) : null;
    const totalCountMatch = String(d.detail || '').match(/(\d+)\s*piutang/i);
    const overdueCount = totalCountMatch ? Number(totalCountMatch[1]) : null;

    const amountPart = amountRp !== null ? ` ${amountText}` : '';
    const duePart = dueText ? ` jatuh tempo ${dueText}` : '';
    const countPart =
      overdueCount && overdueCount > 1
        ? ` (bagian dari ${overdueCount} piutang lewat tempo)`
        : '';

    const purposeSummary =
      amountPart || duePart
        ? `Butuh konfirmasi piutang${amountPart}${duePart} dari ${subject}${countPart}.`
        : cleanDetailDates ||
          `Butuh konfirmasi piutang dari ${subject} agar pencatatan tetap akurat.`;

    const headline = internalLook ? 'Konfirmasi Piutang Internal' : 'Konfirmasi Piutang';

    const reasonText = internalLook
      ? `Catatan piutang atas nama "${subject}" tampak seperti pembelian material/kebutuhan workshop internal${dueText ? ` (lewat tempo sejak ${dueText})` : ''}, sehingga berisiko menggelembungkan piutang pelanggan jika tidak dirapikan.`
      : `Tagihan dari "${subject}"${dueText ? ` sudah melewati jatuh tempo ${dueText}` : ' masih berstatus belum lunas'}, sehingga perlu kepastian apakah sudah dibayar, perlu ditagih, atau dikoreksi.`;

    const impactText =
      amountRp !== null
        ? `Laporan keuangan dan daftar piutang senilai ${amountText} menjadi jujur dan sesuai kondisi nyata.`
        : 'Daftar piutang dan arus kas masuk proyek menjadi lebih akurat.';

    const actionOptions: DecisionActionOption[] = [
      {
        id: 'mark_internal_writeoff',
        label: 'Pindahkan ke belanja internal / pemutihan',
        description:
          'Menandai piutang ini untuk dipindahkan ke catatan internal atau pemutihan agar tidak dianggap tagihan pelanggan. Tidak mengirim pesan ke siapa pun.',
        buttonLabel: 'Simpan usulan pemutihan / koreksi',
        tone: 'amber',
        isDefault: internalLook,
      },
      {
        id: 'mark_paid',
        label: 'Tandai sudah dibayar (lunas)',
        description:
          'Mencatat konfirmasi bahwa piutang ini sebenarnya sudah dibayar agar siap dicocokkan di menu Keuangan. Tidak mengirim pesan otomatis.',
        buttonLabel: 'Tandai piutang sudah dibayar',
        tone: 'sky',
        isDefault: false,
      },
      {
        id: 'create_collection_task',
        label: 'Buat tugas tagih ke pelanggan',
        description:
          'Membuat pengingat tugas penagihan di sistem Froyek untuk tim Anda. Tidak mengirim pesan WhatsApp/email otomatis ke pelanggan.',
        buttonLabel: 'Buat tugas tagih (tidak kirim pesan)',
        tone: 'emerald',
        isDefault: !internalLook,
      },
    ];

    return {
      headline,
      categoryLabel: agentCall || 'Keuangan',
      projectName: matchedProj.name,
      projectId: matchedProj.id,
      subjectLabel: 'Piutang',
      subjectValue: subject,
      amountRp,
      amountText,
      riskLabel,
      isSafeRisk,
      openSourceLabel: 'Buka Piutang',
      openSourceKind: 'receivables',
      purposeSummary,
      reasonText,
      impactText,
      actionOptions,
    };
  }

  // Kasus bon/kasbon atau persetujuan biaya proyek
  const lowerAll = `${d.title} ${d.detail} ${d.kind}`.toLowerCase();
  const isBonOrFinance =
    d.kind === 'bon_request' ||
    lowerAll.includes('bon') ||
    lowerAll.includes('kas') ||
    lowerAll.includes('belanja') ||
    d.agentId === 'keuangan';
  const isHr = d.agentId === 'hrd' || lowerAll.includes('absen') || lowerAll.includes('gaji');

  const headline = isBonOrFinance
    ? 'Konfirmasi Pengajuan Dana'
    : isHr
      ? 'Konfirmasi Catatan Tim'
      : lowerAll.includes('jadwal') || lowerAll.includes('terlambat')
        ? 'Konfirmasi Jadwal Proyek'
        : 'Konfirmasi Tugas Proyek';

  const openSourceKind: DecisionSourceKind = isHr
    ? 'hr'
    : isBonOrFinance
      ? 'finance'
      : 'project';
  const openSourceLabel = isHr
    ? 'Buka Absensi'
    : isBonOrFinance
      ? 'Buka Keuangan'
      : 'Buka Proyek';

  const subject = stripSubjectPrefix(d.title) || d.title;
  const purposeSummary =
    cleanDetailDates ||
    `Membutuhkan konfirmasi Anda untuk "${subject}"${amountRp ? ` senilai ${amountText}` : ''}.`;

  const reasonText =
    d.sop &&
    !d.sop.includes('Usulan ini berdampak langsung ke operasional atau keuangan')
      ? d.sop
      : isBonOrFinance
        ? 'Agar setiap uang keluar atau kasbon memiliki catatan proyek yang jelas sebelum disetujui.'
        : 'Agar status pekerjaan, progres lapangan, dan kelengkapan data proyek tetap sesuai kenyataan.';

  const impactText =
    d.impact ||
    (amountRp
      ? `Menjaga catatan keuangan senilai ${amountText} tetap rapi dan terkontrol.`
      : 'Memastikan jadwal dan data proyek tetap terbarui.');

  const actionOptions: DecisionActionOption[] = isBonOrFinance
    ? [
        {
          id: 'approve_record',
          label: 'Setujui & catat di daftar tugas resmi',
          description:
            'Menyetujui pengajuan ini ke catatan resmi dan siap dibatalkan kapan saja bila ada koreksi. Tidak mengirim pesan ke luar.',
          buttonLabel: 'Setujui & catat (bisa dibatalkan)',
          tone: 'emerald',
          isDefault: true,
        },
        {
          id: 'flag_review_finance',
          label: 'Tandai perlu cek bukti/nota dulu',
          description:
            'Menyimpan permintaan cek nota sebelum pencairan atau pencatatan akhir dilakukan.',
          buttonLabel: 'Minta cek bukti nota dulu',
          tone: 'amber',
        },
      ]
    : [
        {
          id: 'save_task',
          label: 'Catat tindak lanjut di halaman Proyek',
          description:
            'Mencatat pengingat tindak lanjut untuk tim internal di Froyek. Tidak mengirim pesan otomatis ke pelanggan.',
          buttonLabel: 'Buat tugas tindak lanjut (tidak kirim pesan)',
          tone: 'emerald',
          isDefault: true,
        },
        {
          id: 'mark_verified',
          label: 'Tandai data sudah sesuai kondisi lapangan',
          description:
            'Menandai catatan ini sudah dikonfirmasi pemilik agar tidak lagi muncul sebagai antrean.',
          buttonLabel: 'Konfirmasi data sudah sesuai',
          tone: 'sky',
        },
      ];

  return {
    headline,
    categoryLabel: agentCall || 'Proyek',
    projectName: matchedProj.name,
    projectId: matchedProj.id,
    subjectLabel: isBonOrFinance ? 'Pengajuan' : 'Catatan',
    subjectValue: subject,
    amountRp,
    amountText,
    riskLabel,
    isSafeRisk,
    openSourceLabel,
    openSourceKind,
    purposeSummary,
    reasonText,
    impactText,
    actionOptions,
  };
}
