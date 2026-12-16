import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CopyPlus, DoorOpen, Eye, Focus, Layers, Menu, Mic, MoreHorizontal, Move, Package, Palette, Redo2, RotateCw, Ruler, Scaling, Send, Settings2, Sparkles, Trash2, Undo2, X } from 'lucide-react';
import { canRedo, canUndo } from '../../projectdoc/session';
import { useStore } from '../../store';
import type { TopSubMode, ViewMode } from '../../types';
import { fileActions } from '../editor/file-actions';
import { sceneRef } from '../editor/Viewport';
import { ComponentLibrary } from '../editor/ComponentLibrary';
import { LayersPanel } from '../editor/LayersPanel';
import { DockToolPanel, type DockTool } from './MobileTools';
import { ExtraPanel } from './MobileExtras';
import { ArchInspectorPanel } from '../architecture/ArchInspectorPanel';
import { executeLocalArchAiCommand } from '../../architecture/aiArchitect';
import { addUpperLevel } from '../../architecture/geometry';
import { LIGHTING_PRESETS_LIST, getLightingPreset } from '../../three/lightingPresets';
import { toast } from '../ui';
import { scopedStudioStorageKey } from '../../lib/froyekBrand';

const PRESETS: { id: ViewMode; label: string }[] = [
  { id: 'perspective', label: '3D' },
  { id: 'front', label: 'Depan' },
  { id: 'top', label: 'Atas' },
  { id: 'left', label: 'Kiri' },
  { id: 'right', label: 'Kanan' },
  { id: 'iso', label: 'Isometrik' },
];

const SUBS: { id: TopSubMode; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'base', label: 'Bawah saja' },
  { id: 'wall', label: 'Atas saja' },
  { id: 'split', label: 'Denah terpisah' },
];

type DockId = 'ai' | 'komponen' | 'ukur' | 'lapisan' | 'global' | 'tampilan' | 'ukuran' | 'material' | 'geser' | 'putar' | 'duplikat' | 'hapus' | 'lainnya';

const DOCK: Record<DockId, { label: string; icon: ReactNode }> = {
  ai: { label: 'AI', icon: <Sparkles size={22} /> },
  komponen: { label: 'Komponen', icon: <Package size={22} /> },
  ukur: { label: 'Ukur', icon: <Ruler size={22} /> },
  lapisan: { label: 'Lapisan', icon: <Layers size={22} /> },
  global: { label: 'Global', icon: <Settings2 size={22} /> },
  tampilan: { label: 'Tampilan', icon: <Eye size={22} /> },
  ukuran: { label: 'Ukuran', icon: <Scaling size={22} /> },
  material: { label: 'Material', icon: <Palette size={22} /> },
  geser: { label: 'Geser', icon: <Move size={22} /> },
  putar: { label: 'Putar', icon: <RotateCw size={22} /> },
  duplikat: { label: 'Duplikat', icon: <CopyPlus size={22} /> },
  hapus: { label: 'Hapus', icon: <Trash2 size={22} /> },
  lainnya: { label: 'Lainnya', icon: <MoreHorizontal size={22} /> },
};

export function dockItems(simple: boolean, hasSelection: boolean): DockId[] {
  if (hasSelection) return simple ? ['ukuran', 'material', 'hapus'] : ['ukuran', 'material', 'geser', 'putar', 'duplikat', 'hapus', 'lainnya'];
  return simple ? ['komponen'] : ['ai', 'komponen', 'ukur', 'lapisan', 'global', 'tampilan'];
}

function later() {
  toast('Bagian ini menyusul di tahap berikutnya.', 'info');
}

function useKeyboardOffset() {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setOffset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
  }, []);
  return offset;
}

