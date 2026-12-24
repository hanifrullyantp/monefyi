export type ConceptKind = 'kitchen' | 'wardrobe' | 'canopy' | 'fence' | 'house';
export type ConceptView = 'front' | 'plan';
export type ConceptSpec = {
  kind: ConceptKind;
  widthM?: number;
  depthM?: number;
  heightM?: number;
  rooms?: Array<{ name: string; widthM: number; depthM: number }>;
  bays?: number;
  gate?: boolean;
  posts?: number;
  title?: string;
};

const CANVAS = { width: 640, height: 420, pad: 52 };

function esc(value: string): string {
  return String(value).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c] ?? c);
}

function scale(spec: ConceptSpec) {
  const width = Math.max(1, spec.widthM ?? 3);
  const depth = Math.max(1, spec.depthM ?? 1.8);
  const usableW = CANVAS.width - CANVAS.pad * 2;
  const usableH = CANVAS.height - CANVAS.pad * 2 - 28;
  const factor = Math.min(usableW / width, usableH / depth);
  return { width, depth, factor, x: CANVAS.pad, y: CANVAS.pad + 8, w: width * factor, h: depth * factor };
}

function label(text: string, x: number, y: number, size = 14): string {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="sans-serif" font-size="${size}" fill="#193c34">${esc(text)}</text>`;
}

function dimension(text: string, x1: number, y1: number, x2: number, y2: number): string {
  return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#81998d" stroke-width="2" marker-start="url(#arrow)" marker-end="url(#arrow)"/>${label(text, (x1 + x2) / 2 - 22, (y1 + y2) / 2 - 5, 13)}`;
}

function cabinet(spec: ConceptSpec, view: ConceptView): string {
  const s = scale(spec);
  const isPlan = view === 'plan';
  const tiers = spec.kind === 'wardrobe' ? 1 : /dua|double/i.test(spec.title ?? '') ? 2 : 1;
  const body = isPlan
    ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/><path d="M${s.x + s.w * .58} ${s.y}V${s.y + s.h}"/><path d="M${s.x} ${s.y + s.h * .55}H${s.x + s.w}"/>`
    : `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h * .72}"/><path d="M${s.x + s.w * .33} ${s.y}V${s.y + s.h * .72}M${s.x + s.w * .66} ${s.y}V${s.y + s.h * .72}"/>${tiers === 2 ? `<path d="M${s.x} ${s.y + s.h * .28}H${s.x + s.w}"/>` : ''}<rect x="${s.x + s.w * .12}" y="${s.y + s.h * .72}" width="${s.w * .76}" height="${s.h * .12}"/>`;
  return `${body}${dimension(`${s.width} m`, s.x, s.y + s.h + 32, s.x + s.w, s.y + s.h + 32)}${dimension(`${s.depth} m`, s.x - 28, s.y, s.x - 28, s.y + s.h)}`;
}

function canopy(spec: ConceptSpec, view: ConceptView): string {
  const s = scale(spec);
  const posts = Math.max(2, spec.posts ?? 4);
  const lines = Array.from({ length: posts }, (_, i) => {
    const x = s.x + (s.w * i) / (posts - 1);
    return `<path d="M${x} ${s.y}V${s.y + s.h}" stroke-width="5"/>`;
  }).join('');
  const roof = view === 'front' ? `<path d="M${s.x} ${s.y + 10}L${s.x + s.w} ${s.y - 10}" stroke-width="7"/>${lines}` : `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"/>${lines}`;
  return `${roof}${dimension(`${s.width} m`, s.x, s.y + s.h + 32, s.x + s.w, s.y + s.h + 32)}${dimension(`${s.depth} m`, s.x - 28, s.y, s.x - 28, s.y + s.h)}`;
}

function fence(spec: ConceptSpec): string {
  const s = scale(spec);
  const bays = Math.max(1, spec.bays ?? 4);
  const gateWidth = spec.gate ? s.w / bays : 0;
  const posts = Array.from({ length: bays + 1 }, (_, i) => `<path d="M${s.x + (s.w * i) / bays} ${s.y}V${s.y + s.h}" stroke-width="5"/>`).join('');
  const gate = spec.gate ? `<path d="M${s.x + s.w / 2 - gateWidth / 2} ${s.y + s.h}V${s.y + s.h * .35}H${s.x + s.w / 2 + gateWidth / 2}V${s.y + s.h}" stroke="#b47635" stroke-width="5"/>` : '';
  return `<rect x="${s.x}" y="${s.y + s.h * .35}" width="${s.w}" height="${s.h * .65}"/>${posts}${gate}${dimension(`${s.width} m · ${bays} bay`, s.x, s.y + s.h + 32, s.x + s.w, s.y + s.h)}`;
}

function house(spec: ConceptSpec): string {
  const s = scale(spec);
  const rooms = spec.rooms?.length ? spec.rooms : [{ name: 'Ruang tamu', widthM: 3, depthM: 3 }, { name: 'Kamar', widthM: 3, depthM: 3 }];
  const total = rooms.reduce((sum, room) => sum + room.widthM, 0) || 1;
  let x = s.x;
  const roomSvg = rooms.map(room => {
    const w = s.w * room.widthM / total;
    const output = `<rect x="${x}" y="${s.y}" width="${w}" height="${s.h}"/>${label(`${room.name} ${room.widthM}×${room.depthM}m`, x + 8, s.y + 24, 12)}`;
    x += w;
    return output;
  }).join('');
  return roomSvg + dimension(`${spec.widthM ?? 6} m`, s.x, s.y + s.h + 32, s.x + s.w, s.y + s.h) + dimension(`${spec.depthM ?? 8} m`, s.x - 28, s.y, s.x - 28, s.y + s.h);
}

export function buildConceptSvg(spec: ConceptSpec, view: ConceptView = 'front'): string {
  const title = esc(spec.title ?? `${spec.kind} concept`);
  const drawing = spec.kind === 'canopy' ? canopy(spec, view) : spec.kind === 'fence' ? fence(spec) : spec.kind === 'house' ? house(spec) : cabinet(spec, view);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS.width} ${CANVAS.height}" role="img" aria-label="Konsep ${title}"><defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0 0L6 3L0 6z" fill="#81998d"/></marker></defs><rect width="100%" height="100%" rx="20" fill="#f3f5ef"/><g fill="none" stroke="#183e34" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${drawing}</g>${label(title, CANVAS.pad, CANVAS.height - 18, 15)}</svg>`;
}
