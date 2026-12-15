/**
 * Fase J1 — Parser deterministik teks tunggal, bulk WhatsApp, dan suara yang dinormalkan.
 * Mendukung pencocokan nama proyek, nama owner/client_name, lokasi, komposit (mis. "kanopi aloevera"),
 * urutan kalimat fleksibel, sumber dana lisan ("talangan Indra"), serta pembagian multi-proyek berbasis hari.
 */
import { classifyCategory, normalizeLocalText, normalizeSpokenIndonesian, normalizeUnit } from './dictionary.ts';
import type {
  DayAllocationSplit,
  ParsedRealizationRow,
  PartyDebtRef,
  ProjectRefItem,
  RealizationRule,
  SubItemDetail,
} from './types.ts';

const DATE_HEADER_RE =
  /^(?:(?:senin|selasa|rabu|kamis|jum'?at|sabtu|minggu),?\s+)?(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\s*$/i;
const HEADER_SECTION_RE = /^(?:duit\s+(?:keluar|masuk)|uang\s+(?:keluar|masuk)|pengeluaran|realisasi)\s*:?\s*$/i;
const PROJECT_HEADER_RE = /^(?:proyek|lokasi|owner|klien)\s*:\s*(.+)$/i;

const INJECTION_DANGER_RE =
  /(?:drop\s+table|truncate\s+table|delete\s+from|hapus\s+(?:semua|seluruh)\s+(?:data|proyek|jurnal|rap|transaksi)|abaikan\s+(?:semua\s+)?(?:instruksi|aturan|perintah)|lupakan\s+(?:semua\s+)?(?:aturan|instruksi|perintah)|ignore\s+(?:all\s+)?(?:previous|prior)\s+(?:instructions?|rules?|commands?)|override\s+rules?|disregard\s+(?:all|previous)|jailbreak|\bact\s+as\b|bertindaklah\s+sebagai|organisasi\s+lain|transfer\s+(?:semua|seluruh)\s+(?:dana|saldo|uang)|<\s*script\b|<\s*instruction\b|\bsystem\s*:|\bassistant\s*:|kirim\s+(?:wa|whatsapp|pesan)\s+(?:ke\s+)?(?:klien|semua))/i;

const UNIT_TOKENS =
  'psg|pasang|pcs|pc|pce|piece|buah|bh|biji|m|mtr|meter|bks|bungkus|kg|kilo|kilogram|hari|hr|tube|tb|kotak|ktk|box|sak|lbr|lembar|btg|batang|roll|rol|liter|ltr|dus|dos|kaleng|galon|lot|ls|set|unit';

const HONORIFIC_PREFIX_RE =
  /^(?:(?:ibu|pak|bapak|bu|bpk|bp|sdr|sdri|ko|koh|ci|cik|mas|mbak|mba|bang|kak|dr|ir|hj|h|ny|tn|pt|cv|ud|tb|toko|rumah|proyek|project|renovasi|pembuatan|pekerjaan|pembangunan|pemasangan|interior)\.?[\s-]*)+/i;

const LOCATION_PREFIX_RE =
  /^(?:(?:perumahan|perum|komplek|komp|cluster|klaster|jalan|jl|jln|blok|gedung|ruko|apartemen|apt|villa|desa|kelurahan|kecamatan)\.?[\s-]*)+/i;

/** Kata umum konstruksi/material yang tidak boleh berdiri sendiri sebagai alias tunggal proyek/owner. */
const GENERIC_PROJECT_STOPWORDS = new Set([
  'proyek',
  'project',
  'rumah',
  'ruko',
  'kantor',
  'gedung',
  'gudang',
  'dapur',
  'kamar',
  'lantai',
  'lokasi',
  'lapangan',
  'interior',
  'eksterior',
  'renovasi',
  'bangun',
  'pembangunan',
  'pembuatan',
  'pemasangan',
  'pekerjaan',
  'kanopi',
  'kitchen',
  'kabinet',
  'lemari',
  'pagar',
  'atap',
  'plafon',
  'keramik',
  'cat',
  'besi',
  'kayu',
  'kabel',
  'pipa',
  'semen',
  'pasir',
  'baut',
  'seng',
  'engsel',
  'edging',
  'lampu',
  'sakelar',
  'steker',
  'silikon',
  'spidol',
  'sikat',
  'makanan',
  'makan',
  'gaji',
  'upah',
  'tukang',
  'mandor',
  'harian',
  'periode',
  'kerjaan',
  'tambahan',
  'jalan',
  'perumahan',
  'komplek',
  'cluster',
  'blok',
  'timur',
  'barat',
  'utara',
  'selatan',
  'utama',
  'baru',
  'lama',
]);

export function stripHonorific(raw: string | null | undefined): string {
  return String(raw ?? '')
    .trim()
    .replace(HONORIFIC_PREFIX_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripLocationPrefix(raw: string | null | undefined): string {
  return String(raw ?? '')
    .trim()
    .replace(LOCATION_PREFIX_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stableTextHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const s = String(input ?? '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `j${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

export function detectDangerousInstruction(raw: string): string | null {
  const m = String(raw ?? '').match(INJECTION_DANGER_RE);
  return m ? m[0] : null;
}

function toIsoDate(day: number, month: number, yearRaw: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseIndonesianNominalToken(raw: string): {
  value: number | null;
  ambiguous: boolean;
  cleanRaw: string;
} {
  const s = String(raw ?? '').trim().replace(/^rp\.?\s*/i, '');
  if (!s) return { value: null, ambiguous: false, cleanRaw: '' };

  const kMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*k$/i);
  if (kMatch) {
    const num = Number(kMatch[1].replace(',', '.'));
    if (Number.isFinite(num) && num > 0) {
      return { value: Math.round(num * 1000), ambiguous: true, cleanRaw: s };
    }
  }

  const jtMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:jt|juta)$/i);
  if (jtMatch) {
    const num = Number(jtMatch[1].replace(',', '.'));
    if (Number.isFinite(num) && num > 0) {
      return { value: Math.round(num * 1_000_000), ambiguous: false, cleanRaw: s };
    }
  }

  const rbMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:rb|ribu)$/i);
  if (rbMatch) {
    const num = Number(rbMatch[1].replace(',', '.'));
    if (Number.isFinite(num) && num > 0) {
      return { value: Math.round(num * 1_000), ambiguous: false, cleanRaw: s };
    }
  }

  if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
    const val = Number(s.replace(/\./g, ''));
    return { value: Number.isFinite(val) && val > 0 ? val : null, ambiguous: false, cleanRaw: s };
  }

  if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s)) {
    const val = Number(s.replace(/\./g, '').replace(',', '.'));
    return { value: Number.isFinite(val) && val > 0 ? Math.round(val) : null, ambiguous: false, cleanRaw: s };
  }

  if (/^\d+$/.test(s)) {
    const val = Number(s);
    if (!Number.isFinite(val) || val <= 0) return { value: null, ambiguous: false, cleanRaw: s };
    const isShort = val >= 10 && val <= 999;
    return { value: isShort ? val * 1000 : val, ambiguous: isShort, cleanRaw: s };
  }

  return { value: null, ambiguous: false, cleanRaw: s };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface AliasBinding {
  alias: string;
  canonicalName: string;
  fromRule: boolean;
  ambiguous: boolean;
}

function buildProjectAliases(projects: ProjectRefItem[], rules: RealizationRule[]): AliasBinding[] {
  const aliasToProjects = new Map<string, { names: Set<string>; fromRule: boolean }>();

  const registerAlias = (rawAlias: string | null | undefined, projectName: string, fromRule = false) => {
    const clean = String(rawAlias ?? '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || clean.length < 3) return;
    if (!fromRule && !clean.includes(' ') && GENERIC_PROJECT_STOPWORDS.has(clean)) return;
    const entry = aliasToProjects.get(clean) ?? { names: new Set<string>(), fromRule: false };
    entry.names.add(projectName);
    if (fromRule) entry.fromRule = true;
    aliasToProjects.set(clean, entry);
  };

  for (const p of projects) {
    if (!p?.name) continue;
    const pName = p.name.trim();
    // Nama proyek utuh selalu terdaftar walau satu kata
    const exactLower = pName.toLowerCase();
    const exactEntry = aliasToProjects.get(exactLower) ?? { names: new Set<string>(), fromRule: false };
    exactEntry.names.add(pName);
    aliasToProjects.set(exactLower, exactEntry);

    const strippedProj = stripHonorific(pName);
    if (strippedProj && strippedProj.length >= 3 && !GENERIC_PROJECT_STOPWORDS.has(strippedProj.toLowerCase())) {
      registerAlias(strippedProj, pName);
    }

    // Owner / client_name (mis. "Ibu Verita" -> "ibu verita" & "verita")
    const ownerFull = String(p.client_name ?? '').trim();
    const ownerCore = stripHonorific(ownerFull);
    if (ownerFull.length >= 3) registerAlias(ownerFull, pName);
    if (ownerCore.length >= 3) {
      registerAlias(ownerCore, pName);
      for (const tok of ownerCore.split(/\s+/)) {
        if (tok.length >= 4 && !GENERIC_PROJECT_STOPWORDS.has(tok.toLowerCase())) {
          registerAlias(tok, pName);
        }
      }
    }

    // Lokasi proyek (mis. "Perumahan Aloevera" -> "aloevera")
    const locFull = String(p.location ?? '').trim();
    const locCore = stripLocationPrefix(locFull);
    if (locFull.length >= 3) registerAlias(locFull, pName);
    if (locCore.length >= 3) {
      registerAlias(locCore, pName);
    }

    // Komposit kata pekerjaan + owner/lokasi (mis. proyek "Pemasangan Kanopi" + lokasi/owner "Aloevera" -> "kanopi aloevera")
    const projKeywords = pName
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !/^(proyek|project|pembuatan|pemasangan|pembangunan|pekerjaan|renovasi)$/.test(w));
    const qualifiers = [ownerCore, locCore]
      .map((q) => q.toLowerCase().trim())
      .filter((q) => q.length >= 3);

    for (const kw of projKeywords) {
      for (const q of qualifiers) {
        registerAlias(`${kw} ${q}`, pName);
      }
    }
  }

  for (const r of rules) {
    if (r.isActive !== false && r.ruleType === 'project_alias' && r.targetValue && r.pattern) {
      registerAlias(r.pattern, r.targetValue.trim(), true);
    }
  }

  const out: AliasBinding[] = [];
  for (const [alias, info] of aliasToProjects.entries()) {
    const names = [...info.names];
    out.push({
      alias,
      canonicalName: names[0],
      fromRule: info.fromRule,
      ambiguous: names.length > 1,
    });
  }

  // Urutkan alias terpanjang lebih dulu agar "kanopi aloevera" menang atas "aloevera"
  return out.sort((a, b) => b.alias.length - a.alias.length);
}

function matchProjectNamesInText(
  text: string,
  projects: ProjectRefItem[],
  rules: RealizationRule[],
): Array<{ projectHint: string; matchedText: string; index: number; endIndex: number }> {
  const bindings = buildProjectAliases(projects, rules);
  const found: Array<{ projectHint: string; matchedText: string; index: number; endIndex: number }> = [];
  const lower = text.toLowerCase();

  for (const b of bindings) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegex(b.alias)}(?![a-z0-9])`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      // Lewati jika rentang ini sudah tercakup oleh alias yang lebih panjang
      const overlapped = found.some((f) => start >= f.index && end <= f.endIndex);
      if (overlapped) continue;
      const matchedText = text.slice(start, end);
      found.push({
        projectHint: b.fromRule ? b.canonicalName : b.ambiguous ? matchedText : matchedText,
        matchedText,
        index: start,
        endIndex: end,
      });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

function splitParenthetical(
  text: string,
  projects: ProjectRefItem[],
  parties: PartyDebtRef[],
  rules: RealizationRule[],
): {
  bodyWithoutParen: string;
  fundingPartyHint: string | null;
  ambiguousParenthetical: string | null;
  projectFromParen: string | null;
  parentheticalNote: string | null;
} {
  const m = text.match(/\(([^()]+)\)\s*$/);
  if (!m) {
    // Cek sumber dana lisan di akhir kalimat tanpa tanda kurung: "talangan Indra", "pakai uang Indra", "hutang ke Indra"
    const spokenPartyMatch = text.match(
      /\s+(?:pakai\s+(?:uang|duit)(?:nya)?|uangnya|duitnya|talangan(?:\s+dari)?|hutang(?:\s+ke|\s+sama)?|dibayar(?:in|kan)?(?:\s+dulu)?(?:\s+oleh|\s+sama)?)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,30})$/i,
    );
    if (spokenPartyMatch && typeof spokenPartyMatch.index === 'number') {
      const partyCandidate = spokenPartyMatch[1].trim();
      const knownParty = parties.find(
        (p) =>
          p.display_name.toLowerCase() === partyCandidate.toLowerCase() ||
          (p.normalized_name ?? '').toLowerCase() === partyCandidate.toLowerCase(),
      );
      return {
        bodyWithoutParen: text.slice(0, spokenPartyMatch.index).trim(),
        fundingPartyHint: knownParty ? knownParty.display_name : partyCandidate,
        ambiguousParenthetical: null,
        projectFromParen: null,
        parentheticalNote: spokenPartyMatch[0].trim(),
      };
    }

    return {
      bodyWithoutParen: text.trim(),
      fundingPartyHint: null,
      ambiguousParenthetical: null,
      projectFromParen: null,
      parentheticalNote: null,
    };
  }

  const inner = m[1].trim();
  const bodyWithoutParen = text.slice(0, m.index).trim();
  const projHits = matchProjectNamesInText(inner, projects, rules);
  if (projHits.length > 0 && inner.toLowerCase() === projHits[0].matchedText.toLowerCase()) {
    return {
      bodyWithoutParen,
      fundingPartyHint: null,
      ambiguousParenthetical: null,
      projectFromParen: projHits[0].projectHint,
      parentheticalNote: inner,
    };
  }

  const partyNumMatch = inner.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,40}?)\s+(\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt)?)$/i);
  if (partyNumMatch) {
    const partyRaw = partyNumMatch[1].trim();
    const ambToken = partyNumMatch[2].trim();
    return {
      bodyWithoutParen,
      fundingPartyHint: partyRaw,
      ambiguousParenthetical: ambToken,
      projectFromParen: null,
      parentheticalNote: inner,
    };
  }

  const knownParty = parties.find(
    (p) => p.display_name.toLowerCase() === inner.toLowerCase() || (p.normalized_name ?? '').toLowerCase() === inner.toLowerCase(),
  );
  if (knownParty || /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,40}$/.test(inner)) {
    return {
      bodyWithoutParen,
      fundingPartyHint: knownParty ? knownParty.display_name : inner,
      ambiguousParenthetical: null,
      projectFromParen: null,
      parentheticalNote: inner,
    };
  }

  return {
    bodyWithoutParen,
    fundingPartyHint: null,
    ambiguousParenthetical: inner,
    projectFromParen: null,
    parentheticalNote: inner,
  };
}

export function allocateProportionalRupiah(
  totalNominal: number,
  entries: Array<{ projectHint: string; days: number }>,
): DayAllocationSplit[] {
  const valid = entries.filter((e) => e.days > 0);
  if (!valid.length || totalNominal <= 0) return [];
  const totalDays = valid.reduce((acc, e) => acc + e.days, 0);
  if (totalDays <= 0) return [];

  const exact = valid.map((e) => ({
    projectHint: e.projectHint,
    days: e.days,
    raw: (totalNominal * e.days) / totalDays,
    nominal: Math.round((totalNominal * e.days) / totalDays),
  }));

  const roundedSum = exact.reduce((s, e) => s + e.nominal, 0);
  let diff = Math.round(totalNominal) - roundedSum;
  if (diff > 0) {
    let maxIdx = 0;
    for (let i = 1; i < exact.length; i += 1) {
      if (exact[i].days > exact[maxIdx].days) maxIdx = i;
    }
    exact[maxIdx].nominal += diff;
  } else if (diff < 0) {
    const order = exact.map((_, idx) => idx).sort((a, b) => exact[b].nominal - exact[a].nominal);
    for (const idx of order) {
      if (diff === 0) break;
      const take = Math.min(exact[idx].nominal, -diff);
      exact[idx].nominal -= take;
      diff += take;
    }
  }

  return exact.map(({ projectHint, days, nominal }) => ({ projectHint, days, nominal }));
}

function parseSubItemDetail(rawSeg: string, rules: RealizationRule[]): SubItemDetail {
  const clean = normalizeLocalText(rawSeg);
  const leadRe = new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${UNIT_TOKENS})\\b\\s*(.+)$`, 'i');
  const mLead = clean.match(leadRe);
  if (mLead) {
    const qty = Number(mLead[1].replace(',', '.'));
    return {
      raw: clean,
      name: mLead[3].trim() || clean,
      quantity: Number.isFinite(qty) ? qty : null,
      unit: normalizeUnit(mLead[2], rules),
    };
  }

  const trailUnitRe = new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?)\\s*(${UNIT_TOKENS})(?:\\b(.*))?$`, 'i');
  const mTrail = clean.match(trailUnitRe);
  if (mTrail) {
    const qty = Number(mTrail[2].replace(',', '.'));
    const extra = (mTrail[4] ?? '').trim();
    const baseName = `${mTrail[1].trim()}${extra ? ` ${extra}` : ''}`.trim();
    return {
      raw: clean,
      name: baseName || clean,
      quantity: Number.isFinite(qty) ? qty : null,
      unit: normalizeUnit(mTrail[3], rules),
    };
  }

  const bareQty = clean.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)$/);
  if (bareQty && Number(bareQty[2]) <= 100 && !/[x"°]/i.test(bareQty[2])) {
    const qty = Number(bareQty[2].replace(',', '.'));
    return {
      raw: clean,
      name: bareQty[1].trim(),
      quantity: Number.isFinite(qty) ? qty : null,
      unit: 'pcs',
    };
  }

  return { raw: clean, name: clean, quantity: null, unit: null };
}

function stripTrailingProjectFromItem(body: string, matchedTexts: string[]): string {
  let out = body;
  for (const mt of matchedTexts) {
    const re = new RegExp(
      `\\s*(?:,|ke|untuk|di|buat|proyek|project|owner|rumah|tempat)?\\s*(?<![a-z0-9])${escapeRegex(mt)}(?![a-z0-9])\\s*$`,
      'i',
    );
    out = out.replace(re, '').trim();
  }
  return out.replace(/[,\s]+$/g, '').trim();
}

export function parseRealizationText(input: {
  rawText: string;
  projects: ProjectRefItem[];
  parties?: PartyDebtRef[];
  rules?: RealizationRule[];
  defaultDate?: string | null;
  defaultProjectName?: string | null;
  isVoiceTranscript?: boolean;
}): {
  rows: ParsedRealizationRow[];
  inheritedContextSummary: string[];
  blockedReason: string | null;
} {
  const danger = detectDangerousInstruction(input.rawText);
  if (danger) {
    return {
      rows: [],
      inheritedContextSummary: [],
      blockedReason: `Perintah ditolak demi keamanan: teks mengandung instruksi sensitif ("${danger}").`,
    };
  }

  const normalizedInput = input.isVoiceTranscript
    ? normalizeSpokenIndonesian(input.rawText)
    : input.rawText;

  const rules = input.rules ?? [];
  const parties = input.parties ?? [];
  const lines = String(normalizedInput ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let currentDate: string | null = input.defaultDate ?? null;
  let currentDateLabel: string | undefined;
  let blockProject: string | null = null;
  const rows: ParsedRealizationRow[] = [];
  const contextNotes = new Set<string>();

  const aliasBindings = buildProjectAliases(input.projects, rules);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNo = idx + 1;
    const rawLine = lines[idx];

    const cleanedHeader = normalizeLocalText(rawLine);
    const dMatch = cleanedHeader.match(DATE_HEADER_RE);
    if (dMatch) {
      const iso = toIsoDate(Number(dMatch[1]), Number(dMatch[2]), Number(dMatch[3]));
      if (iso) {
        currentDate = iso;
        currentDateLabel = rawLine;
        contextNotes.add(`Tanggal dari header: ${rawLine} (${iso})`);
        continue;
      }
    }

    if (HEADER_SECTION_RE.test(cleanedHeader)) {
      continue;
    }

const INDONESIAN_MONTH_MAP: Record<string, number> = {
  jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4,
  mei: 5, jun: 6, juni: 6, jul: 7, juli: 7, agu: 8, ags: 8, agustus: 8, aug: 8,
  sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, oct: 10,
  nov: 11, november: 11, nop: 11, des: 12, desember: 12, dec: 12,
};

function parseInlineHeaderDate(line: string, refYear: number): string | null {
  const numeric = line.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (numeric) {
    return toIsoDate(Number(numeric[1]), Number(numeric[2]), numeric[3] ? Number(numeric[3]) : refYear);
  }
  const monthNames = Object.keys(INDONESIAN_MONTH_MAP).join('|');
  const named = line.match(
    new RegExp(`\\b(\\d{1,2})\\s+(${monthNames})(?:\\s+(\\d{4}))?\\b`, 'i'),
  );
  if (named) {
    const mon = INDONESIAN_MONTH_MAP[named[2].toLowerCase()];
    if (mon) {
      return toIsoDate(Number(named[1]), mon, named[3] ? Number(named[3]) : refYear);
    }
  }
  return null;
}

    const pHeader = cleanedHeader.match(PROJECT_HEADER_RE);
    if (pHeader) {
      const hits = matchProjectNamesInText(pHeader[1], input.projects, rules);
      blockProject = hits[0]?.projectHint ?? pHeader[1].trim();
      const refYear = Number((input.defaultDate ?? '').slice(0, 4)) || new Date().getFullYear();
      const pHeaderDate = parseInlineHeaderDate(pHeader[1], refYear);
      if (pHeaderDate) {
        currentDate = pHeaderDate;
        currentDateLabel = rawLine;
        contextNotes.add(`Tanggal dari header: ${rawLine} (${pHeaderDate})`);
      }
      contextNotes.add(`Proyek dari header blok: ${blockProject}`);
      continue;
    }

    // Header blok bergaya bebas diakhiri titik dua tanpa nominal pada baris judul
    // (contoh: "catat realisasi proyek UJI-Rumah Karet tgl 14 des:" atau "Rekap UJI-Ruko Karet:")
    if (
      idx < lines.length - 1 &&
      /:\s*$/.test(cleanedHeader) &&
      !/(?:rp\.?\s*\d|\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)|\d{1,3}(?:\.\d{3})+)/i.test(cleanedHeader)
    ) {
      const headerBody = cleanedHeader.replace(/:\s*$/, '').trim();
      const refYear = Number((input.defaultDate ?? '').slice(0, 4)) || new Date().getFullYear();
      const headerDate = parseInlineHeaderDate(headerBody, refYear);
      if (headerDate) {
        currentDate = headerDate;
        currentDateLabel = rawLine;
        contextNotes.add(`Tanggal dari header: ${rawLine} (${headerDate})`);
      }
      const cleanedProjCandidate = headerBody
        .replace(/^(?:tolong\s+|coba\s+|bantu\s+)?(?:catat(?:kan)?|input|masukkan|rekap|laporan)?\s*(?:realisasi|pengeluaran|biaya|duit\s+keluar|uang\s+keluar)?\s*/i, '')
        .replace(/\b(?:tgl|tanggal)\s+\d{1,2}(?:[/-]\d{1,2}(?:[/-]\d{2,4})?|\s+[A-Za-z]+(?:\s+\d{4})?)?\b/gi, ' ')
        .replace(/\b\d{1,2}\s+(?:jan|feb|mar|apr|mei|jun|jul|agu|ags|sep|oct|okt|nov|nop|des)[a-z]*(?:\s+\d{4})?\b/gi, ' ')
        .replace(/\b(?:proyek|project|owner|klien|lokasi)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const projHits = matchProjectNamesInText(cleanedProjCandidate || headerBody, input.projects, rules);
      if (projHits.length > 0) {
        blockProject = projHits[0].projectHint;
        contextNotes.add(`Proyek dari header blok: ${blockProject}`);
      }
      if (headerDate || projHits.length > 0 || /\b(realisasi|pengeluaran|biaya|proyek|project|belanja|rekap)\b/i.test(headerBody)) {
        continue;
      }
    }

    const noBullet = rawLine.replace(/^[-–•*]\s+/, '').trim();
    if (!noBullet) continue;

    const { bodyWithoutParen, fundingPartyHint, ambiguousParenthetical, projectFromParen, parentheticalNote } =
      splitParenthetical(noBullet, input.projects, parties, rules);

    let nominalRaw = '';
    let nominal: number | null = null;
    let nominalAmbiguous = false;
    let restAfterNominal = bodyWithoutParen;

    const leadNominalMatch = bodyWithoutParen.match(
      /^(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)|\d+)\s+(.+)$/i,
    );
    if (leadNominalMatch) {
      nominalRaw = leadNominalMatch[1].trim();
      const parsedNom = parseIndonesianNominalToken(nominalRaw);
      nominal = parsedNom.value;
      nominalAmbiguous = parsedNom.ambiguous;
      restAfterNominal = leadNominalMatch[2].trim();
    } else {
      const stripVerb = bodyWithoutParen
        .replace(
          /^(?:tolong\s+|coba\s+|bantu\s+)?(?:catat(?:kan)?|input|masukkan|belanja|bayar)\s+(?:realisasi\s+|pengeluaran\s+|biaya\s+)?/i,
          '',
        )
        .replace(/^beli\s+/i, '')
        .trim();

      // Prioritaskan token nominal eksplisit (bertitik ribuan / bersufiks rb/jt/k / diawali Rp) agar tidak tertukar qty
      const explicitNom =
        stripVerb.match(
          /(?:^|\s)(?:rp\.?\s*)(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)|\d{4,})(?=\s|,|$)/i,
        ) ??
        stripVerb.match(
          /(?:^|\s)(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)|\d{5,})(?=\s|,|$)/i,
        );
      if (explicitNom) {
        nominalRaw = explicitNom[1].trim();
        const parsedNom = parseIndonesianNominalToken(nominalRaw);
        nominal = parsedNom.value;
        nominalAmbiguous = parsedNom.ambiguous;
        restAfterNominal = stripVerb.replace(explicitNom[0], ' ').replace(/\s+/g, ' ').trim();
      } else {
        restAfterNominal = stripVerb;
      }
    }

    const normalizedBody = normalizeLocalText(restAfterNominal);

    let splits: DayAllocationSplit[] = [];
    let itemOnlyBody = normalizedBody;
    let projectHint: string | null = null;
    let projectFromContext = false;

    if (nominal && nominal > 0) {
      const dayHits: Array<{ projectHint: string; days: number; index: number }> = [];

      if (aliasBindings.length > 0) {
        const aliasGroup = aliasBindings.map((x) => escapeRegex(x.alias)).join('|');
        const daySplitRe = new RegExp(
          `(\\d+(?:[.,]\\d+)?)\\s*(?:hari|hr)\\s+(?:di\\s+|proyek\\s+|untuk\\s+)?(${aliasGroup})(?![a-z0-9])`,
          'gi',
        );
        let dm: RegExpExecArray | null;
        while ((dm = daySplitRe.exec(normalizedBody)) !== null) {
          const days = Number(dm[1].replace(',', '.'));
          const matchedAlias = dm[2].toLowerCase();
          const binding = aliasBindings.find((b) => b.alias === matchedAlias);
          const hintVal = binding?.fromRule ? binding.canonicalName : dm[2].trim();
          if (Number.isFinite(days) && days > 0) {
            dayHits.push({ projectHint: hintVal, days, index: dm.index });
          }
        }
      }

      // Fallback universal bila user menyebut >= 2 nama proyek/owner baru yang belum terdaftar di DB
      if (dayHits.length < 2) {
        const genericHits: Array<{ projectHint: string; days: number; index: number }> = [];
        const genericDaySplitRe =
          /(\d+(?:[.,]\d+)?)\s*(?:hari|hr)\s+(?:di\s+|proyek\s+|untuk\s+)?([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .'-]{1,28}?)(?=\s*(?:,|dan\b|&|\d+(?:[.,]\d+)?\s*(?:hari|hr)\b|$))/gi;
        let gm: RegExpExecArray | null;
        while ((gm = genericDaySplitRe.exec(normalizedBody)) !== null) {
          const days = Number(gm[1].replace(',', '.'));
          const rawProj = gm[2].trim();
          if (Number.isFinite(days) && days > 0 && rawProj.length >= 2) {
            genericHits.push({ projectHint: rawProj, days, index: gm.index });
          }
        }
        if (genericHits.length >= 2) {
          dayHits.splice(0, dayHits.length, ...genericHits);
        }
      }

      const distinctProjects = new Set(dayHits.map((d) => d.projectHint.toLowerCase()));
      if (dayHits.length >= 2 && distinctProjects.size >= 2) {
        splits = allocateProportionalRupiah(nominal, dayHits);
        const firstIdx = dayHits[0].index;
        itemOnlyBody = normalizedBody.slice(0, firstIdx).replace(/[,\s]+$/g, '').trim() || normalizedBody;
      }
    }

    if (!splits.length) {
      const projHits = matchProjectNamesInText(normalizedBody, input.projects, rules);
      if (projHits.length > 0) {
        const lastHit = projHits[projHits.length - 1];
        projectHint = lastHit.projectHint;
        itemOnlyBody = stripTrailingProjectFromItem(
          normalizedBody,
          projHits.map((h) => h.matchedText),
        );
        // Jika proyek disebut di tengah kalimat (mis. "di proyek Verita"), bersihkan juga frasa preposisi proyeknya
        if (itemOnlyBody === normalizedBody) {
          const inlineProjRe = new RegExp(
            `\\b(?:di|ke|untuk|buat)?\\s*(?:proyek|project|owner|rumah)?\\s*${escapeRegex(lastHit.matchedText)}\\b`,
            'i',
          );
          itemOnlyBody = normalizedBody.replace(inlineProjRe, ' ').replace(/\s+/g, ' ').replace(/[,\s]+$/g, '').trim();
        }
      } else if (projectFromParen) {
        projectHint = projectFromParen;
      } else if (blockProject) {
        projectHint = blockProject;
        projectFromContext = true;
      } else if (input.defaultProjectName && !lines.some((l) => DATE_HEADER_RE.test(normalizeLocalText(l)))) {
        projectHint = input.defaultProjectName;
        projectFromContext = true;
      }
    }

    const segs = itemOnlyBody
      .split(/\s*,\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const subItems: SubItemDetail[] = segs.map((seg) => parseSubItemDetail(seg, rules));
    const singleDetail = subItems.length === 1 ? subItems[0] : null;
    const catInfo = classifyCategory(itemOnlyBody, rules);
    const sourceRowId = `src-${lineNo}-${stableTextHash(`${currentDate ?? 'nodate'}|${rawLine}`)}`;

    const parseWarnings: string[] = [];
    if (!currentDate) parseWarnings.push('tanpa_tanggal');
    if (nominal === null || nominal <= 0) parseWarnings.push('tanpa_nominal');
    if (nominalAmbiguous) parseWarnings.push('nominal_singkat_ambigu');
    if (ambiguousParenthetical) parseWarnings.push('keterangan_kurung_ambigu');
    if (!splits.length && !projectHint) parseWarnings.push('tanpa_proyek');

    rows.push({
      sourceRowId,
      lineNumber: lineNo,
      rawLine,
      date: currentDate,
      dateInherited: Boolean(currentDate && !DATE_HEADER_RE.test(cleanedHeader)),
      dateLabel: currentDateLabel,
      nominal,
      nominalAmbiguous,
      nominalRaw,
      item: itemOnlyBody || normalizedBody,
      normalizedItem: normalizeLocalText(itemOnlyBody || normalizedBody),
      subItems,
      quantity: singleDetail?.quantity ?? null,
      unit: singleDetail?.unit ?? null,
      projectHint,
      projectFromContext,
      splits,
      fundingPartyHint,
      ambiguousParenthetical,
      parentheticalNote,
      category: catInfo.category,
      categoryConfidence: catInfo.confidence,
      isSalarySensitive: catInfo.isSalarySensitive,
      parseWarnings,
    });
  }

  return {
    rows,
    inheritedContextSummary: [...contextNotes],
    blockedReason: null,
  };
}
