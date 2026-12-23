import { useState } from 'react';
import {
  BrickWall,
  DoorOpen,
  Home,
  LayoutGrid,
  MousePointer2,
  Move,
  PaintBucket,
  RotateCw,
  Ruler,
  Scaling,
  Sofa,
  SquarePlus,
  Wand2,
  FileCode2,
  Box,
  ChevronsRight,
} from 'lucide-react';
import { useStore, type ArchToolId } from '../../store';
import type { ToolId } from '../../types';
import { autoFurnishScene } from '../../architecture/geometry';
import { isSimpleShellActive } from '../../lib/simple-shell-flag';
import { toast, useIsMobile } from '../ui';

interface DockAction {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  hint?: string;
  active?: boolean;
  onClick: () => void;
}

interface DockSlot {
  id: string;
  icon: React.ReactNode;
  label: string;
  shortcut: string;
  hint: string;
  active?: boolean;
  actions: DockAction[];
}

export function UnifiedToolDock() {
  const s = useStore();
  const isMobile = useIsMobile();
  const [flyout, setFlyout] = useState<string | null>(null);
  if (isMobile || s.appMode === 'production' || isSimpleShellActive(s.uiMode)) return null;
  const readOnly = s.froyekSession.readOnly || s.shareMode === 'view';
  const isArch = s.designDomain === 'architecture';
  const archTool = s.archTool as ArchToolId;
  const interiorTool = s.tool as ToolId;

  const setArch = (t: ArchToolId) => useStore.getState().ui({ archTool: t });
  const setTool = (t: ToolId) => useStore.getState().setTool(t);
  const startNewKitchen = () => {
    const st = useStore.getState();
    st.setDesignDomain('interior');
    st.newProject('Kitchen Set Baru');
    st.ui({ showWizard: true, showHouseWizard: false, resetViewRequest: st.resetViewRequest + 1 });
  };
  const addFurniture = () => {
    const st = useStore.getState();
    if (!st.houseScene) return;
    const selectedRoomId = st.selectedArchIds.find((id) => st.houseScene?.rooms.some((r) => r.id === id));
    const targetRoomId = selectedRoomId && !st.houseScene.furniture.some((f) => f.roomId === selectedRoomId)
      ? selectedRoomId
      : st.houseScene.rooms.find((room) => !st.houseScene?.furniture.some((f) => f.roomId === room.id))?.id;
    if (!targetRoomId) {
      toast('Semua ruang sudah memiliki furnitur', 'info');
      return;
    }
    st.updateHouseScene((scene) => autoFurnishScene(scene, targetRoomId));
    toast('Furnitur ditambahkan ke ruang kosong', 'success');
  };

  const slots: DockSlot[] = isArch
    ? [
        {
          id: 'select', icon: <MousePointer2 size={17} />, label: 'Pilih', shortcut: 'V', hint: 'Klik objek; klik-ganda kabinet untuk buka/tutup pintu',
          active: archTool === 'select',
          actions: [{ icon: <MousePointer2 size={15} />, label: 'Pilih', shortcut: 'V', active: archTool === 'select', onClick: () => setArch('select') }],
        },
        {
          id: 'room', icon: <SquarePlus size={17} />, label: 'Ruang & Dinding', shortcut: 'R', hint: 'Gambar ruang, sekat dinding, atau buka Wizard Rumah',
          active: archTool === 'draw_room' || archTool === 'draw_wall',
          actions: [
            { icon: <SquarePlus size={15} />, label: 'Gambar Ruang', shortcut: 'R', active: archTool === 'draw_room', onClick: () => setArch('draw_room') },
            { icon: <BrickWall size={15} />, label: 'Sekat Dinding', shortcut: 'W', active: archTool === 'draw_wall', onClick: () => setArch('draw_wall') },
            { icon: <Home size={15} />, label: 'Wizard Rumah', shortcut: '', onClick: () => useStore.getState().ui({ showHouseWizard: true }) },
          ],
        },
        {
          id: 'opening', icon: <DoorOpen size={17} />, label: 'Bukaan', shortcut: 'D', hint: 'Pasang pintu & jendela menempel dinding terdekat',
          active: archTool === 'place_door' || archTool === 'place_window',
          actions: [
            { icon: <DoorOpen size={15} />, label: 'Pintu', shortcut: 'D', active: archTool === 'place_door', onClick: () => setArch('place_door') },
            { icon: <LayoutGrid size={15} />, label: 'Jendela', shortcut: 'J', active: archTool === 'place_window', onClick: () => setArch('place_window') },
          ],
        },
        {
          id: 'cabinet', icon: <Sofa size={17} />, label: 'Kabinet & Perabot', shortcut: 'C', hint: 'Buat kitchen set baru, tambah furnitur, impor JSON AI',
          actions: [
            { icon: <Wand2 size={15} />, label: 'Buat Kitchen Set Baru', shortcut: '', onClick: startNewKitchen },
            { icon: <Sofa size={15} />, label: 'Tambah Furnitur', shortcut: '', onClick: addFurniture },
            { icon: <FileCode2 size={15} />, label: 'Impor JSON (AI)', shortcut: '', onClick: () => useStore.getState().ui({ showImportJson: true }) },
          ],
        },
        {
          id: 'transform', icon: <Move size={17} />, label: 'Transformasi', shortcut: 'M', hint: 'Geser, putar objek',
          active: archTool === 'move' || archTool === 'rotate',
          actions: [
            { icon: <Move size={15} />, label: 'Geser', shortcut: 'M', active: archTool === 'move', onClick: () => setArch('move') },
            { icon: <RotateCw size={15} />, label: 'Putar', shortcut: 'Q', active: archTool === 'rotate', onClick: () => setArch('rotate') },
          ],
        },
        {
          id: 'measure', icon: <Ruler size={17} />, label: 'Ukur & Dimensi', shortcut: 'T', hint: 'Meteran presisi 2 titik',
          active: archTool === 'tape',
          actions: [{ icon: <Ruler size={15} />, label: 'Meteran Ukur', shortcut: 'T', active: archTool === 'tape', onClick: () => setArch('tape') }],
        },
        {
          id: 'material', icon: <PaintBucket size={17} />, label: 'Material & Cat', shortcut: 'B', hint: 'Terapkan material ruang',
          active: archTool === 'paint',
          actions: [{ icon: <PaintBucket size={15} />, label: 'Material Ruang', shortcut: 'B', active: archTool === 'paint', onClick: () => setArch('paint') }],
        },
      ]
    : [
        {
          id: 'select', icon: <MousePointer2 size={17} />, label: 'Pilih', shortcut: 'V', hint: 'Pilih & klik-ganda objek untuk buka/tutup pintu',
          active: interiorTool === 'select',
          actions: [
            { icon: <MousePointer2 size={15} />, label: 'Pilih', shortcut: 'V', active: interiorTool === 'select', onClick: () => setTool('select') },
            { icon: <Box size={15} />, label: 'Buka/Tutup Pintu', shortcut: 'O', onClick: () => useStore.getState().toggleAllDoors() },
          ],
        },
        {
          id: 'library', icon: <Sofa size={17} />, label: 'Kabinet & Perabot', shortcut: 'C', hint: 'Library komponen, kabinet & perabot',
          actions: [{ icon: <LayoutGrid size={15} />, label: 'Library Komponen', shortcut: 'K', onClick: () => useStore.getState().ui({ showLibrary: !useStore.getState().showLibrary }) }],
        },
        {
          id: 'transform', icon: <Move size={17} />, label: 'Transformasi', shortcut: 'M', hint: 'Geser (M), Putar (Q), Skala (S)',
          active: ['move', 'rotate', 'scale'].includes(interiorTool),
          actions: [
            { icon: <Move size={15} />, label: 'Geser', shortcut: 'M', active: interiorTool === 'move', onClick: () => setTool('move') },
            { icon: <RotateCw size={15} />, label: 'Putar', shortcut: 'Q', active: interiorTool === 'rotate', onClick: () => setTool('rotate') },
            { icon: <Scaling size={15} />, label: 'Skala', shortcut: 'S', active: interiorTool === 'scale', onClick: () => setTool('scale') },
          ],
        },
        {
          id: 'measure', icon: <Ruler size={17} />, label: 'Ukur & Dimensi', shortcut: 'T', hint: 'Meteran (T), Garis Dimensi (D), Busur Derajat (Shift+P)',
          active: ['tape', 'dimension', 'protractor'].includes(interiorTool),
          actions: [
            { icon: <Ruler size={15} />, label: 'Meteran Presisi', shortcut: 'T', active: interiorTool === 'tape', onClick: () => setTool('tape') },
            { icon: <Move size={15} />, label: 'Garis Dimensi', shortcut: 'D', active: interiorTool === 'dimension', onClick: () => setTool('dimension') },
            { icon: <RotateCw size={15} />, label: 'Busur Derajat', shortcut: '⇧P', active: interiorTool === 'protractor', onClick: () => setTool('protractor') },
          ],
        },
        {
          id: 'material', icon: <PaintBucket size={17} />, label: 'Material & Cat', shortcut: 'B', hint: 'Ember Cat (B) & Eyedropper (I)',
          active: interiorTool === 'paint' || interiorTool === 'eyedropper',
          actions: [
            { icon: <PaintBucket size={15} />, label: 'Ember Cat', shortcut: 'B', active: interiorTool === 'paint', onClick: () => setTool('paint') },
            { icon: <Box size={15} />, label: 'Eyedropper', shortcut: 'I', active: interiorTool === 'eyedropper', onClick: () => setTool('eyedropper') },
          ],
        },
        {
          id: 'camera', icon: <MousePointer2 size={17} />, label: 'Navigasi', shortcut: 'H', hint: 'Hand (H), Orbit (O), Zoom (Z)',
          active: ['hand', 'orbit', 'zoom'].includes(interiorTool),
          actions: [
            { icon: <Move size={15} />, label: 'Hand', shortcut: 'H', active: interiorTool === 'hand', onClick: () => setTool('hand') },
            { icon: <RotateCw size={15} />, label: 'Orbit', shortcut: 'O', active: interiorTool === 'orbit', onClick: () => setTool('orbit') },
            { icon: <Scaling size={15} />, label: 'Zoom', shortcut: 'Z', active: interiorTool === 'zoom', onClick: () => setTool('zoom') },
          ],
        },
      ];

  const activeSlot = slots.find((sl) => flyout === sl.id) ?? null;

  return (
    <div className="absolute left-3 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-0.5 p-1 rounded-2xl shadow-xl backdrop-blur-md" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }} data-testid="unified-tool-dock">
      {slots.map((slot, i) => (
        <div key={slot.id} className="flex flex-col items-center">
          {i > 0 && <div className="w-6 h-px my-0.5" style={{ background: 'var(--border)' }} />}
          <div className="relative">
            <button
              type="button"
              disabled={readOnly}
              onClick={() => {
                if (slot.actions.length > 1) setFlyout(flyout === slot.id ? null : slot.id);
                else slot.actions[0].onClick();
              }}
              className={`dock-tool flex items-center justify-center w-10 h-10 rounded-xl transition-all ${slot.active ? 'dock-tool-active' : ''}`}
              data-tip={`${slot.label} · [${slot.shortcut}]${slot.hint ? ` — ${slot.hint}` : ''}`}
              aria-label={slot.label}
              style={slot.active ? { background: 'rgba(16,185,129,0.14)', color: 'var(--brand-primary)', border: '1px solid rgba(16,185,129,0.35)' } : { color: 'var(--text-secondary)' }}
            >
              {slot.icon}
              {slot.actions.length > 1 && (
                <ChevronsRight size={8} className="absolute bottom-0.5 right-0.5 opacity-60" />
              )}
            </button>
            {flyout === slot.id && slot.actions.length > 1 && (
              <div className="absolute left-12 top-0 z-40 min-w-[190px] p-1 rounded-xl shadow-2xl backdrop-blur-md" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>
                {slot.actions.map((a, ai) => (
                  <div key={`${slot.id}-act-${ai}`}>
                    {ai > 0 && <div className="h-px my-0.5" style={{ background: 'var(--border)' }} />}
                    <button
                      type="button"
                      className={`menu-item w-full ${a.active ? 'text-emerald-600 font-bold' : ''}`}
                      onClick={() => { a.onClick(); setFlyout(null); }}
                    >
                      {a.icon}
                      <span className="flex-1 text-left">{a.label}</span>
                      {a.shortcut && <span className="kbd">{a.shortcut}</span>}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
      {activeSlot && <div className="hidden" />}
    </div>
  );
}
