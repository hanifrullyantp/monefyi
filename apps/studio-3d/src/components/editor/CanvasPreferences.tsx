import { useStore } from '../../store';
import { useXRCaps } from '../../xr/xr-manager';
import { Field, Select, Toggle } from '../ui';
import { launchVR } from '../xr/launch';

const SPEED_OPTIONS = [
  { value: '0.65', label: 'Lambat' },
  { value: '1.25', label: 'Normal' },
  { value: '1.8', label: 'Cepat' },
];

export function CanvasPreferences({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const xr = useXRCaps();
  const prefs = s.canvasPreferences;
  const speedValue = (speed: number) => String(speed === 1.35 ? 1.25 : speed);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kecepatan zoom"><Select options={SPEED_OPTIONS} value={speedValue(prefs.zoomSpeed)} onChange={(value) => s.setCanvasPreferences({ zoomSpeed: Number(value) })} /></Field>
        <Field label="Kecepatan orbit"><Select options={SPEED_OPTIONS} value={speedValue(prefs.orbitSpeed)} onChange={(value) => s.setCanvasPreferences({ orbitSpeed: Number(value) })} /></Field>
        <Field label="Satuan dimensi"><Select value={s.dimUnit} options={['mm', 'cm', 'm', 'in'].map((value) => ({ value, label: value }))} onChange={(value) => s.setDim({ dimUnit: value as typeof s.dimUnit })} /></Field>
      </div>
      <Toggle label="Simpan otomatis" checked={prefs.autosave} onChange={(autosave) => s.setCanvasPreferences({ autosave })} />
      <Toggle label="Bayangan" checked={s.showShadows} onChange={s.setShowShadows} />
      <Toggle label="Antialias" hint="Memuat ulang kanvas saat diubah." checked={prefs.antialias} onChange={(antialias) => s.setCanvasPreferences({ antialias })} />
      <Toggle label="Tampilkan nama dan dimensi kabinet" checked={s.showCabinetInfo} onChange={s.setShowCabinetInfo} />
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-secondary" disabled={!xr.vr} onClick={() => { void launchVR(); onClose(); }}>Mulai VR / WebXR</button>
        {!xr.vr && <span className="text-[11px]">{xr.checked ? 'VR tidak tersedia pada perangkat ini.' : 'Memeriksa dukungan perangkat…'}</span>}
      </div>
      <button type="button" className="btn btn-secondary self-start" onClick={() => { onClose(); s.ui({ showShortcuts: true }); }}>Lihat pintasan keyboard</button>
    </div>
  );
}
