import { useEffect, useState } from 'react';
import { Box, Check, Crosshair, DoorOpen, Eye, Grid3X3, Sunset, Users } from 'lucide-react';
import { useStore } from '../../store';
import type { TopSubMode, ViewMode } from '../../types';
import { liveBus } from './Viewport';
import { timeAgo } from '../../lib/utils';
import { toast } from '../ui';
import { formatVcbMeters, parseVcbDimensionInput } from '../../lib/vcb';

const VIEWS_INTERIOR: { id: ViewMode; label: string }[] = [
  { id: 'perspective', label: 'Perspektif (3D)' },
  { id: 'top', label: 'Tampak Atas · Ortogonal (2D)' },
  { id: 'front', label: 'Tampak Depan' },
  { id: 'back', label: 'Tampak Belakang' },
  { id: 'left', label: 'Tampak Kiri' },
  { id: 'right', label: 'Tampak Kanan' },
  { id: 'iso', label: 'Isometrik' },
];
const VIEWS_ARCH: { id: ViewMode; label: string }[] = [
  { id: 'perspective', label: 'Perspektif (3D)' },
  { id: 'top', label: 'Tampak Atas · Ortogonal (2D)' },
  { id: 'front', label: 'Tampak Depan' },
  { id: 'back', label: 'Tampak Belakang' },
  { id: 'left', label: 'Tampak Samping Kiri' },
  { id: 'right', label: 'Tampak Samping Kanan' },
  { id: 'iso', label: 'Isometrik' },
];
const SUBS: { id: TopSubMode; label: string; hint: string }[] = [
  { id: 'all', label: 'Semua (overlay)', hint: 'Kabinet atas opacity 40%' }, { id: 'base', label: 'Base Only', hint: 'Hanya kabinet bawah' }, { id: 'wall', label: 'Wall Only', hint: 'Hanya kabinet atas' }, { id: 'split', label: 'Split Stacked', hint: 'Wall plan atas, base plan bawah' },
];

