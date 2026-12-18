import type { ChatEntityRef, ChatEntityRefType } from './chatBlocks';
import type { ActiveEstimationShellMeta } from '../../store/shellStore';

export type PageDomainKey =
  | 'umum'
  | 'proyek'
  | 'proyek_detail'
  | 'estimator'
  | 'keuangan'
  | 'sdm'
  | 'master'
  | 'pengaturan'
  | 'chat';

export interface PageContextDescriptor {
  routeKey: string;
  label: string;
  domain: PageDomainKey;
  entityType?: ChatEntityRefType;
  entityId?: string;
  entityName?: string;
  customerName?: string | null;
  linkedProjectId?: string | null;
  shortBadgeLabel?: string;
  relevantTools: string[];
  defaultChipLabel: string | null;
}

export interface ProjectSummaryForContext {
  id: string;
  name: string;
  client_name?: string | null;
  status?: string;
}

export interface EstimationSummaryForContext {
  id: string;
  code?: string | null;
  title?: string | null;
  customer_name?: string | null;
  client_name?: string | null;
  project_id?: string | null;
  converted_project_id?: string | null;
}

export function resolvePageContext(params: {
  pathname: string;
  search?: string;
  projects?: readonly ProjectSummaryForContext[];
  estimations?: readonly EstimationSummaryForContext[];
  activeEstimation?: ActiveEstimationShellMeta | null;
  selectedProjectId?: string | null;
}): PageContextDescriptor {
  const {
    pathname,
    search = '',
    projects = [],
    estimations = [],
    activeEstimation = null,
    selectedProjectId,
  } = params;
  const query = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const tab = query.get('tab') || '';

  const projectMatch = pathname.match(/^\/app\/projects\/([^/?#]+)/);
  if (projectMatch || (tab === 'projects' && selectedProjectId)) {
    const targetId = projectMatch ? projectMatch[1] : selectedProjectId || '';
    const matchedProj = projects.find((p) => p.id === targetId);
    const projName = matchedProj?.name || 'Proyek Aktif';
    return {
      routeKey: 'proyek_detail',
      label: projName,
      domain: 'proyek_detail',
      entityType: 'proyek',
      entityId: targetId,
      entityName: projName,
      customerName: matchedProj?.client_name ?? null,
      linkedProjectId: targetId || null,
      shortBadgeLabel: `Proyek @${projName}`,
      relevantTools: ['get_project_cash', 'get_finance_snapshot', 'prepare_record_cost', 'prepare_progress_update'],
      defaultChipLabel: `Sedang membahas: ${projName}`,
    };
  }

  const estimatorDetailMatch = pathname.match(/^\/app\/estimator\/([^/?#]+)/);
  if (estimatorDetailMatch) {
    const seg = estimatorDetailMatch[1];
    if (seg === 'pricelist') {
      return {
        routeKey: 'estimator_pricelist',
        label: 'Pricelist Estimator',
        domain: 'estimator',
        shortBadgeLabel: 'Pricelist Estimator',
        relevantTools: ['find_project', 'cari_pengetahuan_aplikasi', 'buat_estimasi_draf'],
        defaultChipLabel: 'Konteks halaman: Pricelist Estimator',
      };
    }
    if (seg !== 'settings' && seg !== 'guide' && seg !== 'panduan') {
      if (seg === 'new') {
        const draftTitle = (activeEstimation?.title || '').trim();
        const badge = draftTitle ? `Estimator @${draftTitle}` : 'Estimator · Baru';
        return {
          routeKey: 'estimator_detail',
          label: badge,
          domain: 'estimator',
          entityType: draftTitle ? 'estimasi' : undefined,
          entityName: draftTitle || undefined,
          customerName: activeEstimation?.customerName ?? null,
          linkedProjectId: activeEstimation?.projectId ?? null,
          shortBadgeLabel: badge,
          relevantTools: ['find_project', 'cari_pengetahuan_aplikasi', 'buat_estimasi_draf'],
          defaultChipLabel: badge,
        };
      }

      const activeHit = activeEstimation && activeEstimation.id === seg ? activeEstimation : null;
      const listHit = estimations.find((e) => e.id === seg) ?? null;
      const estTitle = (activeHit?.title || listHit?.title || activeHit?.code || listHit?.code || '').trim();
      const customerName = (activeHit?.customerName ?? listHit?.customer_name ?? listHit?.client_name ?? null) || null;
      const linkedProjectId = (activeHit?.projectId ?? listHit?.converted_project_id ?? listHit?.project_id ?? null) || null;

      if (estTitle) {
        const shortLabel = `Estimator @${estTitle}`;
        return {
          routeKey: 'estimator_detail',
          label: shortLabel,
          domain: 'estimator',
          entityType: 'estimasi',
          entityId: seg,
          entityName: estTitle,
          customerName,
          linkedProjectId,
          shortBadgeLabel: shortLabel,
          relevantTools: ['find_project', 'cari_pengetahuan_aplikasi', 'buat_estimasi_draf'],
          defaultChipLabel: shortLabel,
        };
      }
    }
  }

  if (pathname.startsWith('/app/estimator')) {
    return {
      routeKey: 'estimator',
      label: 'Estimator & Penawaran',
      domain: 'estimator',
      shortBadgeLabel: 'Estimator',
      relevantTools: ['find_project', 'cari_pengetahuan_aplikasi', 'buat_estimasi_draf'],
      defaultChipLabel: 'Konteks halaman: Estimator & Penawaran',
    };
  }

  if (pathname.startsWith('/app/finance-v2') || tab === 'finance') {
    const subMatch = pathname.match(/^\/app\/finance-v2\/bisnis\/([^/?#]+)/);
    const sub = subMatch ? subMatch[1] : '';
    const SUB_LABELS: Record<string, string> = {
      transaksi: 'Keuangan Bisnis · Transaksi',
      kas: 'Keuangan Bisnis · Kas & Akun',
      aset: 'Keuangan Bisnis · Aset & Stok',
      'piutang-hutang': 'Keuangan Bisnis · Piutang & Hutang',
      operasional: 'Keuangan Bisnis · Budgeting',
      'tax-center': 'Keuangan Bisnis · Tax Center',
      investor: 'Keuangan Bisnis · Investor',
      laporan: 'Keuangan Bisnis · Laporan',
      analisa: 'Keuangan Bisnis · Analisa Usaha',
      lanjutan: 'Keuangan Bisnis · Fitur Lanjutan',
    };
    const label = (sub && SUB_LABELS[sub]) || 'Keuangan Bisnis';
    return {
      routeKey: sub ? `keuangan_${sub}` : 'keuangan',
      label,
      domain: 'keuangan',
      shortBadgeLabel: label,
      relevantTools: ['get_finance_snapshot', 'get_party_debt', 'prepare_entry', 'get_advisor_brief', 'cari_pengetahuan_aplikasi'],
      defaultChipLabel: `Konteks halaman: ${label}`,
    };
  }

  if (tab === 'projects' || pathname.startsWith('/app/projects')) {
    return {
      routeKey: 'proyek',
      label: 'Daftar Proyek',
      domain: 'proyek',
      shortBadgeLabel: 'Daftar Proyek',
      relevantTools: ['find_project', 'get_project_cash', 'buat_proyek_draf', 'prepare_progress_update'],
      defaultChipLabel: 'Konteks halaman: Daftar Proyek',
    };
  }

  if (tab === 'hr' || tab === 'team') {
    return {
      routeKey: 'sdm',
      label: 'HR & Karyawan',
      domain: 'sdm',
      shortBadgeLabel: 'HR & Karyawan',
      relevantTools: ['cek_absensi_sdm', 'cek_kasbon_menunggu', 'cari_pengetahuan_aplikasi'],
      defaultChipLabel: 'Konteks halaman: HR & Karyawan',
    };
  }

  if (pathname.startsWith('/app/database')) {
    return {
      routeKey: 'master',
      label: 'Database Material & Pihak',
      domain: 'master',
      shortBadgeLabel: 'Database Master',
      relevantTools: ['find_party', 'cari_barang_material'],
      defaultChipLabel: 'Konteks halaman: Database Material & Pihak',
    };
  }

  if (tab === 'settings') {
    return {
      routeKey: 'pengaturan',
      label: 'Pengaturan',
      domain: 'pengaturan',
      shortBadgeLabel: 'Pengaturan',
      relevantTools: ['cari_pengetahuan_aplikasi'],
      defaultChipLabel: null,
    };
  }

  if (pathname.startsWith('/app/chat')) {
    return {
      routeKey: 'chat',
      label: 'Pusat Chat AI',
      domain: 'chat',
      shortBadgeLabel: 'Pusat Chat AI',
      relevantTools: ['scan_kesehatan', 'get_finance_snapshot', 'find_project', 'cari_pengetahuan_aplikasi'],
      defaultChipLabel: null,
    };
  }

  return {
    routeKey: 'home',
    label: 'Beranda Utama',
    domain: 'umum',
    shortBadgeLabel: 'Beranda Utama',
    relevantTools: ['scan_kesehatan', 'get_finance_snapshot', 'find_project', 'cari_pengetahuan_aplikasi'],
    defaultChipLabel: null,
  };
}

export type ContextualCommandInterpretation =
  | {
      kind: 'bound_command';
      intent:
        | 'create_estimation_draft'
        | 'create_project_draft'
        | 'project_budget_query'
        | 'record_project_expense_draft'
        | 'finance_transaction_or_query'
        | 'hr_query_or_draft'
        | 'general';
      targetEntityId?: string;
      targetEntityName?: string;
      subjectText: string;
    }
  | {
      kind: 'disambiguate';
      question: string;
      helperText: string;
      options: Array<{ id: string; label: string; prompt: string }>;
    };

/**
 * Menafsirkan maksud perintah pemilik sesuai konteks halaman yang sedang dibuka
 * atau entity `@mention` yang dipilih.
 */
export function interpretCommandWithContext(
  rawText: string,
  context: PageContextDescriptor,
  refs: readonly ChatEntityRef[] = [],
): ContextualCommandInterpretation {
  const clean = String(rawText ?? '').trim();
  const lower = clean.toLowerCase();
  const projectRef = refs.find((r) => r.tipe === 'proyek');

  const boundProjectId =
    projectRef?.id || (context.entityType === 'proyek' ? context.entityId : undefined);
  const boundProjectName =
    projectRef?.nama || (context.entityType === 'proyek' ? context.entityName : undefined);

  // Perintah ambigu "buat ..." / "bikin ..." tanpa menyebut "estimasi" atau "proyek" secara eksplisit
  const isBuildThing = /\b(buat|bikin|buatkan|bikinkan|siapkan|masukkan|masukin|input|tambah|tambahkan|tambahin|isi|isikan)\b/i.test(lower);
  const isInspectOrEditOrFollowUp =
    /\b(apa\s+saja|apa\s+isi|isinya|isi\s+estimator|isi\s+estimasi|rincian|detail|daftar|semua|list|cek|lihat|tampilkan|hapus|buang|keluarkan|kurangi|ubah\s+harga|ganti\s+harga|revisi|whatsapp|pesan\s+wa|chat\s+wa|progres|progress|tugas|todo|task|buka)\b/i.test(lower) ||
    (/\?\s*$/.test(clean) && !/\d/.test(clean));
  const explicitlyEstimation = /\b(estimator|estimasi|penawaran|rab|sph|quotation)\b/i.test(lower);
  const explicitlyProject = /\b(proyek|project|kerjaan baru)\b/i.test(lower);
  const isFinancialOrChart =
    /\b(tabel|grafik|chart|kas|piutang|hutang|transaksi|pengeluaran|pemasukan|draf)\b/i.test(lower);

  if (isBuildThing && !isInspectOrEditOrFollowUp && !isFinancialOrChart && !explicitlyEstimation && !explicitlyProject) {
    if (context.domain === 'estimator') {
      return {
        kind: 'bound_command',
        intent: 'create_estimation_draft',
        targetEntityId: boundProjectId,
        targetEntityName: boundProjectName,
        subjectText: clean,
      };
    }
    if (context.domain === 'proyek') {
      return {
        kind: 'bound_command',
        intent: 'create_project_draft',
        subjectText: clean,
      };
    }
    // Tanpa konteks estimator/daftar proyek -> tanyakan sekali dengan 2 tombol jelas
    return {
      kind: 'disambiguate',
      question: `Anda ingin "${clean.slice(0, 64)}" dibuat sebagai estimasi penawaran atau proyek baru?`,
      helperText: 'Pilih satu tujuan agar AI menyiapkan draf di menu yang tepat.',
      options: [
        {
          id: 'as_estimation',
          label: 'Buat sebagai Estimasi / RAB',
          prompt: `Buat estimasi penawaran: ${clean}`,
        },
        {
          id: 'as_project',
          label: 'Buat sebagai Proyek Baru',
          prompt: `Buat proyek baru: ${clean}`,
        },
      ],
    };
  }

  // Perintah Estimator didahulukan dari kata "project" agar "masukkan di estimator project verita" selalu ke Estimator
  if (!isInspectOrEditOrFollowUp && ((explicitlyEstimation && (isBuildThing || /:\s*rp|\d\s*(?:rb|ribu|jt|juta)|\n/i.test(lower))) || (isBuildThing && context.domain === 'estimator'))) {
    return {
      kind: 'bound_command',
      intent: 'create_estimation_draft',
      targetEntityId: boundProjectId,
      targetEntityName: boundProjectName,
      subjectText: clean,
    };
  }

  if (
    explicitlyProject &&
    isBuildThing &&
    !isInspectOrEditOrFollowUp &&
    !/\b(proyek yang|daftar proyek|proyek mana|pengeluaran|biaya|pemasukan|hutang|piutang)\b/i.test(lower)
  ) {
    return {
      kind: 'bound_command',
      intent: 'create_project_draft',
      subjectText: clean,
    };
  }

  if (boundProjectId) {
    if (/\b(tambah pengeluaran|catat biaya|beli |bayar |pengeluaran)\b/i.test(lower)) {
      return {
        kind: 'bound_command',
        intent: 'record_project_expense_draft',
        targetEntityId: boundProjectId,
        targetEntityName: boundProjectName,
        subjectText: clean,
      };
    }
    if (/\b(sisa anggaran|budget|rap|progres|biaya|realisasi|absensi|tagihan)\b/i.test(lower)) {
      return {
        kind: 'bound_command',
        intent: 'project_budget_query',
        targetEntityId: boundProjectId,
        targetEntityName: boundProjectName,
        subjectText: clean,
      };
    }
  }

  if (context.domain === 'keuangan') {
    return {
      kind: 'bound_command',
      intent: 'finance_transaction_or_query',
      subjectText: clean,
    };
  }

  if (context.domain === 'sdm') {
    return {
      kind: 'bound_command',
      intent: 'hr_query_or_draft',
      subjectText: clean,
    };
  }

  return {
    kind: 'bound_command',
    intent: 'general',
    targetEntityId: boundProjectId,
    targetEntityName: boundProjectName,
    subjectText: clean,
  };
}
