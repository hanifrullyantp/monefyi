import { findMatchingProjectWithMeta, stripHonorific } from '@agent-core/realization';
import type { Project } from '../../store/appStore';
import type { PageContextDescriptor } from './pageContextRegistry';

export interface AppControlEstimationRef {
  id: string;
  code?: string | null;
  title?: string | null;
  customer_name?: string | null;
  project_id?: string | null;
  converted_project_id?: string | null;
  status?: string | null;
}

export interface TryResolveAppControlOptions {
  estimations?: readonly AppControlEstimationRef[];
  activeContext?: PageContextDescriptor | null;
  recentProjectId?: string | null;
  recentEstimationId?: string | null;
}

export interface LiveAppScreenSnapshot {
  pathname: string;
  search: string;
  fullUrl: string;
  pageHeading: string | null;
  activeProjectName: string | null;
  visibleActionLabels: string[];
}

export interface AppControlAction {
  kind: 'navigate' | 'open_project' | 'trigger_scan' | 'open_quick_input';
  route?: string;
  projectId?: string;
  projectName?: string;
  projectOwner?: string | null;
  targetLabel: string;
  summary: string;
}

interface AppRouteEntry {
  id: string;
  label: string;
  route: string;
  patterns: RegExp[];
}

export const APP_ROUTE_CATALOG: readonly AppRouteEntry[] = [
  {
    id: 'home',
    label: 'Dashboard Ringkasan',
    route: '/app?tab=home',
    patterns: [/\b(beranda|dashboard|ringkasan(\s+bisnis|\s+utama)?|halaman\s+utama|home)\b/i],
  },
  {
    id: 'projects',
    label: 'Daftar Proyek',
    route: '/app?tab=projects',
    patterns: [/\b(daftar\s+proyek|menu\s+proyek|halaman\s+proyek|semua\s+proyek|tab\s+proyek)\b/i],
  },
  {
    id: 'estimator_new',
    label: 'Form Estimasi Baru',
    route: '/app/estimator/new',
    patterns: [/\b(form\s+estimasi\s+baru|estimator\s+baru|buat\s+estimasi\s+di\s+layar)\b/i],
  },
  {
    id: 'estimator',
    label: 'Estimator & Penawaran RAB',
    route: '/app/estimator',
    patterns: [/\b(estimator|halaman\s+rab|menu\s+rab|penawaran(\s+harga)?|kalkulator\s+rab|sph)\b/i],
  },
  {
    id: 'studio_3d',
    label: 'Studio 3D & Denah Proyek',
    route: '/app/rab',
    patterns: [
      /\b(?:bangun|rumah|tampilkan|lihat|buka|masuk|ke)\s+(?:studio\s+)?3d\b/i,
      /\bstudio\s+3d\b/i,
      /\b(?:buka|lihat|tampilkan)\s+denah\b/i,
      /\bdenah\s*(?:2d|proyek|rumah)?\s*(?:nya)?\b.*\b(?:3d|rumah|studio)\b/i,
    ],
  },
  {
    id: 'rab_arena',
    label: 'Studio Hitung RAB',
    route: '/app/rab',
    patterns: [/\b(rab\s+arena|studio\s+rab|kalkulator\s+denah)\b/i],
  },
  {
    id: 'kantor_agen',
    label: 'Kantor Agen AI',
    route: '/app/kantor-agen',
    patterns: [/\b(kantor\s+agen|ruang\s+agen|office\s+ai)\b/i],
  },
  {
    id: 'finance_overview',
    label: 'Keuangan Bisnis',
    route: '/app/finance-v2',
    patterns: [/\b(keuangan(\s+bisnis)?|finance|arus\s+kas|buku\s+kas|dashboard\s+keuangan)\b/i],
  },
  {
    id: 'finance_transactions',
    label: 'Transaksi & Buku Besar',
    route: '/app/finance-v2/transactions',
    patterns: [/\b(daftar\s+transaksi|riwayat\s+transaksi|mutasi\s+kas|buku\s+besar|jurnal\s+keuangan)\b/i],
  },
  {
    id: 'finance_receivables',
    label: 'Piutang & Tagihan Klien',
    route: '/app/finance-v2/receivables',
    patterns: [/\b(halaman\s+piutang|menu\s+piutang|tagihan\s+klien|invoice\s+klien|daftar\s+piutang)\b/i],
  },
  {
    id: 'finance_payables',
    label: 'Hutang & Kewajiban Pihak',
    route: '/app/finance-v2/payables',
    patterns: [/\b(halaman\s+hutang|menu\s+hutang|daftar\s+hutang|utang\s+supplier|hutang\s+pihak)\b/i],
  },
  {
    id: 'finance_reports',
    label: 'Laporan Keuangan (Laba Rugi & Neraca)',
    route: '/app/finance-v2/reports',
    patterns: [/\b(laporan\s+keuangan|laba\s+rugi|neraca|tutup\s+bulan|balance\s+sheet)\b/i],
  },
  {
    id: 'finance_budget',
    label: 'Anggaran & Budgeting Bisnis',
    route: '/app/finance-v2/budgeting',
    patterns: [/\b(budgeting|anggaran\s+bisnis|anggaran\s+operasional|opex)\b/i],
  },
  {
    id: 'finance_tax',
    label: 'Pusat Pajak (Tax Center)',
    route: '/app/finance-v2/tax',
    patterns: [/\b(pusat\s+pajak|tax\s+center|halaman\s+pajak|menu\s+pajak|ppn|pph)\b/i],
  },
  {
    id: 'hr',
    label: 'SDM, Absensi & Karyawan',
    route: '/app?tab=hr',
    patterns: [/\b(menu\s+sdm|halaman\s+sdm|menu\s+hr|karyawan|daftar\s+tukang|halaman\s+absensi|menu\s+kasbon|payroll)\b/i],
  },
  {
    id: 'database',
    label: 'Database Barang, Material & Pihak',
    route: '/app/database',
    patterns: [/\b(database(\s+master|\s+barang|\s+material)?|master\s+data|daftar\s+harga|pricelist\s+material|kontak\s+supplier)\b/i],
  },
  {
    id: 'settings_org',
    label: 'Pengaturan Profil & Logo Usaha',
    route: '/app?tab=settings&st=organisasi',
    patterns: [/\b(pengaturan\s+organisasi|pengaturan\s+usaha|atur\s+logo|warna\s+brand|profil\s+perusahaan)\b/i],
  },
  {
    id: 'settings_ai',
    label: 'Pengaturan Model AI & Koordinasi',
    route: '/app?tab=settings&st=model_ai',
    patterns: [/\b(pengaturan\s+ai|pengaturan\s+model|kunci\s+openrouter|model\s+ai)\b/i],
  },
  {
    id: 'settings_telegram',
    label: 'Pengaturan Bot Telegram',
    route: '/app?tab=settings&st=koordinasi',
    patterns: [/\b(pengaturan\s+telegram|bot\s+telegram|koordinasi\s+tim)\b/i],
  },
  {
    id: 'settings_backup',
    label: 'Cadangan & Mesin Waktu',
    route: '/app?tab=settings&st=backup',
    patterns: [/\b(cadangan|backup(\s+data)?|mesin\s+waktu|riwayat\s+audit)\b/i],
  },
  {
    id: 'settings',
    label: 'Pengaturan Akun',
    route: '/app?tab=settings',
    patterns: [/\b(pengaturan|settings|akun\s+saya)\b/i],
  },
  {
    id: 'chat',
    label: 'Ruang Kerja Chat AI Penuh',
    route: '/app/chat',
    patterns: [/\b(chat\s+penuh|layar\s+penuh\s+chat|halaman\s+chat)\b/i],
  },
];