export function ViewMenuActions({ close }: { close: () => void }) {
  const s = useStore();
  const [vcbText, setVcbText] = useState('');
  const [vcbFocused, setVcbFocused] = useState(false);
  const isArch = s.designDomain === 'architecture';
  const selItem = !isArch && s.selectedIds.length === 1 ? s.items.find((i) => i.id === s.selectedIds[0]) ?? null : null;
  const selFurn = isArch && s.houseScene ? s.houseScene.furniture.find((f) => s.selectedArchIds.includes(f.id)) ?? null : null;
  const selRoom = isArch && s.houseScene ? s.houseScene.rooms.find((r) => s.selectedArchIds.includes(r.id)) ?? null : null;
  const roomDims = selRoom ? (() => {
    const xs = selRoom.polygon.map((p) => p.x), zs = selRoom.polygon.map((p) => p.z);
    const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs);
    return { w: w * 1000, h: (s.houseScene?.levels.find((l) => l.index === selRoom.level)?.heightM ?? 3.2) * 1000, d: d * 1000 };
  })() : null;
  const selDims = selItem ? { w: selItem.dims.w, h: selItem.dims.h, d: selItem.dims.d } : selFurn ? { w: selFurn.wM * 1000, h: selFurn.hM * 1000, d: selFurn.dM * 1000 } : roomDims;
  const dimsKey = selDims ? `${Math.round(selDims.w)}-${Math.round(selDims.h)}-${Math.round(selDims.d)}` : '';
  useEffect(() => {
    if (!vcbFocused && selDims) setVcbText(formatVcbMeters(selDims.w, selDims.h, selDims.d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dimsKey, vcbFocused]);
  const applyVcb = () => {
    const parsed = parseVcbDimensionInput(vcbText);
    if (!parsed || !selDims) return;
    const next = { w: parsed.wMm, h: parsed.hMm ?? selDims.h, d: parsed.dMm ?? selDims.d };
    if (selItem) {
      s.patchItem(selItem.id, { dims: next });
      toast(`Ukuran ${selItem.name} diperbarui`, 'success');
    } else if (selFurn) {
      s.updateHouseScene((prev) => ({ ...prev, meta: { ...prev.meta, revision: prev.meta.revision + 1 }, furniture: prev.furniture.map((f) => f.id === selFurn.id ? { ...f, wM: next.w / 1000, hM: next.h / 1000, dM: next.d / 1000 } : f) }));
      toast(`Ukuran ${selFurn.label} diperbarui`, 'success');
    } else {
      toast('Ukuran ruang diubah lewat gambar ulang ruang', 'info');
    }
  };
  const readOnly = s.shareMode === 'view' || s.froyekSession.readOnly;
  const hasSelection = isArch ? s.selectedArchIds.length > 0 : s.selectedIds.length > 0;
  const selectView = (mode: ViewMode) => {
    s.ui({ walkthroughMode: false });
    s.setViewMode(mode);
    close();
  };
  const toggle = (change: () => void) => {
    change();
    close();
  };
  return (
    <>
      {(isArch ? VIEWS_ARCH : VIEWS_INTERIOR).map((view) => (
        <button type="button" key={view.id} className="menu-item" onClick={() => selectView(view.id)}>
          <span className="w-4">{s.viewMode === view.id && !s.walkthroughMode && <Check size={14} />}</span>{view.label}
        </button>
      ))}
      {s.viewMode === 'top' && !isArch && SUBS.map((sub) => (
        <button type="button" key={sub.id} className="menu-item" title={sub.hint} onClick={() => { s.setTopSubMode(sub.id); close(); }}>
          <span className="w-4">{s.topSubMode === sub.id && <Check size={14} />}</span>{sub.label}
        </button>
      ))}
      <div className="menu-sep" />
      <button type="button" className="menu-item" data-testid="vcb-fit-btn" onClick={() => { s.ui({ walkthroughMode: false, resetViewRequest: s.resetViewRequest + 1 }); close(); }}>Reset Kamera</button>
      <button type="button" className="menu-item" disabled={!hasSelection} onClick={() => { s.ui({ focusRequest: s.focusRequest + 1 }); close(); }}>Fokus pada pilihan</button>
      {readOnly && <button type="button" className="menu-item" disabled={isArch ? !s.houseScene : !s.items.length} onClick={() => { s.toggleAllDoors(); close(); }}><DoorOpen size={15} />Buka / Tutup Pintu</button>}
      {isArch && s.houseScene && (
        <>
          <button type="button" className="menu-item" onClick={() => toggle(() => s.ui({ walkthroughMode: !s.walkthroughMode }))}>Walkthrough {s.walkthroughMode ? 'Off' : 'On'}</button>
          {(['front', 'left', 'right', 'top', 'reset'] as const).map((preset) => (
            <button type="button" key={preset} className="menu-item" data-testid={`camera-preset-${preset}`} onClick={() => toggle(() => s.ui({ walkthroughMode: false, cameraPresetRequest: { id: Date.now(), preset } }))}>
              {{ front: 'Presentasi: Depan', left: 'Presentasi: Pojok Kiri', right: 'Presentasi: Pojok Kanan', top: 'Presentasi: Atas', reset: 'Reset Kamera Presentasi' }[preset]}
            </button>
          ))}
          <button type="button" className="menu-item" data-testid="download-presentation-photo" onClick={() => { s.ui({ presentationPhotoRequest: Date.now() }); close(); }}>Unduh Foto Presentasi</button>
        </>
      )}
      <div className="menu-sep" />
      <button type="button" className="menu-item" onClick={() => toggle(() => s.ui({ showGrid: !s.showGrid }))}><Grid3X3 size={15} />{s.showGrid ? 'Sembunyikan' : 'Tampilkan'} Grid</button>
      <button type="button" className="menu-item" onClick={() => toggle(() => s.setShowShadows(!s.showShadows))}><Sunset size={15} />{s.showShadows ? 'Matikan' : 'Nyalakan'} Bayangan</button>
      <button type="button" className="menu-item" onClick={() => toggle(() => s.setShowPeople(!s.showPeople))}><Users size={15} />{s.showPeople ? 'Sembunyikan' : 'Tampilkan'} Orang (animasi)</button>
      {!isArch ? (
        <>
          <button type="button" className="menu-item" onClick={() => toggle(() => s.ui({ xray: !s.xray }))}><Eye size={15} />X-Ray Kabinet {s.xray ? 'Off' : 'On'}</button>
          <button type="button" className="menu-item" onClick={() => toggle(() => s.ui({ explode: !s.explode }))}><Box size={15} />Explode View Kabinet {s.explode ? 'Off' : 'On'}</button>
        </>
      ) : s.houseScene && (
        <>
          <button type="button" className="menu-item" onClick={() => toggle(() => s.ui({ roofMode: s.roofMode === 'hidden' ? 'solid' : 'hidden' }))}>{s.roofMode === 'hidden' ? 'Tampilkan Atap' : 'Sembunyikan Atap'}</button>
          <button type="button" className="menu-item" onClick={() => toggle(() => s.ui({ roofMode: s.roofMode === 'xray' ? 'solid' : 'xray' }))}>X-Ray Atap {s.roofMode === 'xray' ? 'Off' : 'On'}</button>
          <button type="button" className="menu-item" data-testid="toggle-front-walls" onClick={() => toggle(() => s.ui({ frontWallsHidden: !s.frontWallsHidden }))}>{s.frontWallsHidden ? 'Tampilkan' : 'Sembunyikan'} Dinding Depan</button>
          <button type="button" className="menu-item" onClick={() => toggle(() => s.ui({ sectionCut: { ...s.sectionCut, enabled: !s.sectionCut.enabled } }))}>{s.sectionCut.enabled ? 'Matikan' : 'Nyalakan'} Potongan</button>
        </>
      )}
      {!readOnly && <div className="menu-sep" />}
      {!readOnly && !isArch && <label className="flex items-center justify-between gap-2 px-2 py-1 text-[11px]">Kecerahan LED <input type="range" min="0" max="1" step="0.05" value={s.ledBrightness} onChange={(e) => s.setLedBrightness(Number(e.target.value))} /></label>}
      {!readOnly && <label className="flex items-center justify-between gap-2 px-2 py-1" data-testid="vcb-box" title="SketchUp VCB — ketik ukuran (mis. 3.2, 0.6, 2.8 atau 3200x600x2800) lalu Enter">
          <span className="text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Ukuran objek</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Ukuran objek (VCB)"
            data-testid="vcb-input"
            className="mono text-[11px] tabular-nums rounded-lg px-2 w-[132px] xl:w-[168px] shrink-0"
            style={{ height: 28, background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
            placeholder="P, L, T (m)"
            value={vcbText}
            disabled={!selDims}
            onFocus={() => setVcbFocused(true)}
            onBlur={() => setVcbFocused(false)}
            onChange={(e) => setVcbText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyVcb(); (e.target as HTMLInputElement).blur(); } if (e.key === 'Escape') { (e.target as HTMLInputElement).blur(); } }}
          />
      </label>}
    </>
  );
}

export function StatusBar() {
  const s = useStore();
  const sel = s.items.filter((i) => s.selectedIds.includes(i.id));
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  useEffect(() => liveBus.subscribe(() => tick((x) => x + 1)), []);
  const mw = liveBus.mouse;
  const fps = liveBus.fps;
  return (
    <footer className="flex items-center gap-4 px-3 text-[11px] shrink-0 mono" style={{ height: 'var(--status-h)', background: 'var(--bg-secondary)', borderTop: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
      <span className="flex items-center gap-1"><Crosshair size={11} />{mw ? `X ${(mw.x / 10).toFixed(1)}  Y ${(mw.y / 10).toFixed(1)}  Z ${(mw.z / 10).toFixed(1)} cm` : 'X —  Y —  Z —'}</span>
      {sel.length === 1 && <span>{sel[0].name}: {(sel[0].dims.w / 10).toFixed(0)} × {(sel[0].dims.h / 10).toFixed(0)} × {(sel[0].dims.d / 10).toFixed(0)} cm</span>}
      {sel.length > 1 && <span>{sel.length} objek terpilih</span>}
      <span className="hidden sm:inline">Tool: {s.tool}</span>
      <span className="flex-1" />
      <span className="hidden md:inline">{fps} FPS</span>
      <span className="flex items-center gap-1" style={{ color: s.dirty ? 'var(--text-secondary)' : 'var(--pill-active-fg)' }}>
        {!s.dirty && <Check size={12} />}{s.dirty ? 'Menyimpan…' : s.lastSavedAt ? `Tersimpan otomatis ${timeAgo(s.lastSavedAt)}` : 'Belum tersimpan'}
      </span>
    </footer>
  );
}