export function MobileV2TopBar() {
  const s = useStore();
  const [exportOpen, setExportOpen] = useState(false);
  const readOnly = s.shareMode === 'view';
  const isArch = s.designDomain === 'architecture';
  const hasUndo = canUndo(s) || (isArch && s.archPast.length > 0);
  const hasRedo = canRedo(s) || (isArch && s.archFuture.length > 0);
  const runExport = (kind: 'png' | 'obj' | 'glb') => {
    setExportOpen(false);
    fileActions.export(kind);
  };
  return (
    <header className="mv2-top" data-mv2="top">
      <div className="mv2-top-row">
        <button type="button" className="mv2-hit" aria-label="Menu" onClick={() => s.ui({ mobileDrawer: 'left' })}><Menu size={22} /></button>
        {isArch ? (
          <button
            type="button"
            className="mv2-mode"
            onClick={() => s.ui({ showHouseWizard: true })}
            aria-label="Wizard Rumah 3D"
          >
            Rumah 3D
          </button>
        ) : (
          <div className="mv2-seg" role="group" aria-label="Mode kerja">
            <button type="button" className={s.appMode === 'design' ? 'on' : ''} onClick={() => s.setAppMode('design')}>Desain</button>
            <button type="button" className={s.appMode === 'production' ? 'on' : ''} onClick={() => s.setAppMode('production')}>Produksi</button>
          </div>
        )}
        <button type="button" className="mv2-mode" onClick={() => s.setUiMode(s.uiMode === 'simple' ? 'advanced' : 'simple')} aria-label={s.uiMode === 'simple' ? 'Mode ringkas' : 'Mode lengkap'}>
          {isArch ? (s.uiMode === 'simple' ? 'Mudah' : 'Pro') : (s.uiMode === 'simple' ? 'Ringkas' : 'Lengkap')}
        </button>
        <span className="mv2-spacer" />
        <button type="button" className="mv2-hit" aria-label="Urungkan" disabled={readOnly || !hasUndo} onClick={() => s.undo()}><Undo2 size={20} /></button>
        <button type="button" className="mv2-hit" aria-label="Ulangi" disabled={readOnly || !hasRedo} onClick={() => s.redo()}><Redo2 size={20} /></button>
        <div className="mv2-pop-anchor">
          <button type="button" className="mv2-export" aria-expanded={exportOpen} onClick={() => setExportOpen((v) => !v)}>Ekspor</button>
          {exportOpen && (<>
            <button type="button" className="mv2-back" aria-label="Tutup ekspor" onClick={() => setExportOpen(false)} />
            <div className="mv2-pop" role="menu">
              <button type="button" role="menuitem" onClick={() => runExport('png')}>Gambar PNG</button>
              <button type="button" role="menuitem" onClick={() => runExport('glb')}>Model 3D (.glb)</button>
              <button type="button" role="menuitem" onClick={() => runExport('obj')}>Ekspor OBJ (SketchUp)</button>
            </div>
          </>)}
        </div>
      </div>
      {isArch && s.houseScene && (
        <div className="m-row2" aria-label="Kontrol cepat arsitektur mobile">
          {s.houseScene.levels.map((lv) => (
            <button key={lv.index} type="button" className={`m-pill ${s.activeLevel === lv.index ? 'active' : ''}`} onClick={() => s.ui({ activeLevel: lv.index })}>
              Lt {lv.index + 1}
            </button>
          ))}
          {s.houseScene.levels.length < 3 && (
            <button type="button" className="m-pill" onClick={() => { s.updateHouseScene((prev) => addUpperLevel(prev)); toast('Lantai ditambah', 'success'); }}>
              +Lantai
            </button>
          )}
          <button
            type="button"
            className={`m-pill ${s.lightingPreset !== 'siang' ? 'active' : ''}`}
            onClick={() => {
              const idx = LIGHTING_PRESETS_LIST.findIndex((p) => p.id === s.lightingPreset);
              const next = LIGHTING_PRESETS_LIST[(idx + 1) % LIGHTING_PRESETS_LIST.length];
              s.setLightingPreset(next.id);
            }}
          >
            Cahaya: {getLightingPreset(s.lightingPreset).label}
          </button>
          <button type="button" className={`m-pill ${s.roofMode !== 'solid' ? 'active' : ''}`} onClick={() => s.ui({ roofMode: s.roofMode === 'solid' ? 'xray' : s.roofMode === 'xray' ? 'hidden' : 'solid' })}>
            Atap: {s.roofMode === 'solid' ? 'Penuh' : s.roofMode === 'xray' ? 'X-Ray' : 'Buka'}
          </button>
          <button type="button" className="m-pill" onClick={() => s.ui({ showBlueprint2D: true })}>Denah 2D</button>
          <button
            type="button"
            data-testid="mv2-row-open-doors-btn"
            className={`m-pill ${(s.houseScene.openings ?? []).filter((o) => o.kind.startsWith('pintu')).every((o) => s.openArchIds.includes(o.id)) && (s.houseScene.openings ?? []).some((o) => o.kind.startsWith('pintu')) ? 'active' : ''}`}
            onClick={() => s.toggleAllArchDoors()}
          >
            {(s.houseScene.openings ?? []).filter((o) => o.kind.startsWith('pintu')).every((o) => s.openArchIds.includes(o.id)) && (s.houseScene.openings ?? []).some((o) => o.kind.startsWith('pintu')) ? 'Tutup Pintu' : 'Buka Pintu'}
          </button>
          <button type="button" className={`m-pill ${s.mobileSheet === 'props' ? 'active' : ''}`} onClick={() => s.ui({ mobileSheet: s.mobileSheet === 'props' ? null : 'props' })}>Ruang &amp; Fasad</button>
        </div>
      )}
    </header>
  );
}

