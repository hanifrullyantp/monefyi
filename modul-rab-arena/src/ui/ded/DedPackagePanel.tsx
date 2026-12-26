import { useMemo, useRef, useState } from "react";
import type { BuildingModel } from "../../data/types";
import { buildDedSheets, exportAllDxf, exportSheetDxf, renderSheetSvg } from "../../ded";
import type { StructuralGraphV1 } from "../../structural/types";
import type { MepSynthesisResult } from "../../mep/types";
import { buildEngineeringAnalysis, type EngineeringAnalysis } from "../../mep/engineeringAnalysis";

export interface DedPackagePanelProps {
  model: BuildingModel;
  structural?: StructuralGraphV1;
  mep?: MepSynthesisResult;
  analysis?: EngineeringAnalysis;
}

const safeName = (value: string) => value.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "ded";

function download(name: string, value: string, type: string) {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function DedPackagePanel({ model, structural, mep, analysis }: DedPackagePanelProps) {
  const resolvedAnalysis = useMemo(() => analysis ?? buildEngineeringAnalysis({
    rooms: model.rooms,
    levels: model.levels,
    walls: model.walls,
    openings: model.openings,
    furniture: model.furniture,
    gardens: model.gardens,
    landWidthM: model.levels[0]?.footprint.width,
    landDepthM: model.levels[0]?.footprint.depth,
    footprint: model.levels[0]?.footprint.points,
    bioclimatic: model.bioclimatic,
    roadBearingDeg: model.roadDirection,
    plumbingResult: mep?.plumbing,
  }), [analysis, model, mep]);
  const sheets = useMemo(() => buildDedSheets({ model, structural, mep, analysis: resolvedAnalysis }), [model, structural, mep, resolvedAnalysis]);
  const [active, setActive] = useState(0);
  const [theme, setTheme] = useState<"dark" | "mono">("mono");
  const [paper, setPaper] = useState<"A3" | "A4">("A3");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const sheet = sheets[active];
  const svg = sheet ? renderSheetSvg(sheet, { theme, paper }) : "";
  const dxfName = `${safeName(model.name)}-${sheet?.id ?? "ded"}.dxf`;
  const missing = [!model.walls?.length && "dinding", !mep && "MEP"].filter(Boolean);

  const printAll = () => {
    const printWindow = window.open("", "_blank", "noopener,noreferrer");
    if (!printWindow) return;
    const pages = sheets.map((item) => renderSheetSvg(item, { theme, paper })).join("<div class=\"page-break\"></div>");
    printWindow.document.body.innerHTML = `<style>@page{size:${paper} landscape;margin:0}.page-break{break-after:page}body{margin:0}</style>${pages}`;
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  return (
    <section data-testid="ded-package-panel" className="min-w-0 overflow-hidden rounded-2xl border border-line bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-extrabold text-ink">Paket Gambar Kerja Sipil (2D CAD &amp; DXF)</h2>
          <p className="mt-1 text-[11px] leading-4 text-muted">Paket gambar pra-rencana 2D/DXF dari data model yang tersedia. Skala kop mengikuti `data-scale` SVG.</p>
        </div>
        <div role="group" aria-label="Tampilan gambar" className="flex flex-wrap gap-1.5 text-[11px]">
          <select aria-label="Tema" value={theme} onChange={(event) => setTheme(event.target.value as "dark" | "mono")} className="rounded-lg border border-line px-2 py-1.5"><option value="mono">Mono</option><option value="dark">Dark</option></select>
          <select aria-label="Kertas" value={paper} onChange={(event) => setPaper(event.target.value as "A3" | "A4")} className="rounded-lg border border-line px-2 py-1.5"><option value="A3">A3</option><option value="A4">A4</option></select>
          <button type="button" onClick={() => setZoom((value) => Math.max(0.5, value - 0.25))} className="rounded-lg border border-line px-2 py-1.5" aria-label="Perkecil">−</button>
          <button type="button" onClick={() => setZoom(1)} className="rounded-lg border border-line px-2 py-1.5" aria-label="Reset zoom">100%</button>
          <button type="button" onClick={() => setZoom((value) => Math.min(3, value + 0.25))} className="rounded-lg border border-line px-2 py-1.5" aria-label="Perbesar">+</button>
        </div>
      </div>
      {missing.length > 0 && <p role="status" className="mt-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-[11px] text-[#92400e]">Data belum tersedia: {missing.join(", ")}. Gambar tidak mengisi angka asumsi.</p>}
      <div className="no-scrollbar mt-3 flex max-w-full gap-1 overflow-x-auto" role="tablist" aria-label="Lembar DED">
        {sheets.map((item, index) => <button type="button" role="tab" aria-selected={index === active} data-testid={`ded-tab-${item.id}`} key={item.id} onClick={() => setActive(index)} className={`shrink-0 rounded-lg px-3 py-2 text-[11px] font-bold ${index === active ? "bg-accent text-white" : "border border-line text-muted"}`}>{item.id}</button>)}
      </div>
      <div className="mt-3 overflow-hidden rounded-xl border border-line bg-[#0B1218]" data-testid="ded-canvas" onPointerDown={(event) => { drag.current = { x: event.clientX - pan.x, y: event.clientY - pan.y }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { if (drag.current) setPan({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y }); }} onPointerUp={() => { drag.current = null; }}>
        <div className="flex min-h-[260px] items-center justify-center p-2" style={{ transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})`, transformOrigin: "center" }} dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" data-testid="ded-download-svg" onClick={() => download(`${safeName(model.name)}-${sheet.id}.svg`, svg, "image/svg+xml;charset=utf-8")} className="rounded-lg bg-accent px-3 py-2 text-[11px] font-bold text-white">Unduh SVG</button>
        <button type="button" data-testid="ded-download-dxf" onClick={() => download(dxfName, exportSheetDxf(sheet), "application/dxf")} className="rounded-lg border border-line px-3 py-2 text-[11px] font-bold text-ink">Unduh DXF</button>
        <button type="button" data-testid="ded-download-all-dxf" onClick={() => { const all = exportAllDxf(sheets); Object.entries(all).forEach(([id, value], index) => window.setTimeout(() => download(`${safeName(model.name)}-${id}.dxf`, value, "application/dxf"), index * 80)); }} className="rounded-lg border border-line px-3 py-2 text-[11px] font-bold text-ink">Semua DXF</button>
        <button type="button" data-testid="ded-print" onClick={printAll} className="rounded-lg border border-line px-3 py-2 text-[11px] font-bold text-ink">Cetak / PDF semua lembar</button>
      </div>
      <p data-testid="ded-structural-disclaimer" className="mt-3 rounded-lg border border-[#fecaca] bg-[#fff5f5] px-3 py-2 text-[10px] leading-4 text-[#991b1b]">Disclaimer struktur dan DXF: gambar ini adalah pra-rencana dari data yang tersedia. Verifikasi ukuran, tulangan, kondisi tanah, dan keselamatan oleh insinyur struktur berlisensi sebelum pelaksanaan.</p>
    </section>
  );
}
