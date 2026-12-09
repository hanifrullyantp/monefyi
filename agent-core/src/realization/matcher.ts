/**
 * Fase J2 & J3 — Pencocok RAP, duplikasi realisasi, sumber dana hutang pihak,
 * hak akses SDM gaji, dan penyusun pertanyaan klarifikasi ber-tombol (maks 3/giliran).
 */
import { CATEGORY_LABELS, normalizeLocalText } from './dictionary.ts';
import { parseRealizationText, stableTextHash } from './parser.ts';
import type {
  ClarificationQuestion,
  ExistingRealizationRef,
  MatchedRealizationPreviewRow,
  ParsedRealizationRow,
  PartyDebtRef,
  ProjectRefItem,
  RapRefItem,
  RealizationBatchPreview,
  RealizationMatchStatus,
  RealizationRule,
  RuleSuggestion,
} from './types.ts';

export type ViewerRole = 'owner' | 'admin' | 'manager' | 'worker' | 'anon' | 'super_admin';

export function canViewSalaryRealization(role: ViewerRole): boolean {
  return role === 'owner' || role === 'admin' || role === 'manager' || role === 'super_admin';
}

function tokenize(text: string): string[] {
  return normalizeLocalText(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function tokenSimilarity(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const w of ta) {
    if (tb.has(w)) inter += 1;
  }
  const union = new Set([...ta, ...tb]).size;
  const jaccard = union > 0 ? inter / union : 0;
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  const substrBonus = al.includes(bl) || bl.includes(al) ? 0.25 : 0;
  return Math.min(1, jaccard + substrBonus);
}

function findMatchingProject(
  hint: string | null,
  projects: ProjectRefItem[],
  rules: RealizationRule[],
): ProjectRefItem | null {
  if (!hint) return null;
  const lower = hint.trim().toLowerCase();
  for (const p of projects) {
    if (p.name.trim().toLowerCase() === lower) return p;
  }
  for (const r of rules) {
    if (r.isActive !== false && r.ruleType === 'project_alias' && r.pattern.trim().toLowerCase() === lower) {
      const target = projects.find((p) => p.name.trim().toLowerCase() === r.targetValue.trim().toLowerCase());
      if (target) return target;
    }
  }
  for (const p of projects) {
    if (p.name.toLowerCase().includes(lower) || lower.includes(p.name.toLowerCase())) return p;
  }
  return null;
}

function findMatchingParty(
  hint: string | null,
  parties: PartyDebtRef[],
  rules: RealizationRule[],
): PartyDebtRef | null {
  if (!hint) return null;
  const lower = hint.trim().toLowerCase();
  let resolvedHint = lower;
  for (const r of rules) {
    if (r.isActive !== false && r.ruleType === 'party_alias' && r.pattern.trim().toLowerCase() === lower) {
      resolvedHint = r.targetValue.trim().toLowerCase();
      break;
    }
  }
  return (
    parties.find(
      (p) =>
        p.display_name.trim().toLowerCase() === resolvedHint ||
        (p.normalized_name ?? '').trim().toLowerCase() === resolvedHint,
    ) ?? null
  );
}

function matchBestRapItem(
  row: ParsedRealizationRow,
  projectId: string | null,
  rapItems: RapRefItem[],
): { item: RapRefItem; score: number } | null {
  if (!projectId) return null;
  const candidates = rapItems.filter((r) => r.project_id === projectId);
  if (!candidates.length) return null;

  const queryNames = [row.normalizedItem, ...row.subItems.map((s) => s.name)].filter(Boolean);
  let best: { item: RapRefItem; score: number } | null = null;

  for (const rap of candidates) {
    let score = 0;
    for (const qn of queryNames) {
      score = Math.max(score, tokenSimilarity(qn, rap.name));
    }
    if (row.unit && rap.unit && row.unit.toLowerCase() === rap.unit.toLowerCase()) {
      score = Math.min(1, score + 0.1);
    }
    // Bonus kategori konsisten
    if (
      (row.category === 'upah' && rap.type === 'labor') ||
      (row.category === 'bahan' && rap.type === 'material') ||
      (row.category === 'alat' && rap.type === 'equipment')
    ) {
      score = Math.min(1, score + 0.08);
    }
    if (score >= 0.48 && (!best || score > best.score)) {
      best = { item: rap, score };
    }
  }
  return best;
}

function formatIndoDateShort(iso: string): string {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function parseAndMatchRealizationInput(input: {
  rawText: string;
  projects: ProjectRefItem[];
  rapItems: RapRefItem[];
  existingRealizations: ExistingRealizationRef[];
  parties: PartyDebtRef[];
  rules?: RealizationRule[];
  viewerRole: ViewerRole;
  pageProjectId?: string | null;
  pageProjectName?: string | null;
  fallbackDate?: string | null;
  todayIso: string;
  isVoiceTranscript?: boolean;
}): RealizationBatchPreview {
  const rules = input.rules ?? [];
  const salaryAllowed = canViewSalaryRealization(input.viewerRole);

  // Gunakan defaultProject dari halaman aktif hanya bila single-entry / konteks cocok
  const parsed = parseRealizationText({
    rawText: input.rawText,
    projects: input.projects,
    parties: input.parties,
    rules,
    defaultDate: input.fallbackDate ?? null,
    defaultProjectName: input.pageProjectName ?? null,
    isVoiceTranscript: input.isVoiceTranscript,
  });

  const sourceTextHash = stableTextHash(normalizeLocalText(input.rawText).toLowerCase());
  const batchId = `batch-${sourceTextHash}`;

  if (parsed.blockedReason) {
    return {
      batchId,
      idempotencyHash: sourceTextHash,
      sourceTextHash,
      inheritedContextSummary: [],
      sourceLineCount: 0,
      rows: [],
      totalNominal: 0,
      readyCount: 0,
      readyTotalNominal: 0,
      needsCheckCount: 0,
      rapMatchedCount: 0,
      rapMatchRatePct: 0,
      questions: [],
      suppressedQuestionsCount: 0,
      summaryQuestionNote: null,
      suggestedRules: [],
      blockedReasons: [parsed.blockedReason],
    };
  }

  const rows: MatchedRealizationPreviewRow[] = [];
  const inheritedNotes = [...parsed.inheritedContextSummary];
  let pageContextConflictProject: { pageProject: string; textProjects: string[]; rowIds: string[] } | null = null;

  for (const src of parsed.rows) {
    const allocList =
      src.splits.length >= 2
        ? src.splits.map((sp, idx) => ({
            suffix: `p${idx + 1}`,
            projectHint: sp.projectHint,
            nominal: sp.nominal,
            quantity: sp.days,
            unit: 'hari',
            ratioLabel: `${sp.days} hari`,
          }))
        : [
            {
              suffix: 'p1',
              projectHint: src.projectHint,
              nominal: src.nominal ?? 0,
              quantity: src.quantity,
              unit: src.unit,
              ratioLabel: null as string | null,
            },
          ];

    for (const alloc of allocList) {
      const rowId = `${src.sourceRowId}-${alloc.suffix}`;
      const matchedProject = findMatchingProject(alloc.projectHint, input.projects, rules);
      const projectId = matchedProject?.id ?? null;
      const projectName = matchedProject?.name ?? (alloc.projectHint ? null : null);

      if (
        input.pageProjectId &&
        input.pageProjectName &&
        matchedProject &&
        matchedProject.id !== input.pageProjectId &&
        !src.projectFromContext &&
        src.splits.length === 0
      ) {
        if (!pageContextConflictProject) {
          pageContextConflictProject = {
            pageProject: input.pageProjectName,
            textProjects: [matchedProject.name],
            rowIds: [rowId],
          };
        } else {
          pageContextConflictProject.rowIds.push(rowId);
        }
      }

      const effectiveDate = src.date ?? input.todayIso;
      const dateMissing = !src.date;
      const partyMatch = findMatchingParty(src.fundingPartyHint, input.parties, rules);
      const hasPayable = partyMatch ? (partyMatch.payable_count ?? 0) > 0 || (partyMatch.outstanding_rupiah ?? 0) > 0 : false;
      const fundingType = src.fundingPartyHint ? 'hutang_pihak' : 'kas';
      const offerCreatePayable = Boolean(src.fundingPartyHint && !hasPayable);

      const rapHit = matchBestRapItem(src, projectId, input.rapItems);
      const rapPlannedTotal = rapHit
        ? Math.round((Number(rapHit.item.quantity) || 0) * (Number(rapHit.item.unit_price) || 0))
        : null;
      const rapDiff = rapPlannedTotal !== null ? alloc.nominal - rapPlannedTotal : null;

      let matchStatus: RealizationMatchStatus = 'tanpa_rap';
      if (src.category === 'gaji_sdm') {
        matchStatus = 'non_proyek_sdm';
      } else if (src.category === 'operasional' && !projectId) {
        matchStatus = 'non_proyek_bisnis';
      } else if (rapHit) {
        matchStatus = rapDiff === 0 ? 'cocok_pas' : 'cocok_selisih';
      }

      // Cek duplikasi eksisting
      const dupMatch = projectId
        ? input.existingRealizations.find(
            (ex) =>
              ex.project_id === projectId &&
              ex.date === effectiveDate &&
              Math.round(Number(ex.total_amount) || 0) === Math.round(alloc.nominal) &&
              (tokenSimilarity(ex.description, src.normalizedItem) >= 0.45 ||
                ex.description.toLowerCase().includes(src.normalizedItem.toLowerCase().slice(0, 12))),
          )
        : undefined;

      const salaryRestricted = src.isSalarySensitive && !salaryAllowed;
      const needsCheckReasons: string[] = [];
      if (salaryRestricted) {
        needsCheckReasons.push('Data gaji SDM hanya dapat dilihat & dicatat oleh Pemilik/Manajer SDM');
      } else {
        if (alloc.nominal <= 0) needsCheckReasons.push('Nominal kosong atau tidak valid');
        if (src.nominalAmbiguous) needsCheckReasons.push(`Angka singkat "${src.nominalRaw}" dikonversi jadi Rp ${alloc.nominal.toLocaleString('id-ID')}`);
        if (dateMissing) needsCheckReasons.push('Tanggal belum disebut');
        if (!projectId && matchStatus !== 'non_proyek_sdm' && matchStatus !== 'non_proyek_bisnis') {
          needsCheckReasons.push(alloc.projectHint ? `Proyek "${alloc.projectHint}" tidak ditemukan` : 'Proyek belum disebut');
        }
        if (src.ambiguousParenthetical) {
          needsCheckReasons.push(`Angka dalam kurung "${src.ambiguousParenthetical}" perlu dikonfirmasi`);
        }
        if (offerCreatePayable) {
          needsCheckReasons.push(`Hutang ke ${src.fundingPartyHint} belum ada`);
        }
        if (dupMatch) {
          needsCheckReasons.push('Mungkin sudah tercatat (nominal, tanggal, proyek & barang mirip)');
        }
        if (matchStatus === 'tanpa_rap') {
          needsCheckReasons.push('Belum ada item RAP yang cocok');
        } else if (matchStatus === 'cocok_selisih' && rapDiff !== null) {
          needsCheckReasons.push(`Selisih dari RAP ${rapDiff >= 0 ? '+' : ''}Rp ${rapDiff.toLocaleString('id-ID')}`);
        }
      }

      const hardBlockers =
        alloc.nominal <= 0 ||
        dateMissing ||
        (!projectId && matchStatus !== 'non_proyek_sdm' && matchStatus !== 'non_proyek_bisnis') ||
        Boolean(src.ambiguousParenthetical) ||
        Boolean(dupMatch) ||
        salaryRestricted ||
        src.nominalAmbiguous;

      const readyToApprove = !hardBlockers;
      const unitPrice =
        alloc.quantity && alloc.quantity > 0 && alloc.nominal > 0
          ? Math.round(alloc.nominal / alloc.quantity)
          : null;

      rows.push({
        rowId,
        sourceRowId: src.sourceRowId,
        lineNumber: src.lineNumber,
        rawLine: salaryRestricted ? '[Catatan gaji terlindungi SDM]' : src.rawLine,
        date: effectiveDate,
        dateMissing,
        dateInherited: src.dateInherited,
        item: salaryRestricted ? '[Catatan gaji terlindungi SDM]' : src.normalizedItem,
        normalizedItem: salaryRestricted ? '[Catatan gaji terlindungi SDM]' : src.normalizedItem,
        subItems: salaryRestricted ? [] : src.subItems,
        quantity: salaryRestricted ? null : alloc.quantity,
        unit: salaryRestricted ? null : alloc.unit,
        unitPrice: salaryRestricted ? null : unitPrice,
        nominal: salaryRestricted ? 0 : alloc.nominal,
        nominalAmbiguous: salaryRestricted ? false : src.nominalAmbiguous,
        projectId,
        projectName,
        projectHint: alloc.projectHint,
        projectSplitRatioLabel: salaryRestricted ? null : alloc.ratioLabel,
        category: src.category,
        isSalarySensitive: src.isSalarySensitive,
        salaryRestricted,
        fundingType,
        fundingPartyId: salaryRestricted ? null : (partyMatch?.id ?? null),
        fundingPartyName: salaryRestricted ? null : (partyMatch?.display_name ?? src.fundingPartyHint),
        offerCreatePayable: salaryRestricted ? false : offerCreatePayable,
        ambiguousParenthetical: salaryRestricted ? null : src.ambiguousParenthetical,
        rapItemId: salaryRestricted ? null : (rapHit?.item.id ?? null),
        rapItemName: salaryRestricted ? null : (rapHit?.item.name ?? null),
        rapPlannedTotal: salaryRestricted ? null : rapPlannedTotal,
        rapDiff: salaryRestricted ? null : rapDiff,
        matchStatus,
        possibleDuplicate: Boolean(dupMatch),
        duplicateReason: dupMatch
          ? (salaryRestricted ? 'Catatan gaji terlindungi SDM' : `Mirip catatan ${dupMatch.date}: "${dupMatch.description}"`)
          : null,
        needsCheck: needsCheckReasons.length > 0,
        needsCheckReasons,
        readyToApprove,
        idempotencyKey: `real-${stableTextHash(`${effectiveDate}|${projectId ?? 'no-proj'}|${src.normalizedItem}|${alloc.nominal}|${src.lineNumber}`)}`,
      });
    }
  }

  // Bangun daftar pertanyaan klarifikasi (dikelompokkan per jenis agar ringkas, lalu dibatasi maks 3)
  const allQuestions: ClarificationQuestion[] = [];

  // Q-A: Baris tanpa proyek (lewati baris gaji yang terproteksi SDM untuk non-berhak)
  const missingProjectRows = rows.filter(
    (r) =>
      !r.salaryRestricted &&
      !r.projectId &&
      r.matchStatus !== 'non_proyek_sdm' &&
      r.matchStatus !== 'non_proyek_bisnis',
  );
  if (missingProjectRows.length > 0) {
    const sampleName = missingProjectRows[0].item;
    allQuestions.push({
      id: 'q-missing-project',
      kind: 'missing_project',
      question:
        missingProjectRows.length === 1
          ? `Baris "${sampleName}" tidak menyebut proyek. Ini untuk proyek mana?`
          : `${missingProjectRows.length} baris (seperti "${sampleName}") tidak menyebut proyek. Masuk proyek mana?`,
      helperText: 'Pilih proyek tujuan agar realisasi & jurnal tidak salah tempat.',
      targetRowIds: missingProjectRows.map((r) => r.rowId),
      options: input.projects.slice(0, 4).map((p) => ({
        id: `proj-${p.id}`,
        label: p.name,
        targetRowIds: missingProjectRows.map((r) => r.rowId),
        patch: { projectId: p.id, projectName: p.name },
      })),
    });
  }

  // Q-B: Keterangan kurung ambigu seperti (Indra 100K) atau (Indra 100)
  const parenRows = rows.filter((r) => Boolean(r.ambiguousParenthetical));
  if (parenRows.length > 0) {
    const tokens = [...new Set(parenRows.map((r) => r.ambiguousParenthetical!))].join(' / ');
    const partyLabel = parenRows[0].fundingPartyName ?? 'pihak terkait';
    allQuestions.push({
      id: 'q-ambiguous-paren',
      kind: 'ambiguous_parenthetical',
      question: `${parenRows.length} baris memuat "(${partyLabel} ${tokens})". Apakah "${tokens}" hanya catatan upah harian/potongan, bukan transaksi terpisah?`,
      helperText: 'Secara aman AI tidak mencatat angka dalam kurung sebagai pengeluaran kedua.',
      targetRowIds: parenRows.map((r) => r.rowId),
      options: [
        {
          id: 'ignore-paren',
          label: `Catatan saja (hutang ke ${partyLabel}, 1 nominal)`,
          targetRowIds: parenRows.map((r) => r.rowId),
          patch: { ignoreAmbiguousParenthetical: true },
        },
        {
          id: 'split-paren',
          label: 'Pisahkan jadi catatan hutang kedua',
          targetRowIds: parenRows.map((r) => r.rowId),
          patch: { treatAsSecondTransaction: true },
        },
      ],
    });
  }

  // Q-C: Konteks halaman vs teks berbeda
  if (pageContextConflictProject) {
    const textProjName = pageContextConflictProject.textProjects[0];
    const targetProj = input.projects.find((p) => p.name === textProjName);
    const pageProj = input.projects.find((p) => p.id === input.pageProjectId);
    if (targetProj && pageProj) {
      allQuestions.push({
        id: 'q-page-context-diff',
        kind: 'missing_project',
        question: `Anda sedang membuka proyek ${pageProj.name}, tetapi catatan menyebut ${targetProj.name}. Mau dicatat ke ${targetProj.name}?`,
        targetRowIds: pageContextConflictProject.rowIds,
        options: [
          {
            id: `use-text-${targetProj.id}`,
            label: `Pakai ${targetProj.name} (sesuai teks)`,
            targetRowIds: pageContextConflictProject.rowIds,
            patch: { projectId: targetProj.id, projectName: targetProj.name },
          },
          {
            id: `use-page-${pageProj.id}`,
            label: `Pakai ${pageProj.name} (halaman ini)`,
            targetRowIds: pageContextConflictProject.rowIds,
            patch: { projectId: pageProj.id, projectName: pageProj.name },
          },
        ],
      });
    }
  }

  // Q-D: Tanggal hilang (lewati baris gaji terproteksi agar detail tidak bocor)
  const missingDateRows = rows.filter((r) => r.dateMissing && !r.salaryRestricted);
  if (missingDateRows.length > 0) {
    const yesterday = new Date(`${input.todayIso}T00:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayIso = yesterday.toISOString().slice(0, 10);
    const todayLabel = formatIndoDateShort(input.todayIso);
    const yesterdayLabel = formatIndoDateShort(yesterdayIso);
    inheritedNotes.push(
      `Belum ada tanggal untuk ${missingDateRows.length} baris (sementara memakai ${todayLabel}). Pilih tombol di bawah untuk mengonfirmasi tanggal.`,
    );
    allQuestions.push({
      id: 'q-missing-date',
      kind: 'missing_date',
      question: `Tanggal belum disebut pada ${missingDateRows.length} baris. Mau catat dengan tanggal hari ini (${todayLabel})?`,
      targetRowIds: missingDateRows.map((r) => r.rowId),
      options: [
        {
          id: 'use-today',
          label: `Pakai hari ini (${todayLabel})`,
          targetRowIds: missingDateRows.map((r) => r.rowId),
          patch: { date: input.todayIso },
        },
        {
          id: 'use-yesterday',
          label: `Kemarin (${yesterdayLabel})`,
          targetRowIds: missingDateRows.map((r) => r.rowId),
          patch: { date: yesterdayIso },
        },
      ],
    });
  }

  // Q-E: Tawarkan buat hutang pihak baru (misal Indra belum punya catatan hutang)
  const newPayableParties = [...new Set(rows.filter((r) => r.offerCreatePayable && r.fundingPartyName).map((r) => r.fundingPartyName!))];
  for (const partyName of newPayableParties) {
    const pRows = rows.filter((r) => r.offerCreatePayable && r.fundingPartyName === partyName);
    allQuestions.push({
      id: `q-payable-${partyName.toLowerCase()}`,
      kind: 'create_payable',
      question: `Catatan menyebut sumber dana (${partyName}) pada ${pRows.length} baris, tetapi hutang ke ${partyName} belum ada. Buat catatan hutang baru ke ${partyName}?`,
      helperText: 'Supaya tercatat sebagai hutang pihak dan tidak dihitung biaya kas dua kali.',
      targetRowIds: pRows.map((r) => r.rowId),
      options: [
        {
          id: `create-payable-${partyName}`,
          label: `Ya, catat sumber dana hutang ke ${partyName}`,
          targetRowIds: pRows.map((r) => r.rowId),
          patch: { createPayableParty: partyName },
        },
      ],
    });
  }

  // Q-F: Duplikasi eksisting
  const dupRows = rows.filter((r) => r.possibleDuplicate && !r.salaryRestricted);
  if (dupRows.length > 0) {
    allQuestions.push({
      id: 'q-duplicate',
      kind: 'duplicate',
      question: `${dupRows.length} baris mirip catatan yang sudah ada (tanggal, proyek, nominal, & barang sama). Tetap catat atau lewati?`,
      targetRowIds: dupRows.map((r) => r.rowId),
      options: [
        {
          id: 'confirm-dup',
          label: 'Tetap masukkan sebagai catatan baru',
          targetRowIds: dupRows.map((r) => r.rowId),
          patch: { confirmDuplicate: true },
        },
      ],
    });
  }

  const maxQuestions = 3;
  const questions = allQuestions.slice(0, maxQuestions);
  const suppressedQuestionsCount = Math.max(0, allQuestions.length - maxQuestions);
  const summaryQuestionNote =
    suppressedQuestionsCount > 0
      ? `Masih ada ${suppressedQuestionsCount} hal tambahan (seperti konfirmasi hutang baru / duplikat) yang bisa Anda periksa langsung di pratinjau di bawah.`
      : null;

  // Usulan aturan J6 jika ditemukan pola berulang tanpa aturan org (mis. makanan kawan2)
  const suggestedRules: RuleSuggestion[] = [];
  const kawanRows = rows.filter((r) => /makanan\s+kawan2/i.test(r.normalizedItem));
  const hasKawanRule = rules.some((r) => r.pattern.toLowerCase().includes('kawan2'));
  if (kawanRows.length > 0 && !hasKawanRule) {
    suggestedRules.push({
      id: 'rule-kawan2-konsumsi',
      ruleType: 'category',
      pattern: 'makanan kawan2',
      targetValue: 'konsumsi',
      label: `Selalu catat "makanan kawan2" sebagai ${CATEGORY_LABELS.konsumsi}?`,
    });
  }

  const totalNominal = rows.reduce((sum, r) => sum + (Number(r.nominal) || 0), 0);
  const readyRows = rows.filter((r) => r.readyToApprove);
  const readyTotalNominal = readyRows.reduce((sum, r) => sum + (Number(r.nominal) || 0), 0);
  const needsCheckCount = rows.filter((r) => r.needsCheck).length;
  const rapMatchedCount = rows.filter((r) => r.matchStatus === 'cocok_pas' || r.matchStatus === 'cocok_selisih').length;
  const rapMatchRatePct = rows.length > 0 ? Math.round((rapMatchedCount / rows.length) * 100) : 0;

  return {
    batchId,
    idempotencyHash: `batch-${sourceTextHash}-${rows.length}-${totalNominal}`,
    sourceTextHash,
    inheritedContextSummary: [...new Set(inheritedNotes)],
    sourceLineCount: parsed.rows.length,
    rows,
    totalNominal,
    readyCount: readyRows.length,
    readyTotalNominal,
    needsCheckCount,
    rapMatchedCount,
    rapMatchRatePct,
    questions,
    suppressedQuestionsCount,
    summaryQuestionNote,
    suggestedRules,
    blockedReasons: [],
  };
}
