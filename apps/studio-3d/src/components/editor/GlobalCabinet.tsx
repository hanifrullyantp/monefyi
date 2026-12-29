import { useState } from 'react';
import { useStore, inScope, type ItemPatch } from '../../store';
import type { DoorMaterial, HandleType, Item, ItemScope } from '../../types';
import { COLOR_PRESETS, HANDLE_TYPES } from '../../lib/constants';
import { ColorPicker, DragNumber, Field, Section, Select, Toggle } from '../ui';
import { AcpTwoToneQuickControls } from './AcpTwoToneQuickControls';

const SCOPE_LABEL: Record<ItemScope, string> = { wall: 'Kabinet atas', base: 'Kabinet bawah', all: 'Semua' };
const DOOR_MATERIALS: DoorMaterial[] = ['HPL', 'Duco', 'PVC', 'ACP', 'Solid Wood', 'Glass'];

/**
 * Properti global: satu pengaturan untuk seluruh kabinet dalam cakupan.
 * Diterapkan ke semua komponen yang sudah ada DAN disimpan sebagai default untuk komponen baru.
 */
export function GlobalCabinetSection() {
  const items = useStore((s) => s.items);
  const applyScope = useStore((s) => s.applyScope);
  const [scope, setScope] = useState<ItemScope>('wall');

  const scoped: Item[] = items.filter((i) => inScope(scope, i.type));
  const n = scoped.length;
  const every = (f: (i: Item) => boolean) => n > 0 && scoped.every(f);
  const mixedHint = (f: (i: Item) => boolean) => (n > 0 && scoped.some(f) && !scoped.every(f) ? 'Campuran — aktifkan untuk menyamakan semua' : undefined);
  const first = scoped[0];
  const ap = (patch: ItemPatch) => applyScope(scope, patch);
  const doorType: 'swing' | 'liftup' | 'flap_down' = first?.config.doorType ? first.config.doorType : first?.config.liftUp ? 'liftup' : 'swing';
  const setDoorType = (v: 'swing' | 'liftup' | 'flap_down') => ap({ config: { doorType: v, liftUp: v === 'liftup' } });

  return (
    <Section title="Properti Global Kabinet">
      <AcpTwoToneQuickControls />
      <div className="seg w-full">
        {(['wall', 'base', 'all'] as ItemScope[]).map((sc) => (
          <button key={sc} type="button" className={`flex-1 ${scope === sc ? 'active' : ''}`} onClick={() => setScope(sc)}>{SCOPE_LABEL[sc]}</button>
        ))}
      </div>
      <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
        {n > 0
          ? `${n} komponen terpengaruh. Setiap perubahan langsung berlaku ke semua, dan juga ke komponen yang ditambahkan berikutnya.`
          : 'Belum ada komponen di cakupan ini. Pengaturan tetap tersimpan dan otomatis berlaku ke komponen yang ditambahkan.'}
      </p>

      {scope === 'wall' && (
        <>
          <Section title="Kitchen V3 · Tier kabinet" defaultOpen={false}>
            <Toggle label="Aktifkan tier 2" checked={!!first?.config.doubleStack} onChange={(v) => ap({ config: { doubleStack: v } })} />
            <Field label="Tinggi tier 1" inline><DragNumber value={first?.config.wallTier1HeightMm ?? 700} min={200} max={2800} onChange={(v, c) => { if (c) ap({ config: { wallTier1HeightMm: v } }); }} /></Field>
            <Field label="Tinggi tier 2" inline><DragNumber value={first?.config.wallTier2HeightMm ?? first?.config.upperTierHeight ?? 350} min={200} max={1200} onChange={(v, c) => { if (c) ap({ config: { wallTier2HeightMm: v, upperTierHeight: v } }); }} /></Field>
            <Field label="Dalam tier 2" inline><Select value={String(first?.config.wallTier2DepthMm ?? 330)} onChange={(v) => ap({ config: { wallTier2DepthMm: +v } })} options={[330, 400, 500, 600].map((v) => ({ value: String(v), label: `${v} mm` }))} /></Field>
          </Section>
          <Field label="Jenis pintu" inline>
            <Select value={doorType} onChange={(v) => setDoorType(v as 'swing' | 'liftup' | 'flap_down')} options={[{ value: 'swing', label: 'Swing (buka samping)' }, { value: 'liftup', label: 'Pull-up (buka ke atas)' }, { value: 'flap_down', label: 'Flap-down (rebah bawah)' }]} />
          </Field>
          <Toggle label="Cornice / Topi" hint={mixedHint((i) => !!i.config.cornice)} checked={every((i) => !!i.config.cornice)} onChange={(v) => ap({ config: { cornice: v } })} />
          <Field label="Tinggi topi" inline>
            <DragNumber value={first?.config.corniceHeight ?? 50} min={30} max={150} onChange={(v, c) => { if (c) ap({ config: { corniceHeight: v } }); }} />
          </Field>
          <Field label="Lebar overhang topi" inline>
            <DragNumber value={first?.config.corniceWidth ?? 40} min={10} max={120} onChange={(v, c) => { if (c) ap({ config: { corniceWidth: v } }); }} />
          </Field>
          <Toggle label="Lampu di bawah topi" hint={mixedHint((i) => !!i.config.corniceLight)} checked={every((i) => !!i.config.corniceLight)} onChange={(v) => ap({ config: { corniceLight: v } })} />
          <Toggle label="Pintu kaca" checked={every((i) => !!i.config.glassDoor)} onChange={(v) => ap({ config: { glassDoor: v } })} />
        </>
      )}

      {(scope === 'base' || scope === 'all') && <Section title="Akses gas & corner" defaultOpen={false}>
        <Field label="Akses gas" inline><Select value={first?.config.gasAccessStyle ?? 'pull_out'} onChange={(v) => ap({ config: { gasAccessStyle: v as 'pull_out' | 'swing_door' | 'open_niche' } })} options={[{ value: 'pull_out', label: 'Pull-out' }, { value: 'swing_door', label: 'Swing door' }, { value: 'open_niche', label: 'Open niche' }]} /></Field>
        <Field label="Pintu corner" inline><Select value={first?.config.cornerDoorStyle ?? 'bifold'} onChange={(v) => ap({ config: { cornerDoorStyle: v as 'bifold' | 'diagonal' | 'open_corner' } })} options={[{ value: 'bifold', label: 'Bi-fold' }, { value: 'diagonal', label: 'Diagonal' }, { value: 'open_corner', label: 'Open corner' }]} /></Field>
      </Section>}

      <Field label="Material pintu" inline>
        <Select value={first?.materials.doorMaterial ?? 'HPL'} onChange={(v) => ap({ materials: { doorMaterial: v as DoorMaterial } })} options={DOOR_MATERIALS.map((v) => ({ value: v, label: v }))} />
      </Field>
      <ColorPicker label="Warna pintu" value={first?.materials.doorColor ?? '#C9A97A'} onChange={(hex, c) => { if (c) ap({ materials: { doorColor: hex } }); }} />
      <div className="grid grid-cols-8 gap-1.5">
        {COLOR_PRESETS.slice(0, 16).map((c) => (
          <button key={c.hex} type="button" title={c.name} className="chip" style={{ background: c.hex }} onClick={() => ap({ materials: { doorColor: c.hex } })} />
        ))}
      </div>
      <Field label="Jenis handle" inline>
        <Select value={items[0]?.materials.handleType ?? 'gola'} onChange={(v) => applyScope('all', { materials: { handleType: v as HandleType } })} options={(Object.keys(HANDLE_TYPES) as HandleType[]).map((k) => ({ value: k, label: HANDLE_TYPES[k] }))} />
      </Field>
      <ColorPicker label="Warna handle" value={items[0]?.materials.handleColor ?? '#1A1A1A'} onChange={(hex, c) => { if (c) applyScope('all', { materials: { handleColor: hex } }); }} />

      <Toggle label="LED under-cabinet" checked={every((i) => i.led.underCabinet)} onChange={(v) => ap({ led: { underCabinet: v } })} />
      <Toggle label="LED dalam kabinet" checked={every((i) => i.led.insideUpper || i.led.insideBase)} onChange={(v) => ap({ led: { insideUpper: v, insideBase: v } })} />
      <Toggle label="LED toe kick (plinth)" checked={every((i) => i.led.plinth)} onChange={(v) => ap({ led: { plinth: v } })} />
    </Section>
  );
}