export function MobileV2CanvasHud() {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const current = PRESETS.find((v) => v.id === s.viewMode)?.label ?? '3D';
  const hasAnySelected = s.designDomain === 'architecture' ? s.selectedArchIds.length > 0 : s.selectedIds.length > 0;
  const focus = () => {
    if (hasAnySelected) s.ui({ focusRequest: s.focusRequest + 1 });
    else s.ui({ resetViewRequest: s.resetViewRequest + 1 });
  };
  return (
    <>
    <div className="mv2-hud" data-mv2="hud">
      <div className="mv2-pop-anchor">
        <button type="button" className="mv2-float" aria-expanded={open} aria-label={`Tampilan ${current}`} onClick={() => setOpen((v) => !v)}>{current}</button>
        {open && (<>
          <button type="button" className="mv2-back" aria-label="Tutup tampilan" onClick={() => setOpen(false)} />
          <div className="mv2-pop mv2-pop-down" role="menu">
            {PRESETS.map((v) => (
              <button type="button" role="menuitem" key={v.id} className={v.id === s.viewMode ? 'on' : ''} onClick={() => { s.setViewMode(v.id); if (v.id !== 'top') setOpen(false); }}>{v.label}</button>
            ))}
            {s.viewMode === 'top' && s.uiMode === 'advanced' && SUBS.map((v) => (
              <button type="button" role="menuitem" key={v.id} className={v.id === s.topSubMode ? 'on' : ''} onClick={() => { s.setTopSubMode(v.id); setOpen(false); }}>{v.label}</button>
            ))}
          </div>
        </>)}
      </div>
      <button type="button" className="mv2-float" aria-label={hasAnySelected ? 'Fokus ke objek' : 'Reset tampilan'} onClick={focus}><Focus size={20} /></button>
      <button
        type="button"
        data-testid="mv2-open-doors-btn"
        className="mv2-float"
        style={{ gap: 4, padding: '0 10px', width: 'auto', fontSize: 12, fontWeight: 600 }}
        aria-label="Buka atau tutup pintu"
        onClick={() => {
          if (s.designDomain === 'architecture') {
            const doors = (s.houseScene?.openings ?? []).filter((o) => o.kind.startsWith('pintu'));
            const allOpen = doors.length > 0 && doors.every((o) => s.openArchIds.includes(o.id));
            s.toggleAllArchDoors();
            toast(allOpen ? 'Menutup semua pintu' : 'Membuka semua pintu', 'info');
          } else {
            const willOpen = !s.openIds.length;
            s.toggleOpenMode();
            toast(willOpen ? 'Membuka pintu & laci' : 'Menutup pintu & laci', 'info');
          }
        }}
      >
        <DoorOpen size={17} />
        <span>
          {(s.designDomain === 'architecture'
            ? ((s.houseScene?.openings ?? []).filter((o) => o.kind.startsWith('pintu')).every((o) => s.openArchIds.includes(o.id)) && (s.houseScene?.openings ?? []).some((o) => o.kind.startsWith('pintu')))
            : s.openIds.length > 0)
            ? 'Tutup'
            : 'Buka Pintu'}
        </span>
      </button>
    </div>
    <GestureHint />
    </>
  );
}

function GestureHint() {
  const hintKey = scopedStudioStorageKey('intero_mobile_gesture_hint');
  const [show, setShow] = useState(() => {
    try { return localStorage.getItem(hintKey) !== '1'; } catch { return false; }
  });
  if (!show) return null;
  const dismiss = () => {
    try { localStorage.setItem(hintKey, '1'); } catch { /* ignore */ }
    setShow(false);
  };
  return (
    <div className="mv2-hint" data-mv2="hint">
      <p>Satu jari memutar tampilan. Dua jari menggeser dan memperbesar. Ketuk dua kali untuk fokus.</p>
      <button type="button" onClick={dismiss}>Mengerti</button>
    </div>
  );
}

