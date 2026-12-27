import { useState } from 'react';
import {
  BrickWall,
  DoorOpen,
  Home,
  LayoutGrid,
  MousePointer2,
  Orbit,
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
  Grid2X2,
  Lightbulb,
  LightbulbOff,
  Minus,
  Plus,
} from 'lucide-react';
import { useStore, type ArchToolId } from '../../store';
import type { ToolId } from '../../types';
import { autoFurnishScene, detectFurnitureCollisions, polygonBBox2D } from '../../architecture/geometry';
import type { ArchFurnitureKind } from '../../architecture/contract';
import { toast, useIsMobile } from '../ui';
import { ARCH_FURNITURE_OPTIONS } from '../../lib/toolCatalog';
import { fileActions } from './file-actions';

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
  ariaLabel?: string;
}

export function UnifiedToolDock({ viewOnly = false }: { viewOnly?: boolean }) {
  const s = useStore();
  const isMobile = useIsMobile();
  const [flyout, setFlyout] = useState<string | null>(null);
  if (isMobile || s.appMode === 'production') return null;
  const readOnly = viewOnly || s.froyekSession.readOnly || s.shareMode === 'view';
  const isArch = s.designDomain === 'architecture';
  const archTool = s.archTool as ArchToolId;
  const interiorTool = s.tool as ToolId;

  const setArch = (t: ArchToolId) => useStore.getState().ui({ archTool: t });
  const setTool = (t: ToolId) => useStore.getState().setTool(t);
  const startNewKitchen = () => {
    fileActions.newProject('Kitchen Set Baru');
  };
  const addFurniture = (kind: ArchFurnitureKind | 'auto') => {
    const st = useStore.getState();
    if (!st.houseScene) return;
    const selectedRoomId = st.selectedArchIds.find((id) => st.houseScene?.rooms.some((r) => r.id === id));
    const suitableFunctions: Record<ArchFurnitureKind, string[]> = {
      sofa_3: ['ruang_keluarga', 'ruang_tamu'], meja_tamu: ['ruang_keluarga', 'ruang_tamu'],
      meja_makan_4: ['ruang_makan'], meja_makan_6: ['ruang_makan'],
      kasur_queen: ['kamar_utama'], kasur_single: ['kamar_tidur'], lemari_pakaian: ['kamar_utama', 'kamar_tidur'],
      meja_kerja: ['kerja'], kloset: ['kamar_mandi'], wastafel_km: ['kamar_mandi'], shower_screen: ['kamar_mandi'],
      kitchen_set_i: ['dapur'], kitchen_set_l: ['dapur'], kulkas_2p: ['dapur'], mobil_mpv: ['carport'],
      pohon_tropis: ['teras', 'carport'], tanaman_pot: ['teras', 'carport', 'ruang_keluarga'],
    };
    const targetRoom = selectedRoomId
      ? st.houseScene.rooms.find((room) => room.id === selectedRoomId)
      : kind === 'auto'
        ? st.houseScene.rooms.find((room) => !st.houseScene?.furniture.some((f) => f.roomId === room.id))
        : st.houseScene.rooms.find((room) => suitableFunctions[kind].includes(room.fungsi));
    const targetRoomId = targetRoom?.id;
    if (!targetRoomId) {
      toast(kind === 'auto' ? 'Tidak ada ruang kosong untuk furnitur otomatis.' : 'Tidak ditemukan ruang dengan fungsi yang cocok untuk furnitur ini.', 'info');
      return;
    }
    if (kind === 'auto') {
      st.updateHouseScene((scene) => autoFurnishScene(scene, targetRoomId));
      const placed = useStore.getState().houseScene?.furniture.some((f) => f.roomId === targetRoomId);
      toast(placed ? `Furnitur otomatis ditambahkan ke ${targetRoom.name}` : `Tidak ada furnitur yang muat di ${targetRoom.name}`, placed ? 'success' : 'warning');
      return;
    }
    const result = st.applyArchCommandsToStore([{ type: 'add_furniture', roomId: targetRoomId, level: targetRoom.level, kind }]);
    const afterAdd = useStore.getState().houseScene;
    const added = afterAdd?.furniture.at(-1);
    if (!afterAdd || !added) return;

    if (added.roomId) {
      const bounds = polygonBBox2D(targetRoom.polygon);
      const rotations = [0, 90];
      let freePosition: { xM: number; zM: number; rotationDeg: number } | null = null;
      for (const rotationDeg of rotations) {
        const rad = rotationDeg * Math.PI / 180;
        const halfX = (added.wM * Math.abs(Math.cos(rad)) + added.dM * Math.abs(Math.sin(rad))) / 2;
        const halfZ = (added.wM * Math.abs(Math.sin(rad)) + added.dM * Math.abs(Math.cos(rad))) / 2;
        for (let zM = bounds.minZ + halfZ + 0.12; zM <= bounds.maxZ - halfZ - 0.12 && !freePosition; zM += 0.3) {
          for (let xM = bounds.minX + halfX + 0.12; xM <= bounds.maxX - halfX - 0.12; xM += 0.3) {
            const candidateScene = { ...afterAdd, furniture: afterAdd.furniture.map((f) => f.id === added.id ? { ...f, xM, zM, rotationDeg } : f) };
            const collisions = detectFurnitureCollisions(candidateScene);
            if (!collisions.wallCollisions.includes(added.id) && !collisions.doorCollisions.includes(added.id) && !collisions.itemOverlaps.some((pair) => pair.includes(added.id))) {
              freePosition = { xM, zM, rotationDeg };
              break;
            }
          }
        }
        if (freePosition) break;
      }
      if (freePosition) {
        st.updateHouseScene((scene) => ({ ...scene, furniture: scene.furniture.map((f) => f.id === added.id ? { ...f, ...freePosition } : f) }), false);
      }
    }
    st.setArchSelection([added.id]);
    const violations = [...result.violations];
    const placedScene = useStore.getState().houseScene;
    if (placedScene) {
      const collisions = detectFurnitureCollisions(placedScene);
      if (collisions.wallCollisions.includes(added.id)) violations.push(`${added.label} tidak sepenuhnya berada di dalam ${targetRoom.name}.`);
      if (collisions.doorCollisions.includes(added.id)) violations.push(`${added.label} menghalangi area ayun pintu di ${targetRoom.name}.`);
      if (collisions.itemOverlaps.some((pair) => pair.includes(added.id))) violations.push(`${added.label} bertabrakan dengan furnitur lain di ${targetRoom.name}.`);
    }
    if (violations.length) toast(`Ditambahkan ke ${targetRoom.name} dengan catatan: ${violations.join(' ')}`, 'warning');
    else toast(`${added.label} ditambahkan ke ${targetRoom.name}`, 'success');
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
          id: 'cabinet', icon: <Sofa size={17} />, label: 'Kabinet & Perabot', shortcut: 'C', hint: 'Tambah furnitur sesuai fungsi ruang, Magic Kitchen, Impor JSON AI',
          actions: [
            { icon: <Wand2 size={15} />, label: 'Buat Kitchen Set Baru', shortcut: '', onClick: startNewKitchen },
            ...ARCH_FURNITURE_OPTIONS.map((option) => ({ icon: <Sofa size={15} />, label: option.label, shortcut: '', onClick: () => addFurniture(option.kind) })),
            { icon: <Wand2 size={15} />, label: 'Isi Otomatis Ruang Kosong', shortcut: '', onClick: () => addFurniture('auto') },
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
          id: 'camera', icon: <Orbit size={17} />, label: 'Navigasi', shortcut: 'H', hint: 'Hand (H), Orbit (O), Zoom (Z)',
          active: ['hand', 'orbit', 'zoom'].includes(interiorTool),
          actions: [
            { icon: <Move size={15} />, label: 'Hand', shortcut: 'H', active: interiorTool === 'hand', onClick: () => setTool('hand') },
            { icon: <RotateCw size={15} />, label: 'Orbit', shortcut: 'O', active: interiorTool === 'orbit', onClick: () => setTool('orbit') },
            { icon: <Scaling size={15} />, label: 'Zoom', shortcut: 'Z', active: interiorTool === 'zoom', onClick: () => setTool('zoom') },
          ],
        },
      ];
  const setView = (mode: 'perspective' | 'top') => {
    s.ui({ walkthroughMode: false });
    s.setViewMode(mode);
  };
  const zoom = (dir: -1 | 1) => {
    const { zoomRequest } = useStore.getState();
    s.ui({ zoomRequest: { dir, n: zoomRequest.n + 1 } });
  };
  const viewActions: DockAction[] = [
    { icon: <Box size={17} />, label: 'Tampilan 3D', active: s.viewMode === 'perspective', onClick: () => setView('perspective') },
    { icon: <Grid2X2 size={17} />, label: 'Denah 2D', active: s.viewMode === 'top', onClick: () => setView('top') },
    { icon: s.lightsOn ? <Lightbulb size={17} /> : <LightbulbOff size={17} />, label: s.lightsOn ? 'Matikan lampu' : 'Nyalakan lampu', active: s.lightsOn, onClick: s.toggleLights },
    { icon: <Plus size={17} />, label: 'Perbesar', onClick: () => zoom(1) },
    { icon: <Minus size={17} />, label: 'Perkecil', onClick: () => zoom(-1) },
  ];
  const archDoorIds = (s.houseScene?.openings ?? []).filter((item) => item.kind.startsWith('pintu')).map((item) => item.id);
  const archCabinetIds = (s.houseScene?.furniture ?? []).filter((item) => item.cabinetSpec || ['lemari_pakaian', 'kitchen_set_i', 'kitchen_set_l'].includes(item.kind)).map((item) => item.id);
  const hasDoors = isArch ? archDoorIds.length + archCabinetIds.length > 0 : s.items.length > 0;
  const open = hasDoors && (isArch
    ? archDoorIds.every((id) => s.openArchIds.includes(id)) && archCabinetIds.every((id) => s.openCabinetIds.includes(id))
    : s.items.every((item) => s.openIds.includes(item.id)));
  const doorLabel = open ? 'Tutup pintu' : 'Buka pintu';

  return (
    <div className="absolute left-3 top-2 z-30 flex w-12 flex-col items-center gap-0.5 p-1 rounded-2xl shadow-xl backdrop-blur-md" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }} data-testid="unified-tool-dock">
      {!readOnly && slots.map((slot, i) => (
        <div key={slot.id} className="flex flex-col items-center">
          {i > 0 && <div className="w-6 h-px my-0.5" style={{ background: 'var(--border)' }} />}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (slot.actions.length > 1) setFlyout(flyout === slot.id ? null : slot.id);
                else slot.actions[0].onClick();
              }}
              className={`dock-tool flex items-center justify-center w-10 h-8 rounded-xl transition-all ${slot.active ? 'dock-tool-active' : ''}`}
              data-tip={`${slot.label} · [${slot.shortcut}]${slot.hint ? ` — ${slot.hint}` : ''}`}
              data-tip-side="right"
              aria-label={slot.ariaLabel ?? slot.label}
              data-testid={`tool-group-${slot.id}`}
              style={slot.active ? { background: 'rgba(16,185,129,0.14)', color: 'var(--brand-primary)', border: '1px solid rgba(16,185,129,0.35)' } : { color: 'var(--text-secondary)' }}
            >
              {slot.icon}
              {slot.actions.length > 1 && (
                <ChevronsRight size={8} className="absolute bottom-0.5 right-0.5 opacity-60" />
              )}
            </button>
            {flyout === slot.id && slot.actions.length > 1 && (
              <div className="absolute left-12 top-0 z-40 min-w-[190px] max-h-[min(55vh,360px)] overflow-y-auto p-1 rounded-xl shadow-2xl backdrop-blur-md" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>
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
      {viewActions.map((action) => (
        <button key={action.label} type="button" className={`dock-tool flex h-8 w-10 items-center justify-center rounded-xl ${action.active ? 'dock-tool-active' : ''}`}
          data-tip={action.label} data-tip-side="right" aria-label={action.label} aria-pressed={action.active} onClick={action.onClick}>
          {action.icon}
        </button>
      ))}
      <button type="button" className={`dock-tool flex h-8 w-10 items-center justify-center rounded-xl ${open ? 'dock-tool-active' : ''}`}
        aria-label={doorLabel} aria-pressed={open} data-tip={doorLabel} data-tip-side="right" data-testid="toggle-all-doors"
        disabled={!hasDoors}
        onClick={s.toggleAllDoors}>
        <DoorOpen size={17} />
      </button>
    </div>
  );
}
