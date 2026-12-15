/**
 * Fase J2 & J3 — Pencocok RAP, pencocokan proyek via nama/owner(client_name)/lokasi/fuzzy,
 * duplikasi realisasi, sumber dana hutang pihak, hak akses SDM gaji, dan klarifikasi cerdas.
 */
import { CATEGORY_LABELS, normalizeLocalText } from './dictionary.ts';
import {
  parseIndonesianNominalToken,
  parseRealizationText,
  stableTextHash,
  stripHonorific,
  stripLocationPrefix,
} from './parser.ts';
import type {
  ClarificationOption,
  ClarificationQuestion,
  ExistingRealizationRef,
  MatchedRealizationPreviewRow,
  PartyDebtRef,
  ProjectRefItem,
  RapRefItem,
  RealizationBatchPreview,
  RealizationCategory,
  RealizationMatchStatus,
  RealizationRule,
  RuleSuggestion,
  SubItemDetail,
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

function canonicalUnitGroup(u: string | null | undefined): string {
  const low = String(u ?? '').trim().toLowerCase();
  if (!low) return '';
  if (['pcs', 'pc', 'pce', 'bh', 'buah', 'biji'].includes(low)) return 'pcs';
  if (['m', 'mtr', 'meter'].includes(low)) return 'm';
  if (['psg', 'pasang'].includes(low)) return 'psg';
  if (['hari', 'hr', 'hri'].includes(low)) return 'hari';
  if (['bks', 'bungkus'].includes(low)) return 'bks';
  if (['kg', 'kilo', 'kilogram'].includes(low)) return 'kg';
  if (['lbr', 'lembar'].includes(low)) return 'lbr';
  if (['btg', 'batang'].includes(low)) return 'btg';
  return low;
}

export function tokenSimilarity(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const w of ta) {
    if (tb.has(w)) inter += 1;
  }
  const union = new Set([...ta, ...tb]).size;
  const jaccard = union > 0 ? inter / union : 0;
  const al = a.toLowerCase().trim();
  const bl = b.toLowerCase().trim();
  const substrBonus = al.length >= 3 && bl.length >= 3 && (al.includes(bl) || bl.includes(al)) ? 0.25 : 0;
  return Math.min(1, jaccard + substrBonus);
}

function diceBigramSimilarity(a: string, b: string): number {
  const s1 = a.toLowerCase().replace(/\s+/g, '');
  const s2 = b.toLowerCase().replace(/\s+/g, '');
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;
  const bg1 = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i += 1) {
    const bg = s1.slice(i, i + 2);
    bg1.set(bg, (bg1.get(bg) ?? 0) + 1);
  }
  let inter = 0;
  for (let i = 0; i < s2.length - 1; i += 1) {
    const bg = s2.slice(i, i + 2);
    const cnt = bg1.get(bg) ?? 0;
    if (cnt > 0) {
      inter += 1;
      bg1.set(bg, cnt - 1);
    }
  }
  return (2 * inter) / (s1.length - 1 + (s2.length - 1));
}

export function formatProjectOptionLabel(p: ProjectRefItem): string {
  const owner = String(p.client_name ?? '').trim();
  const ownerCore = stripHonorific(owner);
  if (
    owner &&
    ownerCore.length >= 2 &&
    !p.name.toLowerCase().includes(ownerCore.toLowerCase()) &&
    owner.toLowerCase() !== 'internal'
  ) {
    return `${p.name} · Owner: ${owner}`;
  }
  return p.name;
}

export interface ProjectMatchResult {
  project: ProjectRefItem | null;
  matchedVia: 'name' | 'owner' | 'location' | 'alias' | 'fuzzy' | null;
  ambiguousCandidates: ProjectRefItem[];
}

