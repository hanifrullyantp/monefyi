import { useEffect, useState } from 'react';
import { Check, ChevronDown, Crosshair, DoorOpen, EyeOff, Focus, Footprints, Minus, Plus, RotateCcw } from 'lucide-react';
import { useStore } from '../../store';
import type { TopSubMode, ViewMode } from '../../types';
import { liveBus } from './Viewport';
import { isSimpleShellActive } from '../../lib/simple-shell-flag';
import { timeAgo } from '../../lib/utils';
import { useIsMobile } from '../ui';
import { toast } from '../ui';
import { formatVcbMeters, parseVcbDimensionInput } from '../../lib/vcb';

const VIEWS_INTERIOR: { id: ViewMode; label: string }[] = [
  { id: 'perspective', label: 'Perspective (3D)' }, { id: 'top', label: 'Top (2D plan)' }, { id: 'front', label: 'Front' }, { id: 'back', label: 'Back' }, { id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }, { id: 'iso', label: 'Isometric' },
];
const VIEWS_ARCH: { id: ViewMode; label: string }[] = [
  { id: 'perspective', label: 'Orbit (3D)' },
  { id: 'top', label: 'Tampak Atas (Denah)' },
  { id: 'front', label: 'Tampak Depan' },
  { id: 'back', label: 'Tampak Belakang' },
  { id: 'left', label: 'Tampak Samping Kiri' },
  { id: 'right', label: 'Tampak Samping Kanan' },
  { id: 'iso', label: 'Isometrik' },
];
const SUBS: { id: TopSubMode; label: string; hint: string }[] = [
  { id: 'all', label: 'Semua (overlay)', hint: 'Kabinet atas opacity 40%' }, { id: 'base', label: 'Base Only', hint: 'Hanya kabinet bawah' }, { id: 'wall', label: 'Wall Only', hint: 'Hanya kabinet atas' }, { id: 'split', label: 'Split Stacked', hint: 'Wall plan atas, base plan bawah' },
];