export function MobileV2Bottom() {
  const s = useStore();
  const keyboard = useKeyboardOffset();
  const [tool, setTool] = useState<DockTool | null>(null);
  const [panel, setPanel] = useState<null | 'tampilan' | 'global' | 'ukur' | 'lainnya'>(null);
  const [history, setHistory] = useState(false);
  const [prompt, setPrompt] = useState('');
  const hasSelection = s.selectedIds.length > 0;
  const simple = s.uiMode === 'simple';
  const items = dockItems(simple, hasSelection);
  const sel = s.items.find((i) => i.id === s.selectedIds[0]);
  const chip = s.selectedIds.length > 1 ? `${s.selectedIds.length} objek` : (sel?.name || 'Objek');

  useEffect(() => {
    if (!hasSelection) setTool(null);
  }, [hasSelection]);

  const onDock = (id: DockId) => {
    if (id === 'ukuran' || id === 'material' || id === 'geser' || id === 'putar' || id === 'duplikat' || id === 'hapus') {
      setHistory(false);
      setPanel(null);
      s.ui({ mobileSheet: null });
      setTool(id);
      return;
    }
    if (id === 'tampilan' || id === 'global' || id === 'ukur' || id === 'lainnya') {
      setTool(null);
      setHistory(false);
      s.ui({ mobileSheet: null });
      setPanel((cur) => (cur === id ? null : id));
      return;
    }
    if (id === 'ai') { setTool(null); setPanel(null); s.ui({ mobileSheet: null }); setHistory((v) => !v); return; }
    if (id === 'komponen') { setTool(null); setPanel(null); setHistory(false); s.ui({ mobileSheet: s.mobileSheet === 'parts' ? null : 'parts' }); return; }
    if (id === 'lapisan') { setTool(null); setPanel(null); setHistory(false); s.ui({ mobileSheet: s.mobileSheet === 'layers' ? null : 'layers' }); return; }
    later();
  };

  const listen = () => {
    const w = window as Window & { SpeechRecognition?: new () => SpeechHandle; webkitSpeechRecognition?: new () => SpeechHandle };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { toast('Perangkat ini tidak mendukung mikrofon di browser.', 'info'); return; }
    const rec = new Ctor();
    rec.lang = 'id-ID';
    rec.onresult = (ev) => {
      const text = ev.results[0]?.[0]?.transcript?.trim();
      if (text) setPrompt(text);
    };
    rec.onerror = () => toast('Mikrofon tidak dapat dipakai.', 'info');
    try { rec.start(); } catch { toast('Mikrofon tidak dapat dipakai.', 'info'); }
  };

  const sheet = s.mobileSheet === 'parts' || s.mobileSheet === 'layers' || s.mobileSheet === 'props' ? s.mobileSheet : null;
  const [snap, setSnap] = useState<'peek' | 'half' | 'full'>('half');
  const framed = useRef<string | null>(null);
  useEffect(() => {
    const root = document.querySelector('.mv2');
    const open = sheet !== null && !tool;
    if (root instanceof HTMLElement) {
      root.classList.toggle('mv2-sheet-full', open && snap === 'full');
      if (open) root.style.setProperty('--mv2-sheet', snap === 'peek' ? '25%' : snap === 'full' ? '90%' : '50%');
      else root.style.removeProperty('--mv2-sheet');
    }
    const key = open ? snap : 'closed';
    if (framed.current === null) { framed.current = key; return; }
    if (framed.current === key) return;
    framed.current = key;
    const id = requestAnimationFrame(() => {
      const ctl = sceneRef.current;
      ctl?.resize();
      ctl?.frameToCanvas();
    });
    return () => cancelAnimationFrame(id);
  }, [sheet, snap, tool]);

  const send = () => {
    const text = prompt.trim();
    if (!text) return;
    if (s.designDomain === 'architecture' && s.houseScene) {
      const res = executeLocalArchAiCommand(text, s.houseScene, s.selectedArchIds);
      if (res.commands.length) {
        s.applyArchCommandsToStore(res.commands);
        setPrompt('');
        toast(res.reply, 'success');
      } else {
        toast(res.reply || 'Coba perintah seperti: atap pelana, tambah lantai 2, ubah dapur', 'info');
      }
      return;
    }
    toast('Gunakan AI Edit untuk memodifikasi desain.', 'info');
    s.ui({ showAiChat: true });
  };

  return (
    <div className={`mv2-bottom${sheet && !tool ? ` sheet-${snap}` : ''}`} data-mv2="bottom" style={{ transform: keyboard ? `translateY(-${keyboard}px)` : undefined }}>
      {tool ? <DockToolPanel key={tool} tool={tool} ids={s.selectedIds} onClose={() => setTool(null)} /> : panel ? <ExtraPanel panel={panel} onClose={() => setPanel(null)} /> : (<>
        {hasSelection && !sheet && (
          <div className="mv2-chip" data-mv2="chip">
            <span>{chip}</span>
            <button type="button" aria-label="Batalkan pilihan" onClick={() => s.clearSelection()}><X size={18} /></button>
          </div>
        )}
        {history && !sheet && <div className="mv2-history" data-mv2="riwayat">Belum ada riwayat perintah.</div>}
        <form className="mv2-ai" data-mv2="ai" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <button type="button" className="mv2-hit" aria-label="Mikrofon" onClick={listen}><Mic size={20} /></button>
          <input value={prompt} placeholder="Bilang apa yang diubah" aria-label="Bilang apa yang diubah" onChange={(e) => setPrompt(e.target.value)} />
          <button type="submit" className="mv2-hit mv2-send" aria-label="Kirim"><Send size={20} /></button>
        </form>
        {sheet ? (
          <MobileSheet kind={sheet} snap={snap} setSnap={setSnap} onClose={() => s.ui({ mobileSheet: null })} />
        ) : (
          <nav className="mv2-dock" data-mv2="dock" aria-label="Alat">
            {items.map((id) => (
              <button type="button" key={id} className="mv2-dock-btn" onClick={() => onDock(id)}>
                {DOCK[id].icon}<span>{DOCK[id].label}</span>
              </button>
            ))}
          </nav>
        )}
      </>)}
    </div>
  );
}

