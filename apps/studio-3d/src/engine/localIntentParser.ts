import { COLOR_PRESETS } from '../lib/constants';
import type { MaterialZone } from '../lib/materialZones';
import { ACP_CATALOG_COLORS } from '../lib/acpCatalogPresets';

export type LocalIntent =
  | { kind: 'doubleStack'; enabled: boolean }
  | { kind: 'upperHeight' | 'backsplashHeight'; mm: number }
  | { kind: 'materialZone'; zone: MaterialZone; color: string }
  | { kind: 'selectedDoorColor'; color: string };

// 6 warna resmi ACP Doff (katalog ACP Doff) — dicek lebih dulu agar "asphalt doff",
// "dark champagne", "silver doff", dll. tidak ketiban entri generik di bawah.
const ACP_DOFF_COLOR_MAP = [
  { keys: ['asphalt doff', 'asphalt', 'matte charcoal'], hex: ACP_CATALOG_COLORS.asphalt.hex, name: 'Asphalt Doff' },
  { keys: ['dark champagne doff', 'dark champagne', 'champagne doff', 'matte bronze'], hex: ACP_CATALOG_COLORS.dark_champagne.hex, name: 'Dark Champagne Doff' },
  { keys: ['silver doff', 'matte silver'], hex: ACP_CATALOG_COLORS.silver.hex, name: 'Silver Doff' },
  { keys: ['white doff', 'putih doff', 'matte white', 'matte pure white'], hex: ACP_CATALOG_COLORS.white_doff.hex, name: 'White Doff' },
  { keys: ['light wood doff', 'light wood', 'kayu terang doff', 'matte oak', 'matte natural oak'], hex: ACP_CATALOG_COLORS.light_wood.hex, name: 'Light Wood Doff' },
  { keys: ['dark wood doff', 'dark wood', 'kayu gelap doff', 'matte walnut'], hex: ACP_CATALOG_COLORS.dark_wood.hex, name: 'Dark Wood Doff' },
];

const COLOR_MAP = [
  ...ACP_DOFF_COLOR_MAP,
  { keys: ['putih', 'white', 'ivory', 'alabaster', 'susu'], hex: '#F5F2EB', name: 'Putih Hangat (Warm White)' },
  { keys: ['hitam', 'black', 'charcoal', 'arang', 'matte black', 'gelap'], hex: '#23262A', name: 'Charcoal Black' },
  { keys: ['kayu muda', 'kayu muda oak', 'oak', 'natural oak', 'jati muda', 'maple', 'ash'], hex: '#C9A97A', name: 'Natural Oak' },
  { keys: ['walnut', 'kayu tua', 'coklat tua', 'cokelat tua', 'jati tua', 'teak'], hex: '#6E4B32', name: 'Dark Walnut' },
  { keys: ['coklat', 'cokelat', 'wood', 'kayu'], hex: '#A97C50', name: 'Warm Teak Wood' },
  { keys: ['hijau', 'sage', 'green', 'mint', 'olive'], hex: '#7A8F7A', name: 'Sage Green' },
  { keys: ['biru', 'navy', 'blue', 'midnight'], hex: '#2B3A4A', name: 'Navy Blue' },
  { keys: ['abu', 'grey', 'gray', 'silver', 'beton', 'concrete'], hex: '#8A8F96', name: 'Cool Grey' },
  { keys: ['krem', 'cream', 'beige', 'sand', 'mocca', 'moka', 'latte'], hex: '#DDD3C2', name: 'Cream Sand' },
  { keys: ['emas', 'gold', 'brass', 'kuningan', 'champagne'], hex: '#C5A059', name: 'Brushed Gold' },
  { keys: ['merah', 'terracotta', 'maroon', 'burgundy'], hex: '#8C3B32', name: 'Terracotta' },
  ...COLOR_PRESETS.map((p) => ({ keys: [p.name.toLowerCase()], hex: p.hex, name: p.name })),
];

