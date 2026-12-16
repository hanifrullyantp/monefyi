import { normalizeIntentText, type IntentStep } from '@agent-core/intent/schema';
import type { Project } from '@/store/appStore';

export interface EntityPoolData {
  projects: readonly Project[];
  estimations: ReadonlyArray<{
    id: string;
    code?: string | null;
    title?: string | null;
    customer_name?: string | null;
    project_id?: string | null;
    converted_project_id?: string | null;
    status?: string | null;
  }>;
  receivables?: ReadonlyArray<{
    id?: string;
    debtor_name?: string | null;
  }>;
  payables?: ReadonlyArray<{
    id?: string;
    nama_kreditur?: string | null;
  }>;
  stockItems?: ReadonlyArray<{
    id?: string;
    nama_bahan?: string | null;
  }>;
}

export interface EntityFocusContext {
  project: Project | null;
  estimation: {
    id: string;
    code?: string | null;
    title?: string | null;
    customer_name?: string | null;
    project_id?: string | null;
    converted_project_id?: string | null;
    status?: string | null;
  } | null;
}

export interface ResolvedProjectMatch {
  id: string;
  name: string;
  client_name?: string | null;
}

export interface ResolvedEstimationMatch {
  id: string;
  title: string;
  code?: string | null;
  customer_name?: string | null;
}

export interface ResolvedStepEntities {
  project: ResolvedProjectMatch | null;
  projectAmbiguous: ResolvedProjectMatch[] | null;
  estimation: ResolvedEstimationMatch | null;
  estimationAmbiguous: ResolvedEstimationMatch[] | null;
  partyName: string | null;
  partyId: string | null;
  stockItemName: string | null;
  stockItemId: string | null;
  itemText: string | null;
  titleText: string | null;
  nominalText: string | null;
  dateText: string | null;
  qty: number | null;
  unit: string | null;
}

const STOP_WORDS = new Set([
  'di', 'ke', 'dari', 'pada', 'untuk', 'buat', 'milik', 'atas', 'nama',
  'proyek', 'project', 'pt', 'cv', 'ud', 'tb', 'pak', 'bu', 'ibu', 'bapak',
  'sudah', 'udah', 'belum', 'blm', 'dibayar', 'bayar', 'berapa', 'brp',
  'kurang', 'sisa', 'sekarang', 'dong', 'ya', 'saja', 'aja', 'yang', 'yg',
]);

function stripSuffixInd(tok: string): string {
  if (tok.length <= 4) return tok;
  return tok.replace(/(?:nya|ku|mu)$/i, '');
}

