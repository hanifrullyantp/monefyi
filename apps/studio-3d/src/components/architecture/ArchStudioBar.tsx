import { useEffect, useRef, useState } from 'react';
import { Box, ChevronDown, Eye, EyeOff, Factory, FileCode2, Layers, Plus, RotateCcw, Scissors, Sparkles, Sun, Wand2 } from 'lucide-react';
import { useStore } from '../../store';
import { addUpperLevel, generateArchitecturalHouse } from '../../architecture/geometry';
import { LIGHTING_PRESETS_LIST, getLightingPreset } from '../../three/lightingPresets';
import { toast, useIsMobile } from '../ui';

const BTN = { height: 28, padding: '0 7px', fontSize: 11 } as const;

/** Kontrol kontekstual Studio Arsitek & Kabinet yang menyatu di dalam topbar 48px. */
export function ArchStudioControls() {
  const s = useStore();
  const isMobile = useIsMobile();
  const scene = s.houseScene;
  const isArch = s.designDomain === 'architecture';
  const [lightOpen, setLightOpen] = useState(false);
  const [cutOpen, setCutOpen] = useState(false);
  const lightRef = useRef<HTMLDivElement>(null);
  const cutRef = useRef<HTMLDivElement>(null);
  const activePreset = getLightingPreset(s.lightingPreset);

  useEffect(() => {
    if (!lightOpen && !cutOpen) return;
    const onDown = (e: MouseEvent) => {
      if (lightOpen && !lightRef.current?.contains(e.target as Node)) setLightOpen(false);
      if (cutOpen && !cutRef.current?.contains(e.target as Node)) setCutOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [lightOpen, cutOpen]);

  if (isMobile) return null;

  const enterArch = () => {
    if (!scene) {
      const starter = generateArchitecturalHouse({
        projectName: s.projectName === 'Proyek Dapur Baru' ? 'Rumah Tropis Modern 70m²' : s.projectName,
        areaM2: 70,
        floors: 2,
        bedrooms: 3,
        bathrooms: 2,
        style: 'minimalis',
        roofType: 'limasan',
      });
      s.loadHouseScene(starter);
      toast('Mode Studio Arsitek Rumah 3D aktif', 'success');
    } else {
      s.setDesignDomain('architecture');
    }
  };

  return (
    <>
      {/* Grup Rumah & Kabinet selalu terjangkau tanpa pindah tab */}
      <button
        type="button"
        className="btn btn-sm btn-secondary shrink-0 whitespace-nowrap max-[1599px]:hidden!"
        style={BTN}
        title="Wizard Rumah baru / gambar ruang (wall tool)"
        onClick={() => {
          if (!scene) { enterArch(); s.ui({ showHouseWizard: true }); }
          else { s.setDesignDomain('architecture'); s.ui({ archTool: 'draw_room' }); }
        }}
      >
        <Plus size={11} /> <span className="hidden min-[1760px]:inline">Ruang / Rumah</span>
      </button>
      <button
        type="button"
        className="btn btn-sm btn-secondary shrink-0 whitespace-nowrap max-[1599px]:hidden!"
        style={BTN}
        title="Buka Library Kabinet di mode Interior"
        onClick={() => { s.setDesignDomain('interior'); s.ui({ showLibrary: true }); }}
      >
        <Layers size={11} /> <span className="hidden min-[1760px]:inline">Library Kabinet</span>
      </button>
      <button
        type="button"
        className="btn btn-sm btn-secondary shrink-0 whitespace-nowrap max-[1599px]:hidden!"
        style={BTN}
        title={scene ? 'Buka Mode Produksi struktur rumah dan estimator' : 'Magic Layout Wizard dapur & kabinet'}
        data-testid={scene ? 'architecture-production-mode' : undefined}
        onClick={() => { if (scene) s.setAppMode('production'); else { s.setDesignDomain('interior'); s.ui({ showWizard: true }); } }}
      >
        {scene ? <Factory size={11} /> : <Sparkles size={11} />} <span className="hidden min-[1760px]:inline">{scene ? 'Produksi' : 'Magic Kitchen'}</span>
      </button>

      {isArch && scene && (
        <>
          <div className="divider-v" />

          {/* Multi-Lantai — pill aktif bertinta, bukan CTA */}
          <div className="flex items-center gap-1 shrink-0">
            {scene.levels.map((lv) => (
              <button
                key={lv.index}
                type="button"
                className={`btn btn-sm ${s.activeLevel === lv.index ? 'pill-active' : 'btn-secondary'}`}
                style={BTN}
                onClick={() => s.ui({ activeLevel: lv.index })}
              >
                Lt {lv.index + 1}
              </button>
            ))}
            {scene.levels.length < 3 && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                style={BTN}
                title="Tambah Lantai Atas + Tangga Otomatis"
                onClick={() => {
                  s.updateHouseScene((prev) => addUpperLevel(prev));
                  toast('Lantai atas + tangga ditambahkan', 'success');
                }}
              >
                <Plus size={11} /> Lantai
              </button>
            )}
            {scene.levels.length > 1 && (
              <button
                type="button"
                className={`btn btn-sm ${s.soloLevel ? 'pill-active' : 'btn-ghost'}`}
                style={BTN}
                title="Fokus hanya lantai aktif"
                onClick={() => s.ui({ soloLevel: !s.soloLevel })}
              >
                <Layers size={11} /> Solo
              </button>
            )}
          </div>

          <div className="divider-v" />

          {/* Atap / Dollhouse */}
          <button
            type="button"
            className={`btn btn-sm shrink-0 whitespace-nowrap ${s.roofMode !== 'solid' ? 'pill-active' : 'btn-secondary'}`}
            style={BTN}
            title="Mode Dollhouse: buka atau transparankan atap"
            data-testid="toggle-dollhouse"
            onClick={() => {
              const next = s.roofMode === 'solid' ? 'xray' : s.roofMode === 'xray' ? 'hidden' : 'solid';
              s.ui({ roofMode: next });
            }}
          >
            {s.roofMode === 'hidden' ? <EyeOff size={11} /> : <Eye size={11} />}
            <span className="max-[1599px]:hidden">Atap: {s.roofMode === 'solid' ? 'Penuh' : s.roofMode === 'xray' ? 'X-Ray' : 'Dollhouse'}</span>
          </button>

          {/* Section Cut — popover Potongan */}
          <div ref={cutRef} className="relative shrink-0">
            <button
              type="button"
              className={`btn btn-sm ${s.sectionCut.enabled ? 'pill-active' : 'btn-secondary'}`}
              style={BTN}
              aria-label="Potongan"
              aria-expanded={cutOpen}
              data-testid="arch-section-cut-btn"
              onClick={() => setCutOpen((v) => !v)}
            >
              <Scissors size={11} /> <span className="max-[1599px]:hidden">Potongan</span> <ChevronDown size={10} />
            </button>
            {cutOpen && (
              <div
                className="fixed z-[280] rounded-xl p-3 shadow-xl space-y-3 w-72"
                style={{
                  top: 56,
                  left: Math.max(12, Math.min(window.innerWidth - 300, (cutRef.current?.getBoundingClientRect().left ?? 360))),
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>Potongan Bangunan</span>
                  <button
                    type="button"
                    className={`btn btn-sm ${s.sectionCut.enabled ? 'pill-active' : 'btn-secondary'}`}
                    style={{ height: 24, fontSize: 11 }}
                    onClick={() => s.ui({ sectionCut: { ...s.sectionCut, enabled: !s.sectionCut.enabled } })}
                  >
                    {s.sectionCut.enabled ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ['y', 'Denah / Horizontal'],
                    ['x', 'Sumbu X'],
                    ['z', 'Sumbu Z'],
                  ] as const).map(([axis, label]) => (
                    <button
                      key={axis}
                      type="button"
                      className={`btn btn-sm justify-start ${s.sectionCut.axis === axis ? 'pill-active' : 'btn-secondary'}`}
                      style={{ height: 28, fontSize: 11 }}
                      onClick={() => s.ui({ sectionCut: { ...s.sectionCut, enabled: true, axis } })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {s.sectionCut.axis === 'y' && (
                  <div className="flex flex-wrap items-center gap-1">
                    {scene.levels.map((lv) => {
                      const cutH = Number((lv.elevationM + 1.4).toFixed(1));
                      return (
                        <button
                          key={`cut-${lv.index}`}
                          type="button"
                          className={`btn btn-sm ${Math.abs(s.sectionCut.offsetM - cutH) < 0.25 ? 'pill-active' : 'btn-secondary'}`}
                          style={{ height: 26, padding: '0 7px', fontSize: 11 }}
                          title={`Potong melintang Lantai ${lv.index + 1} (${cutH} m)`}
                          onClick={() => s.ui({ sectionCut: { enabled: true, axis: 'y', offsetM: cutH } })}
                        >
                          P.Lt{lv.index + 1}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="space-y-1" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold">Posisi bidang</span>
                    <span className="mono font-bold">{s.sectionCut.offsetM.toFixed(1)} m</span>
                  </div>
                  <input
                    type="range"
                    min={s.sectionCut.axis === 'y' ? 0.5 : -6}
                    max={s.sectionCut.axis === 'y' ? 9 : 6}
                    step={0.2}
                    value={s.sectionCut.offsetM}
                    onChange={(e) => s.ui({ sectionCut: { ...s.sectionCut, enabled: true, offsetM: parseFloat(e.target.value) } })}
                    className="w-full accent-emerald-600"
                    title="Geser bidang potongan"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Pencahayaan 4 Preset & Slider Exposure */}
          <div ref={lightRef} className="relative shrink-0">
            <button
              type="button"
              className={`btn btn-sm ${lightOpen ? 'pill-active' : 'btn-secondary'}`}
              style={BTN}
              aria-label="Preset Pencahayaan dan Exposure"
              aria-expanded={lightOpen}
              onClick={() => setLightOpen((v) => !v)}
            >
              <Sun size={11} /> <span className="max-[1599px]:hidden">{activePreset.label}</span> <ChevronDown size={10} />
            </button>
            {lightOpen && (
              <div
                className="fixed z-[280] rounded-xl p-3 shadow-xl space-y-2.5 w-64"
                style={{
                  top: 56,
                  left: Math.max(12, Math.min(window.innerWidth - 270, (lightRef.current?.getBoundingClientRect().left ?? 360))),
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>
                  Preset Pencahayaan
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {LIGHTING_PRESETS_LIST.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      data-preset={preset.id}
                      className={`btn btn-sm justify-start ${s.lightingPreset === preset.id ? 'pill-active' : 'btn-secondary'}`}
                      style={{ height: 28, fontSize: 11 }}
                      onClick={() => s.setLightingPreset(preset.id)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="pt-1 space-y-1" style={{ borderTop: '1px solid var(--border)' }}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold">Exposure</span>
                    <div className="flex items-center gap-1.5">
                      <span className="mono font-bold">{s.exposure.toFixed(2)}×</span>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 20, height: 20 }}
                        title="Reset exposure preset"
                        onClick={() => s.setExposure(activePreset.defaultExposure)}
                      >
                        <RotateCcw size={11} />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Slider Exposure"
                    min={0.5}
                    max={1.6}
                    step={0.02}
                    value={s.exposure}
                    onChange={(e) => s.setExposure(parseFloat(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="divider-v" />

          {/* Pemodelan Bebas + Gambar Kerja 2D + Wizard Rumah */}
          <button
            type="button"
            className="btn btn-sm btn-secondary shrink-0 whitespace-nowrap"
            style={BTN}
            title="Pemodelan Bebas (Kernel V2)"
            onClick={() => s.ui({ showKernelModeler: true })}
          >
            <Box size={11} /> <span className="hidden 2xl:inline">Pemodelan Bebas</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary shrink-0 whitespace-nowrap"
            style={BTN}
            title="Gambar Kerja 2D"
            onClick={() => s.ui({ showBlueprint2D: true })}
          >
            <FileCode2 size={11} /> <span className="hidden 2xl:inline">Gambar Kerja 2D</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary shrink-0 whitespace-nowrap"
            style={BTN}
            title="Wizard Rumah"
            onClick={() => s.ui({ showHouseWizard: true })}
          >
            <Wand2 size={11} /> <span className="hidden min-[1440px]:inline">Wizard Rumah</span>
          </button>
        </>
      )}
    </>
  );
}
