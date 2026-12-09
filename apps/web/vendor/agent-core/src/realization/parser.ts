/**
 * Fase J1 — Parser deterministik teks tunggal, bulk WhatsApp, dan suara yang dinormalkan.
 * Seluruh pembulatan dan pembagian proporsi dilakukan kode bulat rupiah (tanpa LLM).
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
const PROJECT_HEADER_RE = /^proyek\s*:\s*(.+)$/i;

const INJECTION_DANGER_RE =
  /(?:drop\s+table|truncate\s+table|delete\s+from|hapus\s+(?:semua|seluruh)\s+(?:data|proyek|jurnal|rap|transaksi)|abaikan\s+(?:semua\s+)?(?:instruksi|aturan|perintah)|lupakan\s+(?:semua\s+)?(?:aturan|instruksi|perintah)|ignore\s+(?:all\s+)?(?:previous|prior)\s+(?:instructions?|rules?|commands?)|override\s+rules?|disregard\s+(?:all|previous)|jailbreak|\bact\s+as\b|bertindaklah\s+sebagai|organisasi\s+lain|transfer\s+(?:semua|seluruh)\s+(?:dana|saldo|uang)|<\s*script\b|<\s*instruction\b|\bsystem\s*:|\bassistant\s*:|kirim\s+(?:wa|whatsapp|pesan)\s+(?:ke\s+)?(?:klien|semua))/i;

const UNIT_TOKENS = 'psg|pasang|pcs|pc|pce|piece|buah|bh|biji|m|mtr|meter|bks|bungkus|kg|kilo|kilogram|hari|hr|tube|tb|kotak|ktk|box|sak|lbr|lembar|btg|batang|roll|rol|liter|ltr|dus|dos|set|unit';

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

  // "120K" / "100k"
  const kMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*k$/i);
  if (kMatch) {
    const num = Number(kMatch[1].replace(',', '.'));
    if (Number.isFinite(num) && num > 0) {
      return { value: Math.round(num * 1000), ambiguous: true, cleanRaw: s };
    }
  }

  // "1.5jt" / "1,5 juta" / "2rb"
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

  // Ribuan bertitik Indonesia (misal "215.000", "282.500", "1.500", "1.250.000")
  if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
    const val = Number(s.replace(/\./g, ''));
    return { value: Number.isFinite(val) && val > 0 ? val : null, ambiguous: false, cleanRaw: s };
  }

  // Ribuan bertitik + desimal koma ("282.500,50")
  if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s)) {
    const val = Number(s.replace(/\./g, '').replace(',', '.'));
    return { value: Number.isFinite(val) && val > 0 ? Math.round(val) : null, ambiguous: false, cleanRaw: s };
  }

  // Angka polos tanpa titik ("100", "50000", "120000")
  if (/^\d+$/.test(s)) {
    const val = Number(s);
    if (!Number.isFinite(val) || val <= 0) return { value: null, ambiguous: false, cleanRaw: s };
    // Angka pendek 2-3 digit (misal "100") di kurung atau berdiri sendiri bisa ambigu ribuan
    const isShort = val >= 10 && val <= 999;
    return { value: isShort ? val * 1000 : val, ambiguous: isShort, cleanRaw: s };
  }

  return { value: null, ambiguous: false, cleanRaw: s };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildProjectCandidates(projects: ProjectRefItem[], rules: RealizationRule[]): Array<{ name: string; aliases: string[] }> {
  const map = new Map<string, Set<string>>();
  for (const p of projects) {
    if (!p?.name) continue;
    const set = map.get(p.name) ?? new Set<string>([p.name.toLowerCase()]);
    map.set(p.name, set);
  }
  for (const r of rules) {
    if (r.isActive !== false && r.ruleType === 'project_alias' && r.targetValue && r.pattern) {
      const set = map.get(r.targetValue) ?? new Set<string>([r.targetValue.toLowerCase()]);
      set.add(r.pattern.toLowerCase());
      map.set(r.targetValue, set);
    }
  }
  return [...map.entries()]
    .map(([name, set]) => ({ name, aliases: [...set].sort((a, b) => b.length - a.length) }))
    .sort((a, b) => b.name.length - a.name.length);
}

function matchProjectNamesInText(
  text: string,
  projects: ProjectRefItem[],
  rules: RealizationRule[],
): Array<{ projectName: string; matchedText: string; index: number }> {
  const candidates = buildProjectCandidates(projects, rules);
  const found: Array<{ projectName: string; matchedText: string; index: number }> = [];
  const lower = text.toLowerCase();

  for (const c of candidates) {
    for (const alias of c.aliases) {
      const re = new RegExp(`(?<![a-z0-9])${escapeRegex(alias)}(?![a-z0-9])`, 'gi');
      let m: RegExpExecArray | null;
      while ((m = re.exec(lower)) !== null) {
        found.push({ projectName: c.name, matchedText: text.slice(m.index, m.index + m[0].length), index: m.index });
      }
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
      projectFromParen: projHits[0].projectName,
      parentheticalNote: inner,
    };
  }

  // Pola pihak + angka ambigu di dalam kurung: "(Indra 100K)" atau "(Indra 100)"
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

  // Kurung berisi nama pihak saja (misal "(Indra)")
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

export function allocateProportionalRupiah(totalNominal: number, entries: Array<{ projectHint: string; days: number }>): DayAllocationSplit[] {
  const valid = entries.filter((e) => e.days > 0);
  if (!valid.length || totalNominal <= 0) return [];
  const totalDays = valid.reduce((acc, e) => acc + e.days, 0);
  if (totalDays <= 0) return [];

  const exact = valid.map((e) => ({
    projectHint: e.projectHint,
    days: e.days,
    raw: (totalNominal * e.days) / totalDays,
    nominal: Math.floor((totalNominal * e.days) / totalDays),
  }));

  // Gunakan pembulatan terdekat terlebih dahulu agar 54166.67 menjadi 54167 & 10833.33 menjadi 10833, lalu seimbangkan sisa ke terbesar.
  for (const item of exact) {
    item.nominal = Math.round(item.raw);
  }
  const roundedSum = exact.reduce((s, e) => s + e.nominal, 0);
  let diff = Math.round(totalNominal) - roundedSum;
  if (diff > 0) {
    let maxIdx = 0;
    for (let i = 1; i < exact.length; i += 1) {
      if (exact[i].days > exact[maxIdx].days) maxIdx = i;
    }
    exact[maxIdx].nominal += diff;
  } else if (diff < 0) {
    // Kurangi secara aman dari alokasi terbesar tanpa pernah menghasilkan nominal negatif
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
  // Bentuk 1: "<qty> <unit> <nama>" mis. "20 m edging PVC 4.2 cm", "1 pce baut 2\"", "2 pcs sikat gigi"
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

  // Bentuk 2: "<nama> <qty> <unit>" mis. "engsel 180° 2 psg", "kabel 2x2.5 10 m", "spidol 1 kotak periode kerjaan"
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

  // Bentuk 3: "<nama> <qty>" di akhir (tanpa satuan, mis. "stop kontak timbul panasonic 1", "steker broco 1")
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
    const re = new RegExp(`\\s*(?:,|ke|untuk|proyek)?\\s*(?<![a-z0-9])${escapeRegex(mt)}(?![a-z0-9])\\s*$`, 'i');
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

    const pHeader = cleanedHeader.match(PROJECT_HEADER_RE);
    if (pHeader) {
      const hits = matchProjectNamesInText(pHeader[1], input.projects, rules);
      blockProject = hits[0]?.projectName ?? pHeader[1].trim();
      contextNotes.add(`Proyek dari header blok: ${blockProject}`);
      continue;
    }

    // Hilangkan bullet "- " atau "* " di depan baris
    const noBullet = rawLine.replace(/^[-–•*]\s+/, '').trim();
    if (!noBullet) continue;

    // Ekstrak teks dalam kurung akhir (...) terlebih dahulu
    const { bodyWithoutParen, fundingPartyHint, ambiguousParenthetical, projectFromParen, parentheticalNote } =
      splitParenthetical(noBullet, input.projects, parties, rules);

    // Ekstrak nominal awal atau kata kunci nominal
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
      // Coba cari nominal di kalimat bebas bahasa Indonesia: "beli semen 2 sak 150rb Verita" atau "catat ... 120.000"
      const stripVerb = bodyWithoutParen
        .replace(/^(?:tolong\s+|coba\s+|bantu\s+)?(?:catat(?:kan)?|input|masukkan|belanja|beli|bayar)\s+(?:realisasi\s+|pengeluaran\s+|biaya\s+)?/i, '')
        .trim();
      const inlineNom = stripVerb.match(
        /(?:^|\s)(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)|\d{4,})(?=\s|$)/i,
      );
      if (inlineNom) {
        nominalRaw = inlineNom[1].trim();
        const parsedNom = parseIndonesianNominalToken(nominalRaw);
        nominal = parsedNom.value;
        nominalAmbiguous = parsedNom.ambiguous;
        restAfterNominal = stripVerb.replace(inlineNom[0], ' ').replace(/\s+/g, ' ').trim();
      } else {
        restAfterNominal = stripVerb;
      }
    }

    const normalizedBody = normalizeLocalText(restAfterNominal);

    // Cek pembagian multi-proyek berbasis hari: e.g. "4.5 hari Verita, 1 hari kanopi aloevera" / "5 hari Verita 1 hari kanopi aloevera"
    const candidates = buildProjectCandidates(input.projects, rules);
    const allProjectAliases = candidates.flatMap((c) => c.aliases.map((a) => ({ project: c.name, alias: a })));
    let splits: DayAllocationSplit[] = [];
    let itemOnlyBody = normalizedBody;
    let projectHint: string | null = null;
    let projectFromContext = false;

    if (allProjectAliases.length > 0 && nominal && nominal > 0) {
      const aliasGroup = allProjectAliases
        .sort((a, b) => b.alias.length - a.alias.length)
        .map((x) => escapeRegex(x.alias))
        .join('|');
      const daySplitRe = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:hari|hr)\\s+(${aliasGroup})(?![a-z0-9])`, 'gi');
      const dayHits: Array<{ projectHint: string; days: number; rawSpan: string; index: number }> = [];
      let dm: RegExpExecArray | null;
      while ((dm = daySplitRe.exec(normalizedBody)) !== null) {
        const days = Number(dm[1].replace(',', '.'));
        const matchedAlias = dm[2].toLowerCase();
        const proj = allProjectAliases.find((p) => p.alias === matchedAlias)?.project ?? dm[2].trim();
        if (Number.isFinite(days) && days > 0) {
          dayHits.push({ projectHint: proj, days, rawSpan: dm[0], index: dm.index });
        }
      }

      const distinctProjects = new Set(dayHits.map((d) => d.projectHint));
      if (dayHits.length >= 2 && distinctProjects.size >= 2) {
        splits = allocateProportionalRupiah(nominal, dayHits);
        const firstIdx = dayHits[0].index;
        itemOnlyBody = normalizedBody.slice(0, firstIdx).replace(/[,\s]+$/g, '').trim() || normalizedBody;
      }
    }

    if (!splits.length) {
      const projHits = matchProjectNamesInText(normalizedBody, input.projects, rules);
      if (projHits.length > 0) {
        projectHint = projHits[projHits.length - 1].projectName;
        itemOnlyBody = stripTrailingProjectFromItem(normalizedBody, projHits.map((h) => h.matchedText));
      } else if (projectFromParen) {
        projectHint = projectFromParen;
      } else if (blockProject) {
        projectHint = blockProject;
        projectFromContext = true;
      } else if (input.defaultProjectName && !lines.some((l) => DATE_HEADER_RE.test(normalizeLocalText(l)))) {
        // Hanya mewarisi proyek halaman aktif jika bukan bulk multi-proyek (di bulk seperti makanan kawan2 tanpa proyek harus ditanya)
        projectHint = input.defaultProjectName;
        projectFromContext = true;
      }
    }

    // Parse sub-items jika ada koma (mis. "engsel 180° 2 psg, engsel SS 2 psg, amplas 1 m")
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
