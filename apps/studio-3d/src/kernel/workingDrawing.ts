import { boundingBox, cross3, dot3, meshVolume, normalize3, sub3, triangleCount, type TriMesh, type Vec3 } from "./mesh";
import type { CompiledSceneV2 } from "./scene";
import { clipMeshByPlane, sliceMeshByPlane, type SectionAxis } from "./section";

export type WorkingDrawingView = "denah" | "tampak" | "potongan";

export interface DrawingOptions {
  view: WorkingDrawingView;
  /** denah: tinggi bidang potong horizontal (m), default 1.2 m. */
  cutHeight?: number;
  /** tampak: arah pandang, default "depan" (dari -Z). */
  direction?: "depan" | "samping";
  /** potongan: sumbu bidang potong, default "x". */
  axis?: SectionAxis;
  /** potongan: posisi bidang potong (m), default 0. */
  position?: number;
}

export interface DrawingLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: "cut" | "outline";
}

export interface WorkingDrawing {
  view: WorkingDrawingView;
  title: string;
  widthM: number;
  heightM: number;
  lines: DrawingLine[];
  svg: string;
}

export type WorkingDrawingFormat = "svg" | "dxf";

function featureEdges(mesh: TriMesh): Array<[Vec3, Vec3]> {
  const p = mesh.positions;
  const vertex = (i: number): Vec3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  const keyOf = (v: Vec3) => `${Math.round(v[0] * 1e4)}|${Math.round(v[1] * 1e4)}|${Math.round(v[2] * 1e4)}`;
  const edgeNormals = new Map<string, Vec3[]>();
  const edgeEnds = new Map<string, [Vec3, Vec3]>();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const tri = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]];
    const a0 = vertex(tri[0]);
    const b0 = vertex(tri[1]);
    const c0 = vertex(tri[2]);
    const n = normalize3(cross3(sub3(b0, a0), sub3(c0, a0)));
    for (let e = 0; e < 3; e++) {
      const a = vertex(tri[e]);
      const b = vertex(tri[(e + 1) % 3]);
      const ka = keyOf(a);
      const kb = keyOf(b);
      if (ka === kb) continue;
      const key = ka < kb ? `${ka}>${kb}` : `${kb}>${ka}`;
      const list = edgeNormals.get(key) ?? [];
      list.push(n);
      edgeNormals.set(key, list);
      if (!edgeEnds.has(key)) edgeEnds.set(key, [a, b]);
    }
  }
  const out: Array<[Vec3, Vec3]> = [];
  for (const [key, normals] of edgeNormals) {
    if (normals.length === 1 || dot3(normals[0], normals[1]) < 0.999) {
      out.push(edgeEnds.get(key)!);
    }
  }
  return out;
}

type Projector = (v: Vec3) => [number, number];

function projectorFor(opts: DrawingOptions): Projector {
  if (opts.view === "denah") return (v) => [v[0], -v[2]];
  if (opts.view === "tampak") {
    return opts.direction === "samping" ? (v) => [v[2], v[1]] : (v) => [v[0], v[1]];
  }
  const axis = opts.axis ?? "x";
  if (axis === "x") return (v) => [v[2], v[1]];
  if (axis === "z") return (v) => [v[0], v[1]];
  return (v) => [v[0], -v[2]];
}

function lineKey(a: [number, number], b: [number, number]): string {
  const ka = `${Math.round(a[0] * 1e3)}|${Math.round(a[1] * 1e3)}`;
  const kb = `${Math.round(b[0] * 1e3)}|${Math.round(b[1] * 1e3)}`;
  return ka < kb ? `${ka}~${kb}` : `${kb}~${ka}`;
}

function buildLines(compiled: CompiledSceneV2, opts: DrawingOptions): DrawingLine[] {
  const project = projectorFor(opts);
  const seen = new Set<string>();
  const lines: DrawingLine[] = [];
  const add = (a: [number, number], b: [number, number], kind: DrawingLine["kind"]) => {
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) return;
    const key = `${kind}:${lineKey(a, b)}`;
    if (seen.has(key)) return;
    seen.add(key);
    lines.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], kind });
  };

  if (opts.view === "denah") {
    const cutHeight = opts.cutHeight ?? 1.2;
    const clipped = clipMeshByPlane(compiled.combined, "y", cutHeight);
    for (const [a, b] of featureEdges(clipped)) {
      // tepi di bidang potong sudah diwakili garis potong (sliceMeshByPlane)
      if (Math.abs(a[1] - cutHeight) < 1e-6 && Math.abs(b[1] - cutHeight) < 1e-6) continue;
      add(project(a), project(b), "outline");
    }
    for (const [a, b] of sliceMeshByPlane(compiled.combined, "y", cutHeight)) add(project(a), project(b), "cut");
  } else if (opts.view === "tampak") {
    for (const [a, b] of featureEdges(compiled.combined)) add(project(a), project(b), "outline");
  } else {
    const axis = opts.axis ?? "x";
    const position = opts.position ?? 0;
    for (const [a, b] of sliceMeshByPlane(compiled.combined, axis, position)) add(project(a), project(b), "cut");
  }
  return lines;
}

