// SketchUp-style VCB (Value Control Box) parser.
// Accepts meters ("3.03, 0.65, 3.0"), mixed separators ("3.2 x 0.6"),
// millimeters with unit suffix ("3200x600x2800mm"), centimeters ("240cm"),
// and standalone single values ("2.4" → meters, "2400" w/o suffix treated as
// ambiguous and clamped to meters like SketchUp does with model units).

export interface VcbDims {
  wMm: number;
  hMm: number | null;
  dMm: number | null;
}

function parseToken(raw: string): number | null {
  const t = raw.trim().toLowerCase().replace(/,/g, '.');
  const m = t.match(/^(-?\d+(?:\.\d+)?)\s*(mm|cm|m|dm)?$/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (!Number.isFinite(v)) return null;
  const unit = m[2] ?? 'm';
  const f = unit === 'mm' ? 1 : unit === 'cm' ? 10 : unit === 'dm' ? 100 : 1000;
  return v * f;
}

/**
 * Parse a VCB dimension string into width/height/depth in millimeters.
 * - 1 value  → width only (h/d unchanged by caller)
 * - 2 values → width × depth (height unchanged by caller)
 * - 3 values → width × height × depth
 * Returns null when the string has no parseable numbers.
 */
export function parseVcbDimensionInput(raw: string): VcbDims | null {
  if (!raw) return null;
  const tokens = raw.split(/[\s,x××]+/i).filter(Boolean);
  // A shared trailing unit ("3200x600x2800mm") applies to every unitless token.
  const shared = tokens[tokens.length - 1]?.match(/^-?\d+(?:\.\d+)?(mm|cm|m|dm)$/i)?.[1] ?? null;
  const nums = tokens.map((t) => (shared && /^-?\d+(?:\.\d+)?$/.test(t) ? parseToken(t + shared) : parseToken(t)));
  if (nums.some((n) => n === null)) return null;
  const vals = nums as number[];
  if (vals.length === 0) return null;
  const [w, h, d] = vals;
  return { wMm: w, hMm: vals.length >= 2 ? (h ?? null) : null, dMm: vals.length >= 3 ? d : null };
}

/** Format dims (mm) as a compact VCB string in meters. */
export function formatVcbMeters(wMm: number, hMm: number, dMm: number): string {
  const f = (mm: number) => (mm / 1000).toFixed(2).replace(/\.?0+$/, '');
  return `${f(wMm)}, ${f(hMm)}, ${f(dMm)}`;
}