function tokenizeMeaningful(s: string): string[] {
  return normalizeIntentText(s)
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map(stripSuffixInd)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function tokenOverlapScore(query: string, target: string): number {
  const qToks = tokenizeMeaningful(query);
  const tToks = tokenizeMeaningful(target);
  if (qToks.length === 0 || tToks.length === 0) return 0;
  let hits = 0;
  for (const q of qToks) {
    if (tToks.some((t) => t === q || (q.length >= 4 && (t.includes(q) || q.includes(t))))) {
      hits += 1;
    }
  }
  const maxLen = Math.max(qToks.length, tToks.length);
  return maxLen > 0 ? hits / maxLen : 0;
}

function stripClauseNoise(raw: string): string {
  return raw
    .replace(
      /\s+\b(?:sudah\s+dibayar|udah\s+dibayar|berapa|brp|kurang\s+berapa|sekarang|saat\s+ini|dong|nih|ya|yang\s+belum|yang\s+aktif)\b.*$/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function matchBestByName<T extends { id?: string }>(
  rawQuery: string,
  candidates: ReadonlyArray<{ item: T; names: Array<string | null | undefined> }>,
): { match: T | null; ambiguous: T[] | null } {
  const cleanQuery = normalizeIntentText(stripClauseNoise(rawQuery))
    .replace(/^(?:proyek|project|vendor|supplier|toko|estimator|estimasi|penawaran)\s+/i, '')
    .trim();
  if (!cleanQuery) return { match: null, ambiguous: null };

  // Tier 1: Exact normalized match
  const exactMatches: T[] = [];
  for (const c of candidates) {
    const matched = c.names.some((n) => n && normalizeIntentText(n) === cleanQuery);
    if (matched) exactMatches.push(c.item);
  }
  if (exactMatches.length === 1) return { match: exactMatches[0], ambiguous: null };
  if (exactMatches.length > 1) return { match: null, ambiguous: exactMatches };

  // Tier 2: Longest normalized substring match
  // - If query contains candidate name (`cleanQuery.includes(n)`): longer candidate `n` wins (specificity).
  // - If candidate name contains query (`n.includes(cleanQuery)`): matched span is only `cleanQuery.length`,
  //   so multiple candidates sharing the partial keyword tie cleanly as ambiguous.
  interface Scored { item: T; tierScore: number; tieKey: number }
  const subMatches: Scored[] = [];
  for (const c of candidates) {
    let bestScore = 0;
    for (const rawName of c.names) {
      if (!rawName) continue;
      const n = normalizeIntentText(rawName);
      if (n.length < 2) continue;
      if (cleanQuery.includes(n)) {
        bestScore = Math.max(bestScore, n.length * 100);
      } else if (n.includes(cleanQuery)) {
        bestScore = Math.max(bestScore, cleanQuery.length * 100);
      }
    }
    if (bestScore > 0) {
      subMatches.push({ item: c.item, tierScore: bestScore, tieKey: Math.round(bestScore) });
    }
  }
  if (subMatches.length > 0) {
    subMatches.sort((a, b) => b.tierScore - a.tierScore);
    const topTie = subMatches[0].tieKey;
    const tied = subMatches.filter((s) => s.tieKey === topTie);
    if (tied.length === 1) return { match: tied[0].item, ambiguous: null };
    return { match: null, ambiguous: tied.map((t) => t.item) };
  }

  // Tier 3: Token overlap >= 0.6
  const tokMatches: Scored[] = [];
  for (const c of candidates) {
    let bestOverlap = 0;
    for (const rawName of c.names) {
      if (!rawName) continue;
      bestOverlap = Math.max(bestOverlap, tokenOverlapScore(cleanQuery, rawName));
    }
    if (bestOverlap >= 0.6) {
      tokMatches.push({ item: c.item, tierScore: bestOverlap, tieKey: Math.round(bestOverlap * 100) });
    }
  }
  if (tokMatches.length > 0) {
    tokMatches.sort((a, b) => b.tierScore - a.tierScore);
    const topTie = tokMatches[0].tieKey;
    const tied = tokMatches.filter((s) => s.tieKey === topTie);
    if (tied.length === 1) return { match: tied[0].item, ambiguous: null };
    return { match: null, ambiguous: tied.map((t) => t.item) };
  }

  return { match: null, ambiguous: null };
}

export function resolveStepEntities(
  step: IntentStep,
  data: EntityPoolData,
  focus: EntityFocusContext,
): ResolvedStepEntities {
  const e = step.entities;

  // 1. Project resolution (explicit > page focus)
  let resolvedProject: ResolvedProjectMatch | null = null;
  let projectAmbiguous: ResolvedProjectMatch[] | null = null;
  const projectHint = e.proyek || (step.target === 'proyek' ? e.judul : undefined);

  if (projectHint) {
    const res = matchBestByName(
      projectHint,
      data.projects.map((p) => ({
        item: p,
        names: [p.name, p.client_name],
      })),
    );
    if (res.match) {
      resolvedProject = {
        id: res.match.id,
        name: res.match.name,
        client_name: res.match.client_name ?? null,
      };
    } else if (res.ambiguous && res.ambiguous.length > 1) {
      projectAmbiguous = res.ambiguous.map((p) => ({
        id: p.id,
        name: p.name,
        client_name: p.client_name ?? null,
      }));
    }
  } else if (focus.project) {
    resolvedProject = {
      id: focus.project.id,
      name: focus.project.name,
      client_name: focus.project.client_name ?? null,
    };
  }

  // 2. Estimator resolution
  let resolvedEst: ResolvedEstimationMatch | null = null;
  let estAmbiguous: ResolvedEstimationMatch[] | null = null;
  const estHint = step.target === 'estimator' ? (e.judul || e.proyek) : undefined;
  if (estHint) {
    const res = matchBestByName(
      estHint,
      data.estimations.map((est) => ({
        item: est,
        names: [est.title, est.code, est.customer_name],
      })),
    );
    if (res.match) {
      resolvedEst = {
        id: res.match.id,
        title: res.match.title || res.match.code || res.match.id,
        code: res.match.code ?? null,
        customer_name: res.match.customer_name ?? null,
      };
    } else if (res.ambiguous && res.ambiguous.length > 1) {
      estAmbiguous = res.ambiguous.map((est) => ({
        id: est.id,
        title: est.title || est.code || est.id,
        code: est.code ?? null,
        customer_name: est.customer_name ?? null,
      }));
    }
  } else if (step.target === 'estimator' && resolvedProject) {
    const linked = data.estimations.find(
      (est) => est.project_id === resolvedProject!.id || est.converted_project_id === resolvedProject!.id,
    );
    if (linked) {
      resolvedEst = {
        id: linked.id,
        title: linked.title || linked.code || linked.id,
        code: linked.code ?? null,
        customer_name: linked.customer_name ?? null,
      };
    }
  } else if (!projectHint && focus.estimation) {
    resolvedEst = {
      id: focus.estimation.id,
      title: focus.estimation.title || focus.estimation.code || focus.estimation.id,
      code: focus.estimation.code ?? null,
      customer_name: focus.estimation.customer_name ?? null,
    };
  }

  // 3. Party resolution (from payables / receivables pools when loaded; else clean span)
  let partyName: string | null = e.pihak ? stripClauseNoise(e.pihak) : null;
  let partyId: string | null = null;
  if (partyName) {
    const partyPool: Array<{ id?: string; name: string }> = [
      ...(data.payables ?? [])
        .filter((p) => Boolean(p.nama_kreditur))
        .map((p) => ({ id: p.id, name: String(p.nama_kreditur) })),
      ...(data.receivables ?? [])
        .filter((r) => Boolean(r.debtor_name))
        .map((r) => ({ id: r.id, name: String(r.debtor_name) })),
    ];
    if (partyPool.length > 0) {
      const pRes = matchBestByName(
        partyName,
        partyPool.map((p) => ({ item: p, names: [p.name] })),
      );
      if (pRes.match) {
        partyName = pRes.match.name;
        partyId = pRes.match.id ?? null;
      }
    }
  }

  // 4. Stock item resolution (when target === 'stok' and stockItems pool loaded)
  let stockItemName: string | null = e.item ? stripClauseNoise(e.item) : null;
  let stockItemId: string | null = null;
  if (step.target === 'stok' && stockItemName && data.stockItems && data.stockItems.length > 0) {
    const sRes = matchBestByName(
      stockItemName,
      data.stockItems
        .filter((s) => Boolean(s.nama_bahan))
        .map((s) => ({ item: s, names: [s.nama_bahan] })),
    );
    if (sRes.match && sRes.match.nama_bahan) {
      stockItemName = sRes.match.nama_bahan;
      stockItemId = sRes.match.id ?? null;
    }
  }

  return {
    project: resolvedProject,
    projectAmbiguous,
    estimation: resolvedEst,
    estimationAmbiguous: estAmbiguous,
    partyName: partyName || null,
    partyId,
    stockItemName: stockItemName || null,
    stockItemId,
    itemText: e.item ? stripClauseNoise(e.item) : null,
    titleText: e.judul ? stripClauseNoise(e.judul) : null,
    nominalText: e.nominal_teks ?? null,
    dateText: e.tanggal_teks ?? null,
    qty: e.qty ?? null,
    unit: e.satuan ?? null,
  };
}