const SNAPS = [{ id: 'peek', label: 'Sepetak' }, { id: 'half', label: 'Setengah' }, { id: 'full', label: 'Penuh' }] as const;

function MobileSheet({ kind, snap, setSnap, onClose }: { kind: 'parts' | 'layers' | 'props'; snap: 'peek' | 'half' | 'full'; setSnap: (s: 'peek' | 'half' | 'full') => void; onClose: () => void }) {
  const drag = (e: React.PointerEvent) => {
    const startY = e.clientY;
    const start = snap;
    const order = ['peek', 'half', 'full'] as const;
    const up = (ev: PointerEvent) => {
      const dy = startY - ev.clientY;
      let i = order.indexOf(start);
      if (dy > 40) i = Math.min(order.length - 1, i + 1);
      else if (dy < -40) i = Math.max(0, i - 1);
      setSnap(order[i]);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointerup', up);
  };
  return (
    <section className="mv2-sheet" data-mv2="sheet" aria-label={kind === 'parts' ? 'Komponen' : kind === 'props' ? 'Ruang & Fasad' : 'Lapisan'}>
      <div className="mv2-sheet-head">
        <button type="button" className="mv2-handle" aria-label="Geser tinggi panel" onPointerDown={drag} />
        <b>{kind === 'parts' ? 'Komponen' : kind === 'props' ? 'Ruang & Fasad' : 'Lapisan'}</b>
        <div className="mv2-snaps" role="group" aria-label="Tinggi panel">
          {SNAPS.map((item) => (
            <button type="button" key={item.id} className={snap === item.id ? 'on' : ''} aria-label={item.label} aria-pressed={snap === item.id} onClick={() => setSnap(item.id)} />
          ))}
        </div>
        <button type="button" className="mv2-hit" aria-label="Tutup" onClick={onClose}><X size={20} /></button>
      </div>
      <div className="mv2-sheet-body">
        {kind === 'parts' ? <ComponentLibrary embedded /> : kind === 'props' ? <ArchInspectorPanel /> : <LayersPanel embedded sheet />}
      </div>
    </section>
  );
}

type SpeechHandle = {
  lang: string;
  start: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
};