export function findMatchingProjectWithMeta(
  hint: string | null,
  projects: ProjectRefItem[],
  rules: RealizationRule[] = [],
): ProjectMatchResult {
  if (!hint) return { project: null, matchedVia: null, ambiguousCandidates: [] };
  const lower = hint.trim().toLowerCase();
  const coreHint = stripHonorific(lower).toLowerCase() || lower;

  // 1. Exact match nama proyek
  const exactName = projects.filter(
    (p) => p.name.trim().toLowerCase() === lower || stripHonorific(p.name).toLowerCase() === coreHint,
  );
  if (exactName.length === 1) {
    return { project: exactName[0], matchedVia: 'name', ambiguousCandidates: [] };
  }
  if (exactName.length > 1) {
    return { project: null, matchedVia: null, ambiguousCandidates: exactName };
  }

  // 2. Aturan alias organisasi
  for (const r of rules) {
    if (r.isActive !== false && r.ruleType === 'project_alias' && r.pattern.trim().toLowerCase() === lower) {
      const target = projects.find((p) => p.name.trim().toLowerCase() === r.targetValue.trim().toLowerCase());
      if (target) return { project: target, matchedVia: 'alias', ambiguousCandidates: [] };
    }
  }

  // 3. Exact match Owner / client_name (mis. "Verita" cocok dengan client_name "Ibu Verita")
  const ownerMatches = projects.filter((p) => {
    const rawOwner = String(p.client_name ?? '').trim().toLowerCase();
    if (!rawOwner) return false;
    const strippedOwner = stripHonorific(rawOwner).toLowerCase();
    return (
      rawOwner === lower ||
      strippedOwner === coreHint ||
      (coreHint.length >= 3 && strippedOwner.split(/\s+/).includes(coreHint))
    );
  });
  if (ownerMatches.length === 1) {
    return { project: ownerMatches[0], matchedVia: 'owner', ambiguousCandidates: [] };
  }
  if (ownerMatches.length > 1) {
    return { project: null, matchedVia: null, ambiguousCandidates: ownerMatches };
  }

  // 4. Exact match Lokasi (mis. "Aloevera" cocok dengan location "Perumahan Aloevera")
  const locMatches = projects.filter((p) => {
    const rawLoc = String(p.location ?? '').trim().toLowerCase();
    if (!rawLoc) return false;
    const strippedLoc = stripLocationPrefix(rawLoc).toLowerCase();
    return rawLoc === lower || strippedLoc === coreHint;
  });
  if (locMatches.length === 1) {
    return { project: locMatches[0], matchedVia: 'location', ambiguousCandidates: [] };
  }
  if (locMatches.length > 1) {
    return { project: null, matchedVia: null, ambiguousCandidates: locMatches };
  }

  // 5. Substring nama proyek (jika unik)
  const nameSubMatches = projects.filter(
    (p) => p.name.toLowerCase().includes(lower) || lower.includes(p.name.toLowerCase()),
  );
  if (nameSubMatches.length === 1) {
    return { project: nameSubMatches[0], matchedVia: 'name', ambiguousCandidates: [] };
  }

  // 6. Pencocokan komposit nama proyek + owner + lokasi (mis. "kanopi aloevera" -> name "Pemasangan Kanopi" + location "Perumahan Aloevera")
  const hintTokens = tokenize(lower);
  if (hintTokens.length >= 1) {
    const compositeScored = projects
      .map((p) => {
        const combined = `${p.name} ${p.client_name ?? ''} ${p.location ?? ''} ${p.description ?? ''}`.toLowerCase();
        const combinedTokens = new Set(tokenize(combined));
        let hitCount = 0;
        for (const ht of hintTokens) {
          if (combinedTokens.has(ht) || combined.includes(ht)) hitCount += 1;
        }
        const coverage = hitCount / hintTokens.length;
        const ownerHit = p.client_name && lower.includes(stripHonorific(p.client_name).toLowerCase());
        const locHit = p.location && lower.includes(stripLocationPrefix(p.location).toLowerCase());
        return {
          p,
          coverage,
          via: (ownerHit ? 'owner' : locHit ? 'location' : 'fuzzy') as 'owner' | 'location' | 'fuzzy',
        };
      })
      .filter((x) => x.coverage >= 0.99);

    if (compositeScored.length === 1) {
      return {
        project: compositeScored[0].p,
        matchedVia: compositeScored[0].via,
        ambiguousCandidates: [],
      };
    }
    if (compositeScored.length > 1) {
      return {
        project: null,
        matchedVia: null,
        ambiguousCandidates: compositeScored.map((x) => x.p),
      };
    }
  }

  // 7. Fuzzy typo ringan (mis. "veritta" -> "Verita", "aloe vera" -> "aloevera") jika skor tinggi & tidak ambigu
  if (coreHint.length >= 4) {
    const fuzzyScored = projects
      .map((p) => {
        const nameSim = diceBigramSimilarity(coreHint, stripHonorific(p.name) || p.name);
        const ownerCore = stripHonorific(p.client_name);
        const ownerSim = ownerCore ? diceBigramSimilarity(coreHint, ownerCore) : 0;
        const locCore = stripLocationPrefix(p.location);
        const locSim = locCore ? diceBigramSimilarity(coreHint, locCore) : 0;
        const best = Math.max(nameSim, ownerSim, locSim);
        const via: 'name' | 'owner' | 'location' =
          best === ownerSim && ownerSim > nameSim ? 'owner' : best === locSim && locSim > nameSim ? 'location' : 'name';
        return { p, score: best, via };
      })
      .filter((x) => x.score >= 0.8)
      .sort((a, b) => b.score - a.score);

    if (
      fuzzyScored.length >= 1 &&
      (fuzzyScored.length === 1 || fuzzyScored[0].score - fuzzyScored[1].score >= 0.12)
    ) {
      return { project: fuzzyScored[0].p, matchedVia: 'fuzzy', ambiguousCandidates: [] };
    }
  }

  return { project: null, matchedVia: null, ambiguousCandidates: [] };
}

