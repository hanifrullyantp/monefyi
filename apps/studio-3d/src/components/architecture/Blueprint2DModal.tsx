import { useMemo, useState } from 'react';
import { Download, Printer, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useStore } from '../../store';
import { exportBlueprintSvg } from '../../architecture/sectionAndExport';
import { toast, useEscapeToClose } from '../ui';

export function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatBlueprintPrintTitle(projectName: string): string {
  const safeName = String(projectName ?? '').replace(/[\r\n\0]+/g, ' ').trim() || 'Proyek Froyek';
  return `Denah 2D - ${safeName}`;
}

export function Blueprint2DModal() {
  const s = useStore();
  const [levelIdx, setLevelIdx] = useState(s.activeLevel);
  const [zoom, setZoom] = useState(1);

  const svgMarkup = useMemo(() => {
    if (!s.showBlueprint2D || !s.houseScene) return '';
    return exportBlueprintSvg(s.houseScene, levelIdx);
  }, [s.showBlueprint2D, s.houseScene, levelIdx]);

  useEscapeToClose(s.showBlueprint2D, () => useStore.getState().ui({ showBlueprint2D: false }));

  if (!s.showBlueprint2D || !s.houseScene) return null;

  const scene = s.houseScene;
  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  const handleDownloadSvg = () => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scene.meta.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}_Lt${levelIdx + 1}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('Denah 2D SVG diunduh', 'success');
  };

  const handlePrint = () => {
    const w = window.open('', '_blank', 'width=960,height=720');
    if (!w) return;
    const doc = w.document;
    doc.open();
    doc.write('<!doctype html><html><head><title></title></head><body></body></html>');
    doc.close();
    doc.title = formatBlueprintPrintTitle(scene.meta.projectName);
    const style = doc.createElement('style');
    style.textContent = 'body{margin:0;padding:24px;display:flex;justify-content:center;font-family:sans-serif}@media print{body{padding:0}}';
    doc.head.appendChild(style);
    const img = doc.createElement('img');
    img.src = dataUri;
    img.alt = formatBlueprintPrintTitle(scene.meta.projectName);
    img.style.maxWidth = '100%';
    img.style.height = 'auto';
    img.onload = () => {
      try { w.print(); } catch { /* ignore */ }
    };
    doc.body.appendChild(img);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div
        className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-bold">Denah Kerja 2D Arsitek</h2>
            <div className="flex gap-1 ml-2">
              {scene.levels.map((lv) => (
                <button
                  key={lv.index}
                  type="button"
                  className={`btn btn-sm ${levelIdx === lv.index ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setLevelIdx(lv.index)}
                >
                  Lantai {lv.index + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button type="button" className="btn btn-icon-sm btn-secondary" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}>
              <ZoomOut size={14} />
            </button>
            <span className="text-[11px] font-semibold w-11 text-center">{Math.round(zoom * 100)}%</span>
            <button type="button" className="btn btn-icon-sm btn-secondary" onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}>
              <ZoomIn size={14} />
            </button>
            <button type="button" className="btn btn-sm btn-secondary ml-1" onClick={handleDownloadSvg}>
              <Download size={13} /> Unduh SVG
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={handlePrint}>
              <Printer size={13} /> Cetak / PDF
            </button>
            <button type="button" aria-label="Tutup Denah 2D" className="btn btn-icon-sm btn-ghost" onClick={() => s.ui({ showBlueprint2D: false })}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5 bg-slate-100 flex items-center justify-center">
          <img
            src={dataUri}
            alt={`Denah 2D ${scene.meta.projectName} Lantai ${levelIdx + 1}`}
            style={{
              width: zoom === 1 ? 'auto' : `${Math.round(zoom * 100)}%`,
              maxHeight: zoom === 1 ? '68vh' : 'none',
              maxWidth: zoom === 1 ? '100%' : 'none',
              background: '#fff',
              borderRadius: 12,
              boxShadow: '0 8px 30px rgba(0,0,0,0.08)',
            }}
          />
        </div>
      </div>
    </div>
  );
}

