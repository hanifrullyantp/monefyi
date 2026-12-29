import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useStore } from '../../store';
import { applyAcpTwoTone } from '../../lib/materialZones';
import { ACP_CATALOG_COLORS, ACP_CATALOG_COLOR_IDS, type AcpColorId } from '../../lib/acpCatalogPresets';

/**
 * Kontrol cepat ganti 2-warna ACP Doff secara live, dipasang di bagian atas
 * `MaterialPanel.tsx` & `GlobalCabinet.tsx`: 6 swatch Atas + 6 swatch Bawah/Tall
 * + Tukar Warna + Backsplash (60/70/80) + 2 Lapis (50/55/60) + Tutup Plafon.
 */
export function AcpTwoToneQuickControls() {
  const applyScope = useStore((s) => s.applyScope);
  const setBacksplashHeight = useStore((s) => s.setBacksplashHeight);
  const items = useStore((s) => s.items);
  const first = items.find((i) => i.type === 'wall') ?? items[0];
  const [upper, setUpper] = useState<AcpColorId>('asphalt');
  const [lower, setLower] = useState<AcpColorId>('asphalt');

  const pickUpper = (id: AcpColorId) => { setUpper(id); applyAcpTwoTone({ upperColorId: id }); };
  const pickLower = (id: AcpColorId) => { setLower(id); applyAcpTwoTone({ lowerColorId: id }); };
  const swap = () => { const nextUpper = lower, nextLower = upper; setUpper(nextUpper); setLower(nextLower); applyAcpTwoTone({ upperColorId: nextUpper, lowerColorId: nextLower }); };

  const Swatches = ({ active, onPick }: { active: AcpColorId; onPick: (id: AcpColorId) => void }) => (
    <div className="flex flex-wrap gap-1.5">
      {ACP_CATALOG_COLOR_IDS.map((id) => {
        const preset = ACP_CATALOG_COLORS[id];
        return (
          <button key={id} type="button" title={preset.name} aria-pressed={active === id} onClick={() => onPick(id)}
            className="w-6 h-6 rounded-full shrink-0"
            style={{ background: preset.hex, border: active === id ? '2px solid var(--brand-primary)' : '1px solid var(--border)' }} />
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col gap-3 p-3 rounded-xl" style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold">Ganti 2-Warna ACP Doff</span>
        <button type="button" className="btn btn-secondary btn-sm gap-1" onClick={swap}><RefreshCw size={12} />Tukar Warna</button>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-[10.5px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Kabinet Atas (6 Swatch)</span>
        <Swatches active={upper} onPick={pickUpper} />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-[10.5px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Kabinet Bawah &amp; Tall (6 Swatch)</span>
        <Swatches active={lower} onPick={pickLower} />
      </div>
      <div className="grid grid-cols-3 gap-2 pt-1" style={{ borderTop: '1px solid var(--border)' }}>
        <label className="flex flex-col gap-1">
          <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Backsplash</span>
          <select className="input" style={{ height: 30 }} defaultValue="600" onChange={(e) => setBacksplashHeight(Number(e.target.value))}>
            {[600, 700, 800].map((mm) => <option key={mm} value={mm}>{mm / 10} cm</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>2 Lapis</span>
          <select className="input" style={{ height: 30 }} defaultValue="600" onChange={(e) => applyScope('wall', { config: { doubleStack: true, wallTier2HeightMm: Number(e.target.value), upperTierHeight: Number(e.target.value) } })}>
            {[500, 550, 600].map((mm) => <option key={mm} value={mm}>{mm / 10} cm</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Tutup Plafon</span>
          <button type="button" role="switch" aria-checked={!!first?.config.ceilingFiller} className={`switch ${first?.config.ceilingFiller ? 'on' : ''}`} style={{ alignSelf: 'flex-start', marginTop: 4 }} onClick={() => applyScope('wall', { config: { ceilingFiller: !first?.config.ceilingFiller } })} />
        </label>
      </div>
    </div>
  );
}
