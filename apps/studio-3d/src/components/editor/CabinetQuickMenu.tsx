import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Copy, DoorOpen, Grip, Palette, Ruler, Settings2, Trash2, X } from 'lucide-react';
import { useStore } from '../../store';
import type { ItemPatch } from '../../store';
import { resizeEdge, rowOf } from '../../engine/walls';
import { sceneRef } from './Viewport';
import { ColorPicker, Field, Select } from '../ui';
import { HANDLE_TYPES } from '../../lib/constants';
import type { HandleType, Item } from '../../types';

type QuickMenuPref = { mode: 'float' | 'docked'; x: number; y: number };
type Group = 'color' | 'edit' | 'size' | 'type' | 'selection';
const PREF_KEY = 'intero_quickMenu';
const defaultPref: QuickMenuPref = { mode: 'float', x: 24, y: 96 };

function clampPosition(pref: QuickMenuPref, width = window.innerWidth, height = window.innerHeight): QuickMenuPref {
  return { ...pref, x: Math.max(8, Math.min(pref.x, width - 320)), y: Math.max(48, Math.min(pref.y, height - 360)) };
}

function readPref(): QuickMenuPref {
  try {
    const saved = JSON.parse(localStorage.getItem(PREF_KEY) || 'null') as Partial<QuickMenuPref> | null;
    if (saved && (saved.mode === 'float' || saved.mode === 'docked')) return clampPosition({ ...defaultPref, ...saved });
  } catch { /* use the default preference */ }
  return defaultPref;
}

