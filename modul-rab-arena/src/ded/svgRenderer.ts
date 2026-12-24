import { DED_LAYERS, type DedPrimitive, type DedSheet } from "./primitives";

export type DedScale = 50 | 75 | 100 | 125 | 150 | 200;
export interface SvgRenderOptions {
  theme?: "dark" | "mono";
  paper?: "A3" | "A4";
  scale?: DedScale;
}

const esc = (value: string): string => value
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const page = (paper: "A3" | "A4") => paper === "A3"
  ? { width: 420, height: 297 }
  : { width: 297, height: 210 };

const strokeWidth = (layer: string): number => {
  if (layer === "A-WALL" || layer === "S-FOUNDATION" || layer === "S-COLUMN" || layer === "S-BEAM") return 0.5;
  if (layer === "TITLEBLOCK" || layer === "A-OPENING" || layer === "E-LIGHTING" || layer === "E-POWER") return 0.25;
  return 0.13;
};

const colour = (layer: string, dark: boolean): string => {
  if (!dark) return "#000000";
  return ({
    "TITLEBLOCK": "#9DD9FF",
    "A-WALL": "#F4F7FA",
    "A-GRID": "#527487",
    "A-DIM": "#83C7E8",
    "A-OPENING": "#FFD27D",
    "E-LIGHTING": "#FFE58A",
    "E-POWER": "#FFB36B",
    "S-FOUNDATION": "#C98F6B",
    "S-COLUMN": "#FF8D8D",
    "S-BEAM": "#F0B27A",
    "S-REBAR-DETAIL": "#FFB2D8",
    "P-WATER-CLEAN": "#6BCBFF",
    "P-WATER-WASTE": "#9D9DFF",
    "B-AIRFLOW": "#75E0AE",
  } as Record<string, string>)[layer] ?? "#D6DEE5";
};

const point = (x: number, y: number): string => `${x.toFixed(3)},${y.toFixed(3)}`;

function renderPrimitive(item: DedPrimitive, dark: boolean, scale: number): string {
  const color = colour(item.layer, dark);
  const width = strokeWidth(item.layer);
  const common = `stroke="${color}" stroke-width="${width}" fill="none" vector-effect="non-scaling-stroke"`;
  const layer = `data-layer="${item.layer}"`;
  switch (item.kind) {
    case "line":
      return `<line ${layer} x1="${item.a.x}" y1="${item.a.y}" x2="${item.b.x}" y2="${item.b.y}" ${common}/>`;
    case "polyline":
      return `<polyline ${layer} points="${item.points.map((p) => point(p.x, p.y)).join(" ")}" ${common}/>`;
    case "circle":
      return `<circle ${layer} cx="${item.center.x}" cy="${item.center.y}" r="${item.radius}" ${common}/>`;
    case "arc": {
      const start = { x: item.center.x + Math.cos(item.startAngle) * item.radius, y: item.center.y + Math.sin(item.startAngle) * item.radius };
      const end = { x: item.center.x + Math.cos(item.endAngle) * item.radius, y: item.center.y + Math.sin(item.endAngle) * item.radius };
      return `<path ${layer} d="M ${start.x} ${start.y} A ${item.radius} ${item.radius} 0 0 1 ${end.x} ${end.y}" ${common}/>`;
    }
    case "hatch":
      return `<polygon ${layer} points="${item.boundary.map((p) => point(p.x, p.y)).join(" ")}" stroke="${color}" stroke-width="${width}" fill="${item.pattern === "SOLID" ? color : "url(#hatch)"}" opacity="0.35"/>`;
    case "text": {
      const label = item.text.startsWith("SKALA ") ? `SKALA 1:${scale} | UKUR DALAM METER` : item.text;
      const textHeightM = Math.max(item.height, (1.8 * scale) / 1000);
      return `<text ${layer} x="${item.at.x}" y="${item.at.y}" font-size="${textHeightM}" data-paper-height-mm="1.8" fill="${color}" text-anchor="${item.align === "center" ? "middle" : item.align === "right" ? "end" : "start"}" transform="rotate(${item.rotation ?? 0} ${item.at.x} ${item.at.y})">${esc(label)}</text>`;
    }
    case "dimension": {
      const vertical = item.orientation === "vertical";
      const x = vertical ? item.a.x + item.offset : (item.a.x + item.b.x) / 2;
      const y = vertical ? (item.a.y + item.b.y) / 2 : item.a.y + item.offset;
      const label = item.label ?? `${Math.hypot(item.b.x - item.a.x, item.b.y - item.a.y).toFixed(2)} m`;
      const dimensionHeightM = (1.8 * scale) / 1000;
      return `<line ${layer} x1="${item.a.x}" y1="${item.a.y}" x2="${item.b.x}" y2="${item.b.y}" stroke="${color}" stroke-width="0.13" vector-effect="non-scaling-stroke"/><text ${layer} x="${x}" y="${y}" font-size="${dimensionHeightM}" data-paper-height-mm="1.8" fill="${color}" text-anchor="middle">${esc(label)}</text>`;
    }
  }
}

function fittingScale(sheet: DedSheet, paper: "A3" | "A4"): DedScale {
  const { width, height } = page(paper);
  const usableWidth = width - 20;
  const usableHeight = height - 20;
  const candidates: DedScale[] = [50, 75, 100, 125, 150, 200];
  return candidates.find((candidate) => sheet.widthM * (1000 / candidate) <= usableWidth && sheet.heightM * (1000 / candidate) <= usableHeight) ?? 200;
}

export function renderSheetSvg(sheet: DedSheet, options: SvgRenderOptions = {}): string {
  const dark = options.theme === "dark";
  const paper = options.paper === "A4" ? "A4" : "A3";
  const { width, height } = page(paper);
  const scale = options.scale ?? fittingScale(sheet, paper);
  const modelScale = 1000 / scale;
  const contentWidth = sheet.widthM * modelScale;
  const contentHeight = sheet.heightM * modelScale;
  const offsetX = (width - contentWidth) / 2;
  const offsetY = (height - contentHeight) / 2;
  const body = sheet.primitives.map((item) => renderPrimitive(item, dark, scale)).join("");
  const background = dark ? "#0B1218" : "#FFFFFF";
  return `<svg xmlns="http://www.w3.org/2000/svg" data-paper="${paper}" data-scale="1:${scale}" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm" role="img" aria-label="${esc(sheet.id)} ${esc(sheet.title)}"><defs><pattern id="hatch" width="0.7" height="0.7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="0.7" stroke="${dark ? "#78909C" : "#000000"}" stroke-width="0.13"/></pattern></defs><rect width="${width}" height="${height}" fill="${background}"/><g transform="translate(${offsetX} ${offsetY}) scale(${modelScale})">${body}</g><style>@page{size:${paper} landscape;margin:0}text{font-family:Arial,sans-serif;dominant-baseline:middle}</style></svg>`;
}

export { DED_LAYERS };