const NAV_VERB_RE =
  /^(?:tolong\s+|coba\s+|bantu\s+|mohon\s+|ayo\s+|yuk\s+)?(?:buka(?:kan|in)?|masuk\b(?:\s+ke)?|pindah(?:\s+ke)?|arahkan(?:\s+saya)?(?:\s+ke)?|bawa(?:\s+ke)?|pergi\s+ke|ke\s+(?=menu|halaman|proyek|estimator|keuangan|piutang|hutang|sdm|hr|database|pengaturan|rab)|tampil(?:kan|in)\s+halaman|lihat(?:kan)?\s+halaman|navigasi\s+ke|menuju(?:\s+ke)?)\s*(.+)$/i;

export function captureLiveAppSnapshot(selectedProjectName?: string | null): LiveAppScreenSnapshot {
  if (typeof window === 'undefined') {
    return {
      pathname: '/app',
      search: '',
      fullUrl: '/app',
      pageHeading: null,
      activeProjectName: selectedProjectName ?? null,
      visibleActionLabels: [],
    };
  }

  const pathname = window.location?.pathname || '/app';
  const search = window.location?.search || '';
  let pageHeading: string | null = null;
  const visibleActionLabels: string[] = [];

  if (typeof document !== 'undefined') {
    const h1 = document.querySelector('main h1, main h2, [data-page-title]');
    if (h1?.textContent) {
      pageHeading = h1.textContent.replace(/\s+/g, ' ').trim().slice(0, 80);
    }
    const buttons = Array.from(document.querySelectorAll('main button, header button')).slice(0, 18);
    for (const btn of buttons) {
      const txt = (btn.textContent || btn.getAttribute('aria-label') || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (txt.length >= 3 && txt.length <= 36 && !visibleActionLabels.includes(txt)) {
        visibleActionLabels.push(txt);
      }
      if (visibleActionLabels.length >= 8) break;
    }
  }

  return {
    pathname,
    search,
    fullUrl: `${pathname}${search}`,
    pageHeading,
    activeProjectName: selectedProjectName ?? null,
    visibleActionLabels,
  };
}

/**
 * Memecah perintah multi-langkah fleksibel yang menggabungkan aksi data & kontrol navigasi aplikasi,
 * tanpa merusak daftar bulk WhatsApp multi-baris.
 */
export function splitFlexibleMultiStepPrompt(raw: string): string[] {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || trimmed.includes('\n')) return [trimmed];

  // Jangan memecah daftar item RAP/Estimator yang memiliki titik dua diikuti daftar berharga
  if (/\b(?:rap|estimator|estimasi|penawaran)\b/i.test(trimmed) && /:/.test(trimmed)) {
    return [trimmed];
  }

  // 1. Pemisah langkah eksplisit ("lalu", "kemudian", "habis itu", "setelah itu")
  if (/\b(?:lalu|kemudian|habis\s+itu|setelah\s+itu)\b/i.test(trimmed)) {
    const parts = trimmed
      .split(/\s*(?:,?\s*\b(?:lalu|kemudian|habis\s+itu|setelah\s+itu)\b\s*)\s*/i)
      .map((p) => p.trim())
      .filter((p) => p.length >= 3);
    if (parts.length >= 2) return parts.slice(0, 4);
  }

  // 1b. Kata hubung percakapan "sm|sama|sekalian|terus|trus" bila klausa kedua memuat kata benda domain yang jelas
  const DOMAIN_CLAUSE_RE =
    /\b(?:harga\b[\s\S]{0,40}\bpricelist\b|\bdaftar\s+(?:tugas|todo)\b|\bstok(?:nya)?\b|\bpersediaan\b|\bhutang\b|\bpiutang\b|\bprogres\b|\brab\b)/i;
  if (/\s+(?:sm|sama|sekalian|terus|trus)\s+/i.test(trimmed)) {
    const parts = trimmed
      .split(/\s+(?:sm|sama|sekalian|terus|trus)\s+/i)
      .map((p) => p.trim())
      .filter((p) => p.length >= 4);
    if (parts.length >= 2 && DOMAIN_CLAUSE_RE.test(parts[parts.length - 1])) {
      return parts.slice(0, 4);
    }
  }

  // 2. Kalimat majemuk dengan ";", ", dan ", " dan ", " serta ", " plus " — hanya pecah bila SETIAP klausa membawa kata kerja aksi/tanya terpisah
  const COMPOUND_VERB_RE =
    /\b(?:cek|lihat|tampilkan|berapa|brp|hitung|analisa|analisis|daftar|cari|buka|buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?|catat(?:kan)?|input|masukkan|bayar(?:kan)?|terima|scan|periksa|ubah|ganti|update|hapus|ingatkan)\b/i;
  if (/;|\s+(?:dan|serta|plus)\s+|,\s+/i.test(trimmed)) {
    const parts = trimmed
      .split(/\s*(?:;\s*|\s+(?:serta|plus)\s+|,?\s+\bdan\b\s+|,\s+(?=(?:cek|lihat|tampilkan|berapa|brp|hitung|analisa|buka|buat|bikin|tambah|catat|input|bayar|terima|scan|periksa|ubah|ganti|update|hapus|ingatkan)\b))/i)
      .map((p) => p.trim())
      .filter((p) => p.length >= 4);
    if (parts.length >= 2 && parts.every((p) => COMPOUND_VERB_RE.test(p))) {
      return parts.slice(0, 4);
    }
  }

  return [trimmed];
}

