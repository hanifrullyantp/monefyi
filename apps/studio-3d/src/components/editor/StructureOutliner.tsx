import { useStore } from '../../store';
import { sceneRef } from './Viewport';
import { Home, Sofa, Box, Focus } from 'lucide-react';
import type { Pt2D } from '../../architecture/contract';

function polygonAreaM2(poly: Pt2D[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p.x * q.z - q.x * p.z;
  }
  return Math.abs(a) / 2;
}

export function StructureOutliner({ embedded = true }: { embedded?: boolean }) {
  const s = useStore();
  const isArch = s.designDomain === 'architecture';
  const hs = s.houseScene;

  const Row = ({ icon, label, meta, onClick, onFocus, active }: { icon: React.ReactNode; label: string; meta?: string; onClick: () => void; onFocus?: () => void; active: boolean }) => (
    <div className="flex items-center gap-1 px-1.5 py-1 rounded-lg" style={active ? { background: 'rgba(16,185,129,0.12)' } : undefined}>
      <button type="button" className="flex items-center gap-2 flex-1 min-w-0 text-left text-[12px]" onClick={onClick}>
        <span style={{ color: active ? 'var(--brand-primary)' : 'var(--text-tertiary)' }}>{icon}</span>
        <span className="truncate flex-1">{label}</span>
        {meta && <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-tertiary)' }}>{meta}</span>}
      </button>
      {onFocus && (
        <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} title="Fokus kamera ke objek" onClick={() => { onClick(); onFocus(); }}>
          <Focus size={12} />
        </button>
      )}
    </div>
  );

  if (isArch && hs) {
    return (
      <div className={embedded ? 'p-2 flex flex-col gap-1 overflow-y-auto h-full' : 'p-2 flex flex-col gap-1'} data-testid="structure-outliner">
        <div className="label px-1 pt-1">Rumah · {hs.rooms.length} Ruang · {hs.furniture.length} Unit</div>
        {hs.levels.map((lv) => (
          <div key={lv.index} className="flex flex-col gap-0.5">
            <div className="text-[11px] font-bold px-1.5 py-0.5" style={{ color: 'var(--text-secondary)' }}>Lantai {lv.index + 1}</div>
            {hs.rooms.filter((r) => r.level === lv.index).map((r) => (
              <Row key={r.id} icon={<Home size={13} />} label={r.name} meta={`${polygonAreaM2(r.polygon).toFixed(1)} m²`} active={s.selectedArchIds.includes(r.id)} onClick={() => s.setArchSelection([r.id])} onFocus={() => sceneRef.current?.focus([r.id])} />
            ))}
          </div>
        ))}
        <div className="label px-1 pt-2">Kabinet & Furnitur</div>
        {hs.furniture.map((f) => (
          <Row key={f.id} icon={<Sofa size={13} />} label={f.label} meta={`${f.wM.toFixed(2)} m`} active={s.selectedArchIds.includes(f.id)} onClick={() => s.setArchSelection([f.id])} onFocus={() => sceneRef.current?.focus([f.id])} />
        ))}
        {hs.furniture.length === 0 && <div className="text-[11px] px-1.5 py-1" style={{ color: 'var(--text-tertiary)' }}>Belum ada kabinet. Buka Impor JSON atau Magic Kitchen dari dock.</div>}
      </div>
    );
  }

  return (
    <div className="p-2 flex flex-col gap-1 overflow-y-auto h-full" data-testid="structure-outliner">
      <div className="label px-1 pt-1">Scene · {s.items.length} Item</div>
      {s.items.map((i, idx) => (
        <Row key={i.id} icon={<Box size={14} />} label={`${idx + 1}. ${i.name}`} meta={`${(i.dims.w / 1000).toFixed(2)} m`} active={s.selectedIds.includes(i.id)} onClick={() => s.ui({ selectedIds: [i.id] })} onFocus={() => sceneRef.current?.focus([i.id])} />
      ))}
      {s.items.length === 0 && <div className="text-[11px] px-1.5 py-1" style={{ color: 'var(--text-tertiary)' }}>Belum ada item. Buka Library Komponen dari dock.</div>}
    </div>
  );
}