export interface SvgOptions {
  pxPerM?: number;
  margin?: number;
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Render gambar kerja menjadi SVG 2D berskala dengan garis potong tebal & garis tampak tipis. */
export function workingDrawingToSvg(
  drawing: Pick<WorkingDrawing, "title" | "widthM" | "heightM" | "lines">,
  opts: SvgOptions = {},
): string {
  const scale = opts.pxPerM ?? 60;
  const margin = opts.margin ?? 36;
  const drawW = Math.max(drawing.widthM * scale, 1);
  const drawH = Math.max(drawing.heightM * scale, 1);
  const svgW = Math.ceil(drawW + margin * 2);
  const svgH = Math.ceil(drawH + margin * 2 + 24);
  let minU = Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const l of drawing.lines) {
    minU = Math.min(minU, l.x1, l.x2);
    minV = Math.min(minV, l.y1, l.y2);
    maxV = Math.max(maxV, l.y1, l.y2);
  }
  if (!Number.isFinite(minU)) {
    minU = 0;
    minV = 0;
    maxV = 0;
  }
  const toX = (u: number) => margin + (u - minU) * scale;
  const toY = (v: number) => margin + (maxV - v) * scale;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="${escapeXml(drawing.title)}">`,
  );
  parts.push(`<rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#ffffff"/>`);
  parts.push('<g stroke="#111827" stroke-linecap="round" fill="none">');
  for (const l of drawing.lines) {
    const width = l.kind === "cut" ? 2.4 : 1;
    parts.push(
      `<line x1="${toX(l.x1).toFixed(2)}" y1="${toY(l.y1).toFixed(2)}" x2="${toX(l.x2).toFixed(2)}" y2="${toY(l.y2).toFixed(2)}" stroke-width="${width}"/>`,
    );
  }
  parts.push("</g>");
  const caption = `${drawing.title} — ${drawing.widthM.toFixed(2)} × ${drawing.heightM.toFixed(2)} m`;
  parts.push(
    `<text x="${margin}" y="${svgH - 12}" font-family="system-ui, sans-serif" font-size="12" fill="#374151">${escapeXml(caption)}</text>`,
  );
  parts.push("</svg>");
  return parts.join("\n");
}

/** Render garis gambar kerja ke DXF ASCII R12 dengan layer CUT dan OUTLINE. */
export function workingDrawingToDxf(drawing: Pick<WorkingDrawing, "lines">): string {
  const rows = [
    "0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "0", "ENDSEC",
    "0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", "2",
    "0", "LAYER", "2", "CUT", "70", "0", "62", "1", "6", "CONTINUOUS",
    "0", "LAYER", "2", "OUTLINE", "70", "0", "62", "7", "6", "CONTINUOUS", "0", "ENDTAB", "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES",
  ];
  for (const line of drawing.lines) {
    rows.push(
      "0", "LINE", "8", line.kind === "cut" ? "CUT" : "OUTLINE",
      "10", String(line.x1), "20", String(line.y1), "30", "0",
      "11", String(line.x2), "21", String(line.y2), "31", "0",
    );
  }
  rows.push("0", "ENDSEC", "0", "EOF");
  return `${rows.join("\r\n")}\r\n`;
}

/** Bungkus satu TriMesh (hasil sketsa/viewport) menjadi CompiledSceneV2 untuk gambar kerja. */
export function compiledFromMesh(mesh: TriMesh, sceneName = "Sketsa"): CompiledSceneV2 {
  return {
    sceneName,
    nodes: { sketsa: { nodeId: "sketsa", material: "default", mesh, transformed: false } },
    combined: mesh,
    lights: [],
    sections: [],
    stats: {
      nodeCount: 1,
      triangleCount: triangleCount(mesh),
      volumeM3: meshVolume(mesh),
      bbox: boundingBox(mesh),
    },
    errors: [],
  };
}

/** Bangun gambar kerja 2D (denah, tampak, atau potongan) dari hasil compileSceneV2. */
export function buildWorkingDrawing(
  compiled: CompiledSceneV2,
  opts: DrawingOptions,
  svgOpts: SvgOptions = {},
): WorkingDrawing {
  const lines = buildLines(compiled, opts);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const l of lines) {
    minU = Math.min(minU, l.x1, l.x2);
    maxU = Math.max(maxU, l.x1, l.x2);
    minV = Math.min(minV, l.y1, l.y2);
    maxV = Math.max(maxV, l.y1, l.y2);
  }
  const widthM = Number.isFinite(minU) ? maxU - minU : 0;
  const heightM = Number.isFinite(minV) ? maxV - minV : 0;
  const title =
    opts.view === "denah"
      ? `Denah (potong ${(opts.cutHeight ?? 1.2).toFixed(2)} m)`
      : opts.view === "tampak"
        ? `Tampak ${opts.direction ?? "depan"}`
        : `Potongan ${opts.axis ?? "x"} @ ${(opts.position ?? 0).toFixed(2)} m`;
  const base = { title, widthM, heightM, lines };
  return { view: opts.view, ...base, svg: workingDrawingToSvg(base, svgOpts) };
}