// Legacy consumers look for a color inside their command; zone payloads must be an exact color.
export function findColor(text: string, exact = false): { hex: string; name: string } | null {
  const hex = text.match(exact ? /^#[0-9a-f]{6}$/i : /#[0-9a-f]{6}\b/i)?.[0].toUpperCase();
  if (hex) return { hex, name: hex };
  const lower = text.toLowerCase();
  return COLOR_MAP.find((c) => c.keys.some((key) => exact ? lower === key : lower.includes(key))) ?? null;
}

const UPPER = '(?:(?:kabinet|lemari) atas|wall cabinet)';
const BACKSPLASH = '(?:backsplash|vägg|dinding tengah|gap atas)';
const HEIGHT = new RegExp(`^(?:tinggi (${UPPER}|${BACKSPLASH})|(${UPPER}|${BACKSPLASH})(?: tinggi)?) (?:jadi |menjadi |ke )?(\\d+(?:[.,]\\d+)?)\\s*(mm|cm|m|meter)$`);
const STACK = new RegExp(`^(?:${UPPER} (?:jadi |menjadi )?)?(?:(jangan|tanpa|matikan|nonaktifkan|off) )?(?:${UPPER} )?(double\\s*stack(?: (?:2|dua) tingkat)?|(?:2|dua|1|satu)\\s*(?:susun|tier|tingkat))(?: ${UPPER})?( off)?$`);
const ZONE_SUBJECTS: readonly [RegExp, MaterialZone][] = [
  [/^(?:carcass|karkas|bodi(?: kabinet)?|body(?: kabinet)?)\b/, 'carcass'],
  [/^(?:countertop|top\s*table|meja dapur)\b/, 'countertop'],
  [new RegExp(`^${BACKSPLASH}(?= |$)`), 'backsplash'],
  [/^(?:toe[ _-]?kick|plinth|plint|lis bawah)\b/, 'toe_kick'],
];
const COMMAND_PREFIX = /^(?:tolong )?(?:(?:ubah|ganti|atur|set|buat|jadikan|cat|aktifkan) )?/;
const DOOR_SUBJECT = /^(?:(?:semua|seluruh) )?(?:pintu(?: (?:kabinet|lemari))?|kabinet|lemari|dapur)\b/;
const COLOR_MARKER = /^(?:(?:warna|berwarna) +)?(?:(?:jadi|menjadi|ke) +)?/;

export function splitLocalClauses(text: string): string[] {
  // The comma in 0,8 m (and point in 0.8 m) belongs to the measurement.
  return text.split(/(?<!\d)[,.]|[,.](?!\d)|[;!?\n]+|\s+(?:dan|sedangkan|lalu)\s+/i).map((part) => part.trim()).filter(Boolean);
}

export function parseLocalIntents(text: string): { intents: LocalIntent[]; unparsed: string[] } {
  const intents: LocalIntent[] = [];
  const unparsed: string[] = [];
  let previousSubject: 'door' | MaterialZone | undefined;

  for (const raw of splitLocalClauses(text)) {
    const clause = raw.toLowerCase().replace(/\s+/g, ' ').replace(COMMAND_PREFIX, '');
    const height = clause.match(HEIGHT);
    if (height) {
      const upper = new RegExp(`^${UPPER}$`).test(height[1] ?? height[2]);
      const mm = Math.round(Number(height[3].replace(',', '.')) * (height[4] === 'mm' ? 1 : height[4] === 'cm' ? 10 : 1000));
      if (mm >= (upper ? 300 : 150) && mm <= (upper ? 3200 : 900)) {
        intents.push({ kind: upper ? 'upperHeight' : 'backsplashHeight', mm });
      } else unparsed.push(raw);
      previousSubject = undefined;
      continue;
    }

    const stack = clause.match(STACK);
    if (stack) {
      intents.push({ kind: 'doubleStack', enabled: !stack[1] && !stack[3] && !/^(?:1|satu)/.test(stack[2]) });
      previousSubject = undefined;
      continue;
    }

    let subject: 'door' | MaterialZone | undefined;
    let value = clause.replace(/^(?:warna|berwarna) (?=\S)/, '');
    const door = value.match(DOOR_SUBJECT)?.[0];
    if (door) {
      subject = 'door';
      value = value.slice(door.length).trim();
    } else {
      for (const [pattern, zone] of ZONE_SUBJECTS) {
        const match = value.match(pattern)?.[0];
        if (!match) continue;
        subject = zone;
        value = value.slice(match.length).trim();
        break;
      }
    }
    subject ??= previousSubject;
    if (!subject && /^(?:warna|cat|ganti ke|ubah ke|jadikan)\b/i.test(raw)) subject = 'door';

    const side = subject === 'door' ? value.match(/^(atas|bawah|terpilih|selected|ini saja)(?= |$)/)?.[0] : undefined;
    if (side) value = value.slice(side.length).trim().replace(/^saja /, '');
    const color = findColor(value.replace(COLOR_MARKER, ''), true)?.hex;
    if (!subject || !color) {
      unparsed.push(raw);
      previousSubject = undefined;
    } else {
      previousSubject = subject;
      if (subject !== 'door') intents.push({ kind: 'materialZone', zone: subject, color });
      else if (side && side !== 'atas' && side !== 'bawah') intents.push({ kind: 'selectedDoorColor', color });
      else {
        if (side !== 'bawah') intents.push({ kind: 'materialZone', zone: 'upper_door', color });
        if (side !== 'atas') intents.push({ kind: 'materialZone', zone: 'lower_door', color });
      }
    }
  }
  return { intents, unparsed };
}