/**
 * Mendeteksi maksud kontrol langsung atas aplikasi (navigasi menu, buka detail proyek berdasar nama/owner/lokasi,
 * jalankan pemindaian kesehatan, atau buka input cepat) dengan bahasa sehari-hari yang fleksibel.
 */
export function tryResolveAppControlIntent(
  rawText: string,
  projects: readonly Project[],
  options?: TryResolveAppControlOptions,
): AppControlAction | null {
  const clean = String(rawText ?? '').trim();
  if (!clean || clean.includes('\n')) return null;

  // Jangan intersep pertanyaan cara pakai ("bagaimana cara buka...", "di mana menu...")
  if (/\b(bagaimana|gimana|cara|langkah|apa\s+itu|kenapa|mengapa)\b/i.test(clean)) {
    return null;
  }

  // Jangan intersep perintah transaksi/pencatatan bernominal ("Masukin data pemasukan DP ... 7,5jt")
  if (/(?:rp\.?\s*\d|\b\d+(?:[.,]\d+)?\s*(?:jt|juta|rb|ribu|k)\b|\b(?:ratus|ribu|juta)\s+rupiah\b|\bnominal\b|\b(?:masukin|masukkan|input|catat|terima)\b[\s\S]*\b(?:dp|uang\s+muka|termin|pelunasan|pemasukan|pengeluaran|realisasi|ongkos|upah|biaya|hutang|piutang)\b)/i.test(clean)) {
    return null;
  }

  if (/^(?:tolong\s+|coba\s+)?(?:scan\s+kesehatan(?:\s+bisnis)?|scan\s+&\s*perbaiki|mulai\s+scan\s+bisnis|periksa\s+kesehatan\s+bisnis)(?:\s+sekarang)?$/i.test(clean)) {
    return {
      kind: 'trigger_scan',
      targetLabel: 'Scan Kesehatan Bisnis',
      summary: 'Menjalankan pemindaian kesehatan bisnis langsung untuk organisasi Anda.',
    };
  }

  if (/^(?:tolong\s+|coba\s+)?(?:buka\s+form\s+input\s+cepat|buka\s+input\s+cepat)$/i.test(clean)) {
    return {
      kind: 'open_quick_input',
      targetLabel: 'Formulir Input Cepat',
      summary: 'Membuka formulir Input Cepat.',
    };
  }

  const navMatch = clean.match(NAV_VERB_RE);
  if (!navMatch) return null;

  const rawAfterVerb = navMatch[1].replace(/[.!?]+$/, '').trim();
  const targetPhrase = rawAfterVerb
    .replace(/^(?:halaman|menu|tab)\s+/i, '')
    .trim();
  if (!targetPhrase) return null;

  const projectRefs = projects.map((p) => ({
    id: p.id,
    name: p.name,
    client_name: p.client_name ?? null,
    location: p.location ?? null,
    status: p.status ?? null,
  }));
  const estimations = options?.estimations ?? [];

  // 0. Deteksi navigasi ke detail Estimator spesifik ("buka estimator verita", "buka estimatornya", "buka penawaran kc karet")
  const explicitEstimatorQuery = targetPhrase.match(
    /^(?:detail\s+|daftar\s+)?(?:estimator|estimasi|penawaran|rab|sph|quotation)(?:\s+(?:proyek|project|owner|klien))?(?:\s+(.+)|nya)$/i,
  );
  if (explicitEstimatorQuery && estimations.length > 0) {
    const rawEstHint = (explicitEstimatorQuery[1] || '')
      .replace(/\b(sekarang|dong|ya|deh|itu|ini)\b/gi, '')
      .trim();

    if (!rawEstHint && (options?.activeContext?.entityType === 'estimasi' || options?.recentEstimationId)) {
      const targetId = options?.activeContext?.entityType === 'estimasi'
        ? options.activeContext.entityId
        : options?.recentEstimationId;
      const found = estimations.find((e) => e.id === targetId);
      if (found) {
        return {
          kind: 'navigate',
          route: `/app/estimator/${found.id}`,
          targetLabel: `Estimator ${found.title || found.code || ''}`.trim(),
          summary: `Membuka halaman Estimator **${found.title || found.code}**${found.customer_name ? ` (Owner: ${found.customer_name})` : ''}.`,
        };
      }
    }

    if (rawEstHint && !/^(baru|semua|daftar|kosong)$/i.test(rawEstHint)) {
      const hintCore = stripHonorific(rawEstHint).toLowerCase();
      const projHit = findMatchingProjectWithMeta(rawEstHint, projectRefs).project;
      const nonRejected = estimations.filter((e) => e.status !== 'rejected');
      const estPool = nonRejected.length > 0 ? nonRejected : estimations;

      const scoreCandidate = (e: AppControlEstimationRef): number => {
        let s = 0;
        const titleL = String(e.title ?? '').toLowerCase();
        const custL = stripHonorific(String(e.customer_name ?? '')).toLowerCase();
        const codeL = String(e.code ?? '').toLowerCase();
        if (codeL && codeL === rawEstHint.toLowerCase()) s += 120;
        if (titleL === rawEstHint.toLowerCase()) s += 100;
        if (hintCore.length >= 3 && titleL.includes(hintCore)) s += 70;
        if (hintCore.length >= 3 && (custL === hintCore || custL.split(/\s+/).includes(hintCore))) s += 75;
        if (projHit && (e.converted_project_id === projHit.id || e.project_id === projHit.id)) s += 90;
        if (!/pekerjaan\s+tambahan/i.test(titleL)) s += 20;
        return s;
      };

      const best = [...estPool]
        .map((e) => ({ e, s: scoreCandidate(e) }))
        .filter((x) => x.s > 25)
        .sort((a, b) => b.s - a.s)[0];

      if (best) {
        const ownerSuffix = best.e.customer_name ? ` (Owner: ${best.e.customer_name})` : '';
        return {
          kind: 'navigate',
          route: `/app/estimator/${best.e.id}`,
          targetLabel: `Estimator ${best.e.title || best.e.code || ''}`.trim(),
          summary: `Membuka halaman Estimator **${best.e.title || best.e.code}**${ownerSuffix}.`,
        };
      }
    }
  }

  // 0b. Konteks kata ganti: "buka proyeknya" saat membuka Estimator terhubung atau setelah membahas proyek
  if (/^(?:proyek|project)nya$/i.test(targetPhrase)) {
    const pid = options?.activeContext?.linkedProjectId || options?.recentProjectId;
    const p = pid ? projects.find((x) => x.id === pid) : null;
    if (p) {
      return {
        kind: 'open_project',
        route: `/app/projects/${p.id}`,
        projectId: p.id,
        projectName: p.name,
        projectOwner: p.client_name ?? null,
        targetLabel: `Proyek ${p.name}`,
        summary: `Membuka halaman proyek **${p.name}**${p.client_name ? ` (Owner: ${p.client_name})` : ''}.`,
      };
    }
  }

  // 1. Cek apakah pengguna meminta membuka proyek tertentu (berdasarkan nama proyek, nama owner/client_name, atau lokasi)
  const explicitProjectQuery = targetPhrase.match(
    /^(?:detail\s+)?(?:proyek|project|pekerjaan|rumah|tempat|owner|klien)\s+(.+)$/i,
  );

  if (explicitProjectQuery) {
    const queryName = explicitProjectQuery[1]
      .replace(/\b(sekarang|dong|ya|deh)\b/gi, '')
      .trim();
    if (queryName && !/^(baru|saya|aktif|semua)$/i.test(queryName)) {
      const hit = findMatchingProjectWithMeta(queryName, projectRefs);
      if (hit.project) {
        const ownerNote =
          hit.project.client_name &&
          !hit.project.name.toLowerCase().includes(stripHonorific(hit.project.client_name).toLowerCase())
            ? ` (Owner: ${hit.project.client_name})`
            : '';
        return {
          kind: 'open_project',
          route: `/app/projects/${hit.project.id}`,
          projectId: hit.project.id,
          projectName: hit.project.name,
          projectOwner: hit.project.client_name ?? null,
          targetLabel: `Proyek ${hit.project.name}${ownerNote}`,
          summary: `Membuka halaman proyek **${hit.project.name}**${ownerNote}.`,
        };
      }
    }
  }

  // 2. Cek katalog rute halaman aplikasi (jangan bajak pertanyaan status/biaya proyek tertentu)
  const cleanForProjMatch = targetPhrase.replace(/\b(ringkasan|biaya|status|pengerjaan|progres|anggaran|detail|data|laporan|dan)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const mentionsSpecificProject =
    cleanForProjMatch.length >= 3 &&
    Boolean(findMatchingProjectWithMeta(cleanForProjMatch, projectRefs).project);
  if (!mentionsSpecificProject) {
    for (const entry of APP_ROUTE_CATALOG) {
      if (entry.patterns.some((re) => re.test(targetPhrase) || re.test(rawAfterVerb))) {
        return {
          kind: 'navigate',
          route: entry.route,
          targetLabel: entry.label,
          summary: `Mengarahkan layar aplikasi langsung ke **${entry.label}**.`,
        };
      }
    }
  }

  // 3. Fallback: bila pengguna langsung menyebut nama proyek atau nama owner ("buka Verita", "masuk ke kanopi aloevera")
  const cleanDirectHint = targetPhrase.replace(/\b(sekarang|dong|ya|deh)\b/gi, '').trim();
  if (cleanDirectHint.length >= 3) {
    const directHit = findMatchingProjectWithMeta(cleanDirectHint, projectRefs);
    if (directHit.project) {
      const ownerNote =
        directHit.project.client_name &&
        !directHit.project.name.toLowerCase().includes(stripHonorific(directHit.project.client_name).toLowerCase())
          ? ` (Owner: ${directHit.project.client_name})`
          : '';
      return {
        kind: 'open_project',
        route: `/app/projects/${directHit.project.id}`,
        projectId: directHit.project.id,
        projectName: directHit.project.name,
        projectOwner: directHit.project.client_name ?? null,
        targetLabel: `Proyek ${directHit.project.name}${ownerNote}`,
        summary: `Membuka halaman proyek **${directHit.project.name}**${ownerNote}.`,
      };
    }
  }

  return null;
}