export function CabinetQuickMenu({ id, selectedIds, point, onClose, toolbarRef }: {
  id: string; selectedIds: string[]; point?: { x: number; y: number }; onClose: () => void; toolbarRef: React.RefObject<HTMLElement | null>;
}) {
  const item = useStore((state) => state.items.find((entry) => entry.id === id));
  const [pref, setPref] = useState(() => {
    const saved = readPref();
    return saved.mode === 'docked' || !point ? saved : clampPosition({ ...saved, x: point.x + 12, y: point.y + 12 });
  });
  const [group, setGroup] = useState<Group>('selection');
  const width = 320;
  const headerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const resize = useRef<{ original: Item; wall: NonNullable<Item['wallId']>; startX: number; patch: Partial<Item> } | null>(null);
  const readOnly = useStore((state) => state.shareMode === 'view' || state.froyekSession.readOnly);

  useEffect(() => {
    const update = () => setPref((current) => clampPosition(current));
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  useEffect(() => {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch { /* storage is optional */ }
  }, [pref]);

  const beginResize = (edge: 'start' | 'end', event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!item?.wallId || readOnly || item.locked) return;
    const wall = useStore.getState().walls.find((entry) => entry.id === item.wallId);
    if (!wall) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = event.currentTarget.closest('[role="dialog"]')?.getBoundingClientRect();
    const startPointer = wall.start.x !== wall.end.x ? event.clientX : event.clientY;
    const startCoordinate = wall.start.x !== wall.end.x ? wall.start.x : wall.start.z;
    const endCoordinate = wall.start.x !== wall.end.x ? wall.end.x : wall.end.z;
    const worldPerPixel = Math.hypot(endCoordinate - startCoordinate, wall.end.x !== wall.start.x ? wall.end.z - wall.start.z : 0) / Math.max(1, wall.start.x !== wall.end.x ? (bounds?.width ?? 1) : (bounds?.height ?? 1));
    const initialX = startPointer;
    const state = useStore.getState();
    const original = state.items.find((entry) => entry.id === id);
    if (!original || original.locked || state.shareMode === 'view' || state.froyekSession.readOnly) return;
    resize.current = { original, wall: wall.id, startX: initialX, patch: {} };
    const move = (next: PointerEvent) => {
      const current = resize.current;
      if (!current) return;
      const latest = useStore.getState();
      if (latest.shareMode === 'view' || latest.froyekSession.readOnly || latest.items.find((entry) => entry.id === id)?.locked) {
        useStore.setState((now) => ({ items: now.items.map((entry) => entry.id === id ? current.original : entry) }));
        resize.current = null;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        return;
      }
      const latestWall = latest.walls.find((entry) => entry.id === current.wall);
      if (!latestWall) return;
      const anchorItems = latest.items.map((entry) => entry.id === id ? current.original : entry);
      const pointer = latestWall.start.x !== latestWall.end.x ? next.clientX : next.clientY;
      const patch = resizeEdge(anchorItems, latestWall, id, edge, (pointer - current.startX) * worldPerPixel);
      current.patch = patch;
      useStore.setState((now) => ({ items: now.items.map((entry) => entry.id === id ? { ...current.original, ...patch, dims: { ...current.original.dims, ...patch.dims }, position: { ...current.original.position, ...patch.position } } : entry), dirty: true }));
    };
    const cancel = () => {
      const current = resize.current;
      if (current) useStore.setState((now) => ({ items: now.items.map((entry) => entry.id === id ? current.original : entry) }));
      resize.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    const up = () => {
      const current = resize.current;
      const latest = useStore.getState();
      const currentItem = latest.items.find((entry) => entry.id === id);
      if (current && current.patch.dims && currentItem && !currentItem.locked && latest.shareMode !== 'view' && !latest.froyekSession.readOnly) {
        const finalItem = { ...current.original, ...current.patch, dims: { ...current.original.dims, ...current.patch.dims }, position: { ...current.original.position, ...current.patch.position } };
        useStore.setState((now) => ({ items: now.items.map((entry) => entry.id === id ? current.original : entry) }));
        useStore.getState().pushHistory();
        useStore.setState((now) => ({ items: now.items.map((entry) => entry.id === id ? finalItem : entry), dirty: true }));
      }
      resize.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  useEffect(() => {
    if (readOnly || item?.locked) {
      const current = resize.current;
      if (current) useStore.setState((state) => ({ items: state.items.map((entry) => entry.id === id ? current.original : entry) }));
      resize.current = null;
    }
  }, [id, item?.locked, readOnly]);

  if (!item) return null;
  const docked = pref.mode === 'docked';
  const close = () => { if (resize.current) return; onClose(); };
  const apply = (patch: ItemPatch) => {
    const state = useStore.getState();
    if (state.shareMode !== 'view' && !state.froyekSession.readOnly && !state.items.find((entry) => entry.id === id)?.locked) state.patchItems([id], patch);
  };
  const beginMove = (event: React.PointerEvent) => {
    if ((event.target as HTMLElement).closest('button')) return;
    drag.current = { x: event.clientX, y: event.clientY, left: pref.x, top: pref.y };
    const move = (next: PointerEvent) => {
      const current = drag.current;
      if (!current) return;
      const nextPref = clampPosition({ mode: 'float', x: current.left + next.clientX - current.x, y: current.top + next.clientY - current.y });
      const toolbar = toolbarRef.current?.getBoundingClientRect();
      const dock = toolbar && next.clientX >= toolbar.left && next.clientX <= toolbar.right && Math.abs(next.clientY - toolbar.top) <= 36;
      setPref({ ...nextPref, mode: dock ? 'docked' : 'float' });
    };
    const up = () => {
      drag.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const menu = <section data-testid="cabinet-quick-menu" role="dialog" aria-label={`Menu cepat ${item.name}`} className="rounded-xl shadow-2xl overflow-hidden" style={{ position: docked ? 'relative' : 'fixed', left: docked ? undefined : pref.x, top: docked ? undefined : pref.y, width, maxWidth: 'calc(100vw - 16px)', maxHeight: 'min(70vh, 560px)', zIndex: 620, background: 'var(--bg-panel)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
    <div ref={headerRef} onPointerDown={beginMove} className="flex items-center gap-2 px-3 py-2 cursor-grab" style={{ borderBottom: '1px solid var(--border)', touchAction: 'none' }}><Grip size={15} /><strong className="flex-1 truncate text-[12px]">{selectedIds.length > 1 ? `${selectedIds.length} kabinet terpilih` : item.name}</strong><button type="button" className="icon-btn" aria-label="Tutup menu kabinet" onClick={close}><X size={14} /></button></div>
    <div role="tablist" aria-label="Grup menu kabinet" className="grid grid-cols-5 gap-1 p-2" style={{ borderBottom: '1px solid var(--border)' }}>
       {([{ id: 'selection', label: 'Pilihan', icon: Grip }, { id: 'color', label: 'Warna', icon: Palette }, { id: 'edit', label: 'Edit', icon: Settings2 }, { id: 'size', label: 'Ukuran', icon: Ruler }, { id: 'type', label: 'Jenis', icon: Copy }] as const).map(({ id: key, label, icon: Icon }) => <button key={key} type="button" role="tab" aria-label={label} title={label} aria-selected={group === key} className="btn btn-secondary btn-sm px-2" onClick={() => setGroup(key)}><Icon size={15} /></button>)}
    </div>
    <div className="p-3 flex flex-col gap-2 overflow-y-auto" style={{ maxHeight: 390 }}>
      {group === 'selection' && <>
        <div className="mono text-xs">{item.dims.w} × {item.dims.d} × {item.dims.h} mm</div>
        <div className="flex flex-wrap gap-1">
          <button type="button" className="btn btn-sm btn-secondary" disabled={!item.wallId} onClick={() => {
            const state = useStore.getState();
            state.setSelection(state.items.filter((entry) => entry.wallId === item.wallId && rowOf(entry) === rowOf(item)).map((entry) => entry.id));
          }}>Pilih baris</button>
          <button type="button" className="btn btn-sm btn-secondary" disabled={!item.wallId} onClick={() => {
            const state = useStore.getState();
            state.setSelection(state.items.filter((entry) => entry.wallId === item.wallId).map((entry) => entry.id));
          }}>Pilih dinding</button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => sceneRef.current?.focus(selectedIds)}>Fokus</button>
          <button type="button" className="btn btn-sm btn-secondary" data-testid="hud-toggle-cabinet-door" onClick={() => useStore.getState().toggleOpenMode()}><DoorOpen size={13} /> Pintu</button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setPref({ ...pref, mode: docked ? 'float' : 'docked' })}>{docked ? 'Lepas dari toolbar' : 'Pasang ke toolbar'}</button>
          <button type="button" className="btn btn-sm btn-secondary" disabled={readOnly} onClick={() => useStore.getState().patchItems(selectedIds, { visible: !item.visible })}>{item.visible ? 'Sembunyikan' : 'Tampilkan'}</button>
          <button type="button" className="btn btn-sm btn-secondary" disabled={readOnly} onClick={() => useStore.getState().patchItems(selectedIds, { locked: !item.locked })}>{item.locked ? 'Buka kunci' : 'Kunci'}</button>
        </div>
      </>}
       {group === 'color' && <><fieldset disabled={readOnly || item.locked} className="contents"><ColorPicker label="Warna luar" value={item.materials.doorColor} onChange={(value, commit) => { if (commit) apply({ materials: { ...item.materials, doorColor: value } }); }} /><ColorPicker label="Warna dalam" value={item.materials.bodyColor} onChange={(value, commit) => { if (commit) apply({ materials: { ...item.materials, bodyColor: value, bodyFollowsDoor: false } }); }} /><Field label="Material pintu" inline><Select value={item.materials.doorMaterial} onChange={(value) => apply({ materials: { ...item.materials, doorMaterial: value as Item['materials']['doorMaterial'] } })} options={(['HPL', 'Duco', 'PVC', 'ACP', 'Solid Wood', 'Glass'] as const).map((value) => ({ value, label: value }))} /></Field></fieldset></>}
      {group === 'edit' && <><button type="button" className="menu-item" onClick={() => { useStore.getState().toggleItemDoor(id); onClose(); }}><DoorOpen size={15} />Buka / tutup pintu ini</button><button type="button" className="menu-item" disabled={readOnly || item.locked} onClick={() => { useStore.getState().duplicateItems(useStore.getState().items.filter((entry) => selectedIds.includes(entry.id) && !entry.locked).map((entry) => entry.id)); onClose(); }}><Copy size={15} />Duplikat</button><button type="button" className="menu-item" onClick={() => { window.dispatchEvent(new CustomEvent('studio:open-setting', { detail: { id: 'object-dimensions', category: 'transform', label: 'Ukuran objek' } })); onClose(); }}><Settings2 size={15} />Semua properti</button><button type="button" className="menu-item danger" disabled={readOnly || item.locked} onClick={() => { useStore.getState().removeItems(useStore.getState().items.filter((entry) => selectedIds.includes(entry.id) && !entry.locked).map((entry) => entry.id)); onClose(); }}><Trash2 size={15} />Hapus</button></>}
        {group === 'size' && <><div className="flex gap-2"><button type="button" data-resize-edge="start" onPointerDown={(event) => beginResize('start', event)} className="btn btn-secondary btn-sm flex-1" disabled={readOnly || item.locked || !item.wallId}>Geser tepi kiri</button><button type="button" data-resize-edge="end" onPointerDown={(event) => beginResize('end', event)} className="btn btn-secondary btn-sm flex-1" disabled={readOnly || item.locked || !item.wallId}>Geser tepi kanan</button></div><Field label="Lebar (mm)" inline><input className="input w-24" type="number" min={150} step={10} value={Math.round(item.dims.w)} disabled={readOnly || item.locked} onChange={(event) => { const wall = useStore.getState().walls.find((entry) => entry.id === item.wallId); if (wall) apply(resizeEdge(useStore.getState().items, wall, id, 'end', Number(event.target.value) - item.dims.w)); else apply({ dims: { ...item.dims, w: Number(event.target.value) } }); }} /></Field><Field label="Tinggi (mm)" inline><input className="input w-24" type="number" min={100} step={10} value={Math.round(item.dims.h)} disabled={readOnly || item.locked} onChange={(event) => apply({ dims: { ...item.dims, h: Number(event.target.value) } })} /></Field><Field label="Dalam (mm)" inline><input className="input w-24" type="number" min={100} step={10} value={Math.round(item.dims.d)} disabled={readOnly || item.locked} onChange={(event) => apply({ dims: { ...item.dims, d: Number(event.target.value) } })} /></Field><Field label="Elevasi (mm)" inline><input className="input w-24" type="number" step={10} value={Math.round(item.position.y)} disabled={readOnly || item.locked} onChange={(event) => apply({ position: { ...item.position, y: Number(event.target.value) } })} /></Field><Field label="Rotasi (°)" inline><input className="input w-24" type="number" step={1} value={Math.round(item.rotationY ?? 0)} disabled={readOnly || item.locked} onChange={(event) => apply({ rotationY: Number(event.target.value) })} /></Field><Field label="Posisi X (mm)" inline><input className="input w-24" type="number" step={10} value={Math.round(item.position.x)} disabled={readOnly || item.locked} onChange={(event) => apply({ position: { ...item.position, x: Number(event.target.value) } })} /></Field><Field label="Posisi Z (mm)" inline><input className="input w-24" type="number" step={10} value={Math.round(item.position.z)} disabled={readOnly || item.locked} onChange={(event) => apply({ position: { ...item.position, z: Number(event.target.value) } })} /></Field></>}
      {group === 'type' && <><Field label="Jumlah pintu" inline><Select value={String(item.config.doorCount ?? 1)} onChange={(value) => apply({ config: { doorCount: Number(value) as 0 | 1 | 2, openShelf: value === '0' } })} options={[{ value: '0', label: 'Tanpa pintu' }, { value: '1', label: '1 pintu' }, { value: '2', label: '2 pintu' }]} /></Field><Field label="Jenis handle" inline><Select value={item.materials.handleType} onChange={(value) => apply({ materials: { ...item.materials, handleType: value as HandleType } })} options={Object.entries(HANDLE_TYPES).map(([value, label]) => ({ value, label }))} /></Field><Field label="Ambalan" inline><Select value={String(item.config.shelfCount ?? 2)} onChange={(value) => apply({ config: { shelfCount: Number(value) } })} options={[0, 1, 2, 3, 4].map((value) => ({ value: String(value), label: value ? `${value} ambalan` : 'Tanpa ambalan' }))} /></Field><Field label="Aksesori" inline><Select value={item.config.leftAccessory ?? 'shelf'} onChange={(value) => apply({ config: { leftAccessory: value as Item['config']['leftAccessory'] } })} options={['shelf', 'gas_rack', 'magiccom_rack', 'sink', 'cooktop', 'spice_rack'].map((value) => ({ value, label: value }))} /></Field></>}
    </div>
  </section>;
  return docked ? createPortal(menu, toolbarRef.current ?? document.body) : createPortal(menu, document.body);
}
