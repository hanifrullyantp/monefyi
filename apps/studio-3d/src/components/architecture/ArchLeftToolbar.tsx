import {
  BrickWall,
  DoorOpen,
  LayoutGrid,
  MousePointer2,
  Move,
  PaintBucket,
  Ruler,
  Sofa,
  SquarePlus,
  Wand2,
} from 'lucide-react';
import { useStore, type ArchToolId } from '../../store';
import { autoFurnishScene } from '../../architecture/geometry';
import { toast, useIsMobile } from '../ui';

const ARCH_TOOLS: {
  id: ArchToolId;
  icon: React.ReactNode;
  label: string;
  key: string;
  easy?: boolean;
}[] = [
  { id: 'select', icon: <MousePointer2 size={18} />, label: 'Pilih & Klik Elemen', key: 'V', easy: true },
  { id: 'draw_room', icon: <SquarePlus size={18} />, label: 'Gambar Ruang Baru (2 titik)', key: 'Shift+R', easy: true },
  { id: 'draw_wall', icon: <BrickWall size={18} />, label: 'Gambar Dinding (2 titik)', key: 'W' },
  { id: 'place_door', icon: <DoorOpen size={18} />, label: 'Pasang Pintu (klik dinding)', key: 'D', easy: true },
  { id: 'place_window', icon: <LayoutGrid size={18} />, label: 'Pasang Jendela (klik dinding)', key: 'J', easy: true },
  { id: 'move', icon: <Move size={18} />, label: 'Geser Ruang / Furnitur', key: 'M', easy: true },
  { id: 'tape', icon: <Ruler size={18} />, label: 'Meteran Ukur (2 titik)', key: 'T' },
  { id: 'paint', icon: <PaintBucket size={18} />, label: 'Terapkan Material Ruang', key: 'B' },
];

export function ArchLeftToolbar() {
  const s = useStore();
  const isMobile = useIsMobile();
  if (isMobile || s.designDomain !== 'architecture' || s.shareMode === 'view') return null;

  const isEasy = s.uiMode === 'simple';
  const tools = isEasy ? ARCH_TOOLS.filter((t) => t.easy) : ARCH_TOOLS;

  return (
    <div
      className="float-panel panel rounded-2xl flex flex-col items-center gap-1 p-1.5 no-select"
      style={{ left: 12, top: 12, zIndex: 25 }}
    >
      <div className="text-[9px] font-bold uppercase tracking-wider px-1 py-0.5" style={{ color: 'var(--text-tertiary)' }}>
        {isEasy ? 'Mudah' : 'Arsitek'}
      </div>
      {tools.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`icon-btn ${s.archTool === t.id ? 'active' : ''}`}
          style={{ width: 34, height: 34 }}
          data-tip={`${t.label} (${t.key})`}
          data-tip-side="right"
          aria-label={t.label}
          onClick={() => {
            s.ui({ archTool: t.id });
            if (t.id === 'draw_wall') toast('Klik 2 titik di lantai untuk menggambar dinding (atau ketik panjang dalam meter)', 'info');
            else if (t.id === 'draw_room') toast('Klik 2 sudut diagonal untuk membuat ruang baru', 'info');
            else if (t.id === 'place_door' || t.id === 'place_window') toast(`Klik dinding mana saja untuk memasang ${t.id === 'place_door' ? 'pintu' : 'jendela'}`, 'info');
          }}
        >
          {t.icon}
        </button>
      ))}
      <div className="divider-h w-6 my-0.5" />
      <button
        type="button"
        className="icon-btn"
        style={{ width: 34, height: 34 }}
        data-tip="Isi Furnitur Otomatis Seluruh Rumah"
        data-tip-side="right"
        onClick={() => {
          s.updateHouseScene((prev) => autoFurnishScene(prev));
          toast('Furnitur otomatis ditata sesuai fungsi tiap ruang', 'success');
        }}
      >
        <Sofa size={18} />
      </button>
      <button
        type="button"
        className="icon-btn"
        style={{ width: 34, height: 34 }}
        data-tip="Wizard Rumah Baru (10 detik)"
        data-tip-side="right"
        onClick={() => s.ui({ showHouseWizard: true })}
      >
        <Wand2 size={18} />
      </button>
    </div>
  );
}