export function rankCandidateProjects(params: {
  projects: ProjectRefItem[];
  hint?: string | null;
  ambiguousCandidates?: ProjectRefItem[];
  batchProjectFrequency?: ReadonlyMap<string, number>;
  limit?: number;
}): ProjectRefItem[] {
  const limit = params.limit ?? 5;
  const ambIds = new Set((params.ambiguousCandidates ?? []).map((p) => p.id));
  const hint = String(params.hint ?? '').trim().toLowerCase();

  const scored = params.projects.map((p, idx) => {
    let score = 0;
    if (ambIds.has(p.id)) score += 200;
    if (hint) {
      const combined = `${p.name} ${p.client_name ?? ''} ${p.location ?? ''}`;
      score += tokenSimilarity(hint, combined) * 100;
      score +=
        Math.max(
          diceBigramSimilarity(hint, p.name),
          p.client_name ? diceBigramSimilarity(hint, stripHonorific(p.client_name)) : 0,
          p.location ? diceBigramSimilarity(hint, stripLocationPrefix(p.location)) : 0,
        ) * 60;
    }
    const freq = params.batchProjectFrequency?.get(p.id) ?? 0;
    if (freq > 0) score += 40 + Math.min(30, freq * 3);
    const st = String(p.status ?? '').toLowerCase();
    if (st === 'active' || st === 'berjalan' || st === 'on_track') score += 15;
    if (p.updated_at) {
      const ts = Date.parse(p.updated_at);
      if (Number.isFinite(ts)) {
        const ageDays = Math.max(0, (Date.now() - ts) / 86_400_000);
        score += Math.max(0, 10 - Math.min(10, ageDays / 7));
      }
    }
    // Tie-breaker stabil berdasarkan urutan asli
    score -= idx * 0.001;
    return { p, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.p);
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

export function matchBestRapItemForRow(
  row: {
    normalizedItem: string;
    subItems?: SubItemDetail[];
    unit?: string | null;
    category?: RealizationCategory;
  },
  projectId: string | null,
  rapItems: RapRefItem[],
): { item: RapRefItem; score: number } | null {
  if (!projectId) return null;
  const candidates = rapItems.filter((r) => r.project_id === projectId);
  if (!candidates.length) return null;

  const queryNames = [row.normalizedItem, ...(row.subItems ?? []).map((s) => s.name)].filter(Boolean);
  let best: { item: RapRefItem; score: number } | null = null;
  const rowUnitGroup = canonicalUnitGroup(row.unit);

  for (const rap of candidates) {
    let score = 0;
    const rapTargetText = rap.description ? `${rap.name} ${rap.description}` : rap.name;
    for (const qn of queryNames) {
      score = Math.max(score, tokenSimilarity(qn, rap.name), tokenSimilarity(qn, rapTargetText) * 0.92);
    }
    const rapUnitGroup = canonicalUnitGroup(rap.unit);
    if (rowUnitGroup && rapUnitGroup && rowUnitGroup === rapUnitGroup) {
      score = Math.min(1, score + 0.1);
    }
    if (
      (row.category === 'upah' && rap.type === 'labor') ||
      (row.category === 'bahan' && rap.type === 'material') ||
      (row.category === 'alat' && rap.type === 'equipment') ||
      ((row.category === 'bbm' || row.category === 'konsumsi' || row.category === 'operasional') &&
        (rap.type === 'overhead' || rap.type === 'other'))
    ) {
      score = Math.min(1, score + 0.08);
    }
    if (score >= 0.46 && (!best || score > best.score)) {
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
  const ambiguousByHint = new Map<string, ProjectRefItem[]>();
  const batchProjectFrequency = new Map<string, number>();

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
      const matchInfo = findMatchingProjectWithMeta(alloc.projectHint, input.projects, rules);
      const matchedProject = matchInfo.project;
      const projectId = matchedProject?.id ?? null;
      const projectName = matchedProject?.name ?? null;
      const projectOwnerName = matchedProject?.client_name ?? null;
      const projectMatchedVia = matchedProject
        ? src.projectFromContext
          ? 'context'
          : matchInfo.matchedVia
        : null;

      if (projectId) {
        batchProjectFrequency.set(projectId, (batchProjectFrequency.get(projectId) ?? 0) + 1);
      } else if (alloc.projectHint && matchInfo.ambiguousCandidates.length > 1) {
        ambiguousByHint.set(alloc.projectHint.toLowerCase(), matchInfo.ambiguousCandidates);
      }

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
      const hasPayable = partyMatch
        ? (partyMatch.payable_count ?? 0) > 0 || (partyMatch.outstanding_rupiah ?? 0) > 0
        : false;
      const fundingType = src.fundingPartyHint ? 'hutang_pihak' : 'kas';
      const offerCreatePayable = Boolean(src.fundingPartyHint && !hasPayable);

      const rapHit = matchBestRapItemForRow(src, projectId, input.rapItems);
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

      const intraBatchDup = rows.find(
        (prev) =>
          (projectId ? prev.projectId === projectId : (prev.projectHint ?? '') === (alloc.projectHint ?? '')) &&
          prev.date === effectiveDate &&
          Math.round(prev.nominal) === Math.round(alloc.nominal) &&
          (tokenSimilarity(prev.item, src.normalizedItem) >= 0.65 ||
            prev.item.toLowerCase().trim() === src.item.toLowerCase().trim()),
      );
      const hasDuplicateRisk = Boolean(dupMatch || intraBatchDup);

      const salaryRestricted = src.isSalarySensitive && !salaryAllowed;
      const needsCheckReasons: string[] = [];
      if (salaryRestricted) {
        needsCheckReasons.push('Data gaji SDM hanya dapat dilihat & dicatat oleh Pemilik/Manajer SDM');
      } else {
        if (alloc.nominal <= 0) needsCheckReasons.push('Nominal kosong atau tidak valid');
        if (src.nominalAmbiguous) {
          needsCheckReasons.push(`Angka singkat "${src.nominalRaw}" dikonversi jadi Rp ${alloc.nominal.toLocaleString('id-ID')}`);
        }
        if (dateMissing) needsCheckReasons.push('Tanggal belum disebut');
        if (!projectId && matchStatus !== 'non_proyek_bisnis') {
          if (alloc.projectHint && matchInfo.ambiguousCandidates.length > 1) {
            needsCheckReasons.push(`"${alloc.projectHint}" cocok dengan ${matchInfo.ambiguousCandidates.length} proyek — pilih salah satu`);
          } else {
            needsCheckReasons.push(
              alloc.projectHint ? `Proyek/owner "${alloc.projectHint}" belum terhubung` : 'Proyek belum disebut',
            );
          }
        }
        if (src.ambiguousParenthetical) {
          needsCheckReasons.push(`Angka dalam kurung "${src.ambiguousParenthetical}" perlu dikonfirmasi`);
        }
        if (offerCreatePayable) {
          needsCheckReasons.push(`Hutang ke ${src.fundingPartyHint} belum ada`);
        }
        if (dupMatch) {
          needsCheckReasons.push('Mungkin sudah tercatat (nominal, tanggal, proyek & barang mirip)');
        } else if (intraBatchDup) {
          needsCheckReasons.push(`Duplikat baris dalam daftar ini (mirip baris "${intraBatchDup.item}")`);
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
        (!projectId && matchStatus !== 'non_proyek_bisnis') ||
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
        projectOwnerName: salaryRestricted ? null : projectOwnerName,
        projectMatchedVia: salaryRestricted ? null : projectMatchedVia,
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
        possibleDuplicate: hasDuplicateRisk,
        duplicateReason: dupMatch
          ? (salaryRestricted ? 'Catatan gaji terlindungi SDM' : `Mirip catatan ${dupMatch.date}: "${dupMatch.description}"`)
          : intraBatchDup
            ? `Baris duplikat dalam daftar yang sama ("${intraBatchDup.item}" · Rp ${Math.round(alloc.nominal).toLocaleString('id-ID')})`
            : null,
        needsCheck: needsCheckReasons.length > 0,
        needsCheckReasons,
        readyToApprove,
        idempotencyKey: `real-${stableTextHash(`${effectiveDate}|${projectId ?? 'no-proj'}|${src.normalizedItem}|${alloc.nominal}|${src.lineNumber}`)}`,
      });
    }
  }

  // Catat ringkasan bila ada proyek yang berhasil dikenali otomatis lewat nama Owner/Klien atau Lokasi
  const ownerMatchedNames = new Set(
    rows
      .filter((r) => r.projectMatchedVia === 'owner' && r.projectName && r.projectOwnerName)
      .map((r) => `"${r.projectHint}" → ${r.projectName} (Owner: ${r.projectOwnerName})`),
  );
  for (const note of ownerMatchedNames) {
    inheritedNotes.push(`Dikenali otomatis dari nama Owner: ${note}`);
  }
  const locMatchedNames = new Set(
    rows
      .filter((r) => r.projectMatchedVia === 'location' && r.projectName)
      .map((r) => `"${r.projectHint}" → ${r.projectName}`),
  );
  for (const note of locMatchedNames) {
    inheritedNotes.push(`Dikenali otomatis dari lokasi proyek: ${note}`);
  }

  const allQuestions: ClarificationQuestion[] = [];

  // Q-A: Kelompokkan baris yang belum punya projectId berdasarkan projectHint agar pilihan paling relevan
  const missingProjectRows = rows.filter(
    (r) => !r.salaryRestricted && !r.projectId && r.matchStatus !== 'non_proyek_bisnis',
  );
  if (missingProjectRows.length > 0) {
    const byHint = new Map<string, MatchedRealizationPreviewRow[]>();
    for (const r of missingProjectRows) {
      const key = (r.projectHint ?? '').trim().toLowerCase();
      byHint.set(key, [...(byHint.get(key) ?? []), r]);
    }

    for (const [hintKey, groupRows] of byHint.entries()) {
      const rawHint = groupRows[0].projectHint;
      const ambList = hintKey ? ambiguousByHint.get(hintKey) : undefined;
      const ranked = rankCandidateProjects({
        projects: input.projects,
        hint: rawHint,
        ambiguousCandidates: ambList,
        batchProjectFrequency,
        limit: 5,
      });
      const sampleName = groupRows[0].item;
      const targetIds = groupRows.map((r) => r.rowId);

      let questionText: string;
      let helperText: string;
      if (rawHint && ambList && ambList.length > 1) {
        questionText = `Nama/owner "${rawHint}" cocok dengan ${ambList.length} proyek (${groupRows.length} baris). Pilih proyek yang dimaksud:`;
        helperText = 'Pilih salah satu proyek di bawah atau cari proyek lainnya.';
      } else if (rawHint) {
        questionText =
          groupRows.length === 1
            ? `Proyek/owner "${rawHint}" pada "${sampleName}" belum cocok persis. Hubungkan ke proyek mana?`
            : `${groupRows.length} baris menyebut "${rawHint}" yang belum terdaftar persis. Hubungkan ke proyek mana?`;
        helperText = 'Pilih proyek yang paling sesuai (atau klik Lainnya / Cari proyek).';
      } else {
        questionText =
          groupRows.length === 1
            ? `Baris "${sampleName}" tidak menyebut proyek. Ini untuk proyek mana?`
            : `${groupRows.length} baris (seperti "${sampleName}") tidak menyebut proyek. Masuk proyek mana?`;
        helperText = 'Pilih proyek tujuan agar realisasi & centang RAP tercatat akurat.';
      }

      allQuestions.push({
        id: hintKey ? `q-missing-project-${stableTextHash(hintKey)}` : 'q-missing-project',
        kind: 'missing_project',
        question: questionText,
        helperText,
        projectHint: rawHint,
        targetRowIds: targetIds,
        options: ranked.map((p) => ({
          id: `proj-${p.id}`,
          label: formatProjectOptionLabel(p),
          targetRowIds: targetIds,
          patch: { projectId: p.id, projectName: p.name },
        })),
      });
    }
  }

  // Q-B: Keterangan kurung ambigu seperti (Indra 100K) atau (Indra 100)
  const parenRows = rows.filter((r) => Boolean(r.ambiguousParenthetical));
  if (parenRows.length > 0) {
    const tokens = [...new Set(parenRows.map((r) => r.ambiguousParenthetical!))].join(' / ');
    const partyLabel = parenRows[0].fundingPartyName ?? 'pihak terkait';
    const sampleParenAmt = parseIndonesianNominalToken(parenRows[0].ambiguousParenthetical ?? '').value ?? 0;
    const sampleRowNominal = parenRows[0].nominal;

    const options: ClarificationOption[] = [
      {
        id: 'ignore-paren',
        label: `Catatan saja (hutang ke ${partyLabel}, 1 nominal)`,
        targetRowIds: parenRows.map((r) => r.rowId),
        patch: { ignoreAmbiguousParenthetical: true },
      },
    ];

    if (
      sampleParenAmt > 0 &&
      sampleParenAmt < sampleRowNominal &&
      parenRows.every((r) => {
        const pVal = parseIndonesianNominalToken(r.ambiguousParenthetical ?? '').value ?? 0;
        return pVal > 0 && pVal < r.nominal;
      })
    ) {
      const cashDiff = sampleRowNominal - sampleParenAmt;
      options.push({
        id: 'split-party-cash',
        label: `Talangan ${partyLabel} Rp ${sampleParenAmt.toLocaleString('id-ID')} + Kas Rp ${cashDiff.toLocaleString('id-ID')}`,
        targetRowIds: parenRows.map((r) => r.rowId),
        patch: {
          splitIntoPartyAndCash: {
            partyAmount: sampleParenAmt,
            cashAmount: cashDiff,
          },
        },
      });
    }

    options.push({
      id: 'split-paren',
      label: 'Pisahkan jadi catatan hutang kedua',
      targetRowIds: parenRows.map((r) => r.rowId),
      patch: { treatAsSecondTransaction: true },
    });

    allQuestions.push({
      id: 'q-ambiguous-paren',
      kind: 'ambiguous_parenthetical',
      question: `${parenRows.length} baris memuat "(${partyLabel} ${tokens})". Apakah "${tokens}" hanya catatan upah/potongan, bagian talangan ${partyLabel}, atau transaksi terpisah?`,
      helperText: 'Secara aman AI tidak mencatat angka dalam kurung sebelum Anda memilih.',
      targetRowIds: parenRows.map((r) => r.rowId),
      options,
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

  // Q-D: Tanggal hilang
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

  // Q-E: Tawarkan buat hutang pihak baru
  const newPayableParties = [
    ...new Set(rows.filter((r) => r.offerCreatePayable && r.fundingPartyName).map((r) => r.fundingPartyName!)),
  ];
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