export function ViewControls() {
  const s = useStore();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState<null | 'view' | 'sub'>(null);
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
  if (isMobile && s.designDomain === 'architecture') return null;
  const views = isArch ? VIEWS_ARCH : VIEWS_INTERIOR;
  const simple = s.uiMode === 'simple' && !isArch;
  const shell = isSimpleShellActive(s.uiMode);
  const cur = views.find((v) => v.id === s.viewMode) ?? views[0];
  const focusDisabled = isArch ? !s.selectedArchIds.length : !s.selectedIds.length;
  const archDoorIds = isArch ? (s.houseScene?.openings ?? []).filter((o) => o.kind.startsWith('pintu')).map((o) => o.id) : [];
  const cabinetDoorIds = isArch ? (s.houseScene?.furniture ?? []).filter((f) => f.cabinetSpec || f.kind === 'lemari_pakaian' || f.kind === 'kitchen_set_i' || f.kind === 'kitchen_set_l').map((f) => f.id) : [];
  // Satu tombol pintu terpadu: beberapa id pintu terbuka di antara daun pintu, kabinet & item interior
  const anyDoorOpen = archDoorIds.some((id) => s.openArchIds.includes(id)) || cabinetDoorIds.some((id) => s.openCabinetIds.includes(id)) || (!isArch && s.openIds.length > 0);
  const doorTargetsEmpty = isArch ? archDoorIds.length === 0 && cabinetDoorIds.length === 0 : s.items.length === 0;
  return (
    <div className="absolute right-4 flex items-center justify-end gap-2 z-20" style={{ bottom: 12, left: 'clamp(76px, 22vw, 320px)' }}>
      {open && <div className="fixed inset-0 z-10" onMouseDown={() => setOpen(null)} />}
      <div className="panel rounded-xl flex items-center gap-1 p-1 relative z-20 min-w-0 max-w-full overflow-x-auto" data-testid="view-controls-capsule">
        {simple ? (
          <div className="seg"><button className={s.viewMode !== 'top' ? 'active' : ''} onClick={() => s.setViewMode('perspective')}>3D</button><button className={s.viewMode === 'top' ? 'active' : ''} onClick={() => s.setViewMode('top')}>2D</button></div>
        ) : (
          <div className="relative">
            <button type="button" className="btn btn-ghost btn-sm" data-tour="view-btn" onClick={() => setOpen(open === 'view' ? null : 'view')}>{cur.label}<ChevronDown size={14} /></button>
            {open === 'view' && (
              <div className="menu" style={{ top: 'auto', bottom: 'calc(100% + 6px)', minWidth: 215 }}>
                {views.map((v) => (
                  <button
                    key={v.id}
                    className="menu-item"
                    onClick={() => {
                      if (s.walkthroughMode) s.ui({ walkthroughMode: false });
                      s.setViewMode(v.id);
                      setOpen(null);
                    }}
                  >
                    <span style={{ width: 14 }}>{v.id === s.viewMode && !s.walkthroughMode && <Check size={14} />}</span>
                    {v.label}
                    <span className="kbd">{v.id === 'perspective' ? '1' : v.id === 'top' ? '2' : v.id === 'front' ? '3' : v.id === 'right' ? '4' : v.id === 'iso' ? '5' : ''}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {isArch && s.houseScene && (
          <>
            <button
              type="button"
              className={`btn btn-sm ${s.walkthroughMode ? 'btn-primary' : 'btn-ghost'}`}
              style={{ height: 28, padding: '0 8px', fontSize: 11 }}
              title="Walkthrough sudut pandang mata manusia (WASD / panah)"
              onClick={() => s.ui({ walkthroughMode: !s.walkthroughMode })}
            >
              <Footprints size={13} /> Walkthrough
            </button>
            <button
              type="button"
              className={`btn btn-sm ${anyDoorOpen ? 'btn-primary' : 'btn-ghost'}`}
              style={{ height: 28, padding: '0 8px', fontSize: 11 }}
              title="Buka / tutup semua pintu (daun pintu, kabinet & furnitur)"
              data-testid="toggle-all-doors"
              disabled={doorTargetsEmpty}
              onClick={() => s.toggleAllDoors()}
            >
              <DoorOpen size={13} /> {anyDoorOpen ? 'Tutup Pintu' : 'Buka Pintu'}
            </button>
            <button
              type="button"
              className={`icon-btn ${s.roofMode === 'hidden' ? 'active' : ''}`}
              style={{ width: 28, height: 28 }}
              data-tip={s.roofMode === 'hidden' ? 'Tampilkan Atap' : 'Sembunyikan Atap'}
              data-tip-side="top"
              onClick={() => s.ui({ roofMode: s.roofMode === 'hidden' ? 'solid' : 'hidden' })}
            >
              <EyeOff size={14} />
            </button>
            <button
              type="button"
              className={`btn btn-sm ${s.frontWallsHidden ? 'btn-primary' : 'btn-ghost'}`}
              style={{ height: 28, padding: '0 8px', fontSize: 11 }}
              data-testid="toggle-front-walls"
              title="Sembunyikan dinding luar yang menghadap kamera"
              onClick={() => s.ui({ frontWallsHidden: !s.frontWallsHidden })}
            >
              Dinding Depan
            </button>
          </>
        )}
        {!isMobile && <label className="flex items-center gap-1 text-[10px]" title="Redup-Terang lampu LED kabinet"><span>Redup</span><input aria-label="Redup-Terang LED" type="range" min="0" max="1" step="0.05" value={s.ledBrightness} onChange={(e) => s.setLedBrightness(Number(e.target.value))} /><span>Terang</span></label>}
        {isArch && <div className="flex items-center gap-1" aria-label="Preset kamera presentasi">
          {(['front', 'left', 'right', 'top', 'reset'] as const).map((preset) => <button key={preset} type="button" className="btn btn-sm btn-ghost" data-testid={`camera-preset-${preset}`} title={{ front: 'Depan', left: 'Pojok Kiri', right: 'Pojok Kanan', top: 'Atas', reset: 'Reset Kamera' }[preset]} onClick={() => s.ui({ cameraPresetRequest: { id: Date.now(), preset } })}>{({ front: 'Depan', left: 'Kiri', right: 'Kanan', top: 'Atas', reset: 'Reset' } as const)[preset]}</button>)}
          <button type="button" className="btn btn-sm btn-secondary" data-testid="download-presentation-photo" onClick={() => s.ui({ presentationPhotoRequest: Date.now() })}>Unduh Foto Presentasi</button>
        </div>}
        {!isArch && s.shareMode === 'view' && (
          <button
            type="button"
            className={`btn btn-sm ${s.openIds.length ? 'btn-primary' : 'btn-ghost'}`}
            style={{ height: 28, padding: '0 8px', fontSize: 11 }}
            title="Buka / tutup semua pintu, laci & aksesoris"
            data-testid="toggle-all-doors"
            disabled={s.items.length === 0}
            onClick={() => s.toggleAllDoors()}
          >
            <DoorOpen size={13} /> {anyDoorOpen ? 'Tutup Pintu' : 'Buka Pintu'}
          </button>
        )}
        {s.viewMode === 'top' && !shell && !isArch && (
          <div className="relative">
            <button type="button" className="btn btn-ghost btn-sm" data-tour="sub-btn" onClick={() => setOpen(open === 'sub' ? null : 'sub')} style={{ color: 'var(--brand-primary)' }}>{SUBS.find((x) => x.id === s.topSubMode)!.label}<ChevronDown size={14} /></button>
            {open === 'sub' && <div className="menu" style={{ top: 'auto', bottom: 'calc(100% + 6px)', minWidth: 230 }}>{SUBS.map((v) => <button key={v.id} className="menu-item" onClick={() => { s.setTopSubMode(v.id); setOpen(null); }}><span style={{ width: 14 }}>{v.id === s.topSubMode && <Check size={14} />}</span><span className="flex flex-col"><span>{v.label}</span><span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{v.hint}</span></span></button>)}</div>}
          </div>
        )}
        <div className="divider-v" />
        <button className="icon-btn" style={{ width: 28, height: 28 }} data-tip="Zoom out" data-tip-side="top" onClick={() => s.ui({ zoomRequest: { dir: -1, n: s.zoomRequest.n + 1 } })}><Minus size={14} /></button>
        <button className="icon-btn" style={{ width: 28, height: 28 }} data-tip="Zoom in" data-tip-side="top" onClick={() => s.ui({ zoomRequest: { dir: 1, n: s.zoomRequest.n + 1 } })}><Plus size={14} /></button>
        <div className="divider-v" />
        <button className="icon-btn" style={{ width: 28, height: 28 }} data-tip="Fit / Reset Kamera" data-tip-side="top" data-testid="vcb-fit-btn" onClick={() => { if (s.walkthroughMode) s.ui({ walkthroughMode: false }); s.ui({ resetViewRequest: s.resetViewRequest + 1 }); }}><RotateCcw size={14} /></button>
        <button className="icon-btn" style={{ width: 28, height: 28 }} data-tip="Focus Selected (F)" data-tip-side="top" onClick={() => s.ui({ focusRequest: s.focusRequest + 1 })} disabled={focusDisabled}><Focus size={14} /></button>
        <div className="divider-v" />
        <label className="flex items-center gap-1.5 pl-1" data-testid="vcb-box" title="SketchUp VCB — ketik ukuran (mis. 3.2, 0.6, 2.8 atau 3200x600x2800) lalu Enter">
          <span className="text-[11px] font-semibold max-xl:hidden" style={{ color: 'var(--text-tertiary)' }}>Ukuran</span>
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
        </label>
      </div>
    </div>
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
