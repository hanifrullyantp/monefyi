import { useEffect, useRef, useState } from 'react';
import { Box, ChevronDown, Eye, EyeOff, FileCode2, Layers, Plus, RotateCcw, Scissors, Sparkles, Sun, Wand2 } from 'lucide-react';
import { useStore } from '../../store';
import { addUpperLevel, generateArchitecturalHouse } from '../../architecture/geometry';
import { LIGHTING_PRESETS_LIST, getLightingPreset } from '../../three/lightingPresets';
import { toast, useIsMobile } from '../ui';

export function ArchStudioBar() {
  const s = useStore();
  const isMobile = useIsMobile();
  const scene = s.houseScene;
  const isArch = s.designDomain === 'architecture';
  const [lightOpen, setLightOpen] = useState(false);
  const lightRef = useRef<HTMLDivElement>(null);
  const activePreset = getLightingPreset(s.lightingPreset);

  useEffect(() => {
    if (!lightOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!lightRef.current?.contains(e.target as Node)) setLightOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [lightOpen]);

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
    <div
      className="flex items-center gap-1 px-2 py-1 overflow-x-auto shrink-0 text-[11px]"
      style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)', scrollbarWidth: 'none' }}
    >
      {/* Indikator domain: badge mode (klik tetap mengalihkan domain, tapi bukan gerbang aksi) */}
      <div className="seg shrink-0">
        <button
          type="button"
          className={isArch ? 'active' : ''}
          style={{ padding: '0 7px', fontSize: 10.5 }}
          onClick={enterArch}
        >
          <Box size={12} /> Rumah &amp; Arsitek 3D
        </button>
        <button
          type="button"
          className={!isArch ? 'active' : ''}
          style={{ padding: '0 7px', fontSize: 10.5 }}
          onClick={() => s.setDesignDomain('interior')}
        >
          Interior &amp; Kabinet
        </button>
      </div>

      {/* Aksi terpadu: grup Rumah dan grup Kabinet selalu terjangkau tanpa pindah tab */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          style={{ height: 25, padding: '0 6px', fontSize: 10.5 }}
          title="Wizard Rumah baru / gambar ruang (wall tool)"
          onClick={() => {
            if (!scene) { enterArch(); s.ui({ showHouseWizard: true }); }
            else { s.setDesignDomain('architecture'); s.ui({ archTool: 'draw_room' }); }
          }}
        >
          <Plus size={11} /> <span className="hidden xl:inline">Ruang / Rumah</span>
        </button>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          style={{ height: 25, padding: '0 6px', fontSize: 10.5 }}
          title="Buka Library Kabinet di mode Interior"
          onClick={() => { s.setDesignDomain('interior'); s.ui({ showLibrary: true }); }}
        >
          <Layers size={11} /> <span className="hidden xl:inline">Library Kabinet</span>
        </button>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          style={{ height: 25, padding: '0 6px', fontSize: 10.5 }}
          title="Magic Layout Wizard dapur & kabinet"
          onClick={() => { s.setDesignDomain('interior'); s.ui({ showWizard: true }); }}
        >
          <Sparkles size={11} /> <span className="hidden xl:inline">Magic Kitchen</span>
        </button>
      </div>

      {isArch && scene && (
        <>
          <div className="divider-v" />

          {/* Multi-Lantai */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] font-semibold hidden 2xl:inline" style={{ color: 'var(--text-tertiary)' }}>Lantai:</span>
            {scene.levels.map((lv) => (
              <button
                key={lv.index}
                type="button"
                className={`btn btn-sm ${s.activeLevel === lv.index ? 'btn-primary' : 'btn-secondary'}`}
                style={{ height: 25, padding: '0 6px', fontSize: 10.5 }}
                onClick={() => s.ui({ activeLevel: lv.index })}
              >
                Lt {lv.index + 1}
              </button>
            ))}
            {scene.levels.length < 3 && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                style={{ height: 25, padding: '0 6px', fontSize: 10.5 }}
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
                className={`btn btn-sm ${s.soloLevel ? 'btn-primary' : 'btn-ghost'}`}
                style={{ height: 25, padding: '0 6px', fontSize: 10.5 }}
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
            className={`btn btn-sm shrink-0 ${s.roofMode !== 'solid' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ height: 25, padding: '0 7px', fontSize: 10.5 }}
            title="Mode Dollhouse: buka atau transparankan atap"
            onClick={() => {
              const next = s.roofMode === 'solid' ? 'xray' : s.roofMode === 'xray' ? 'hidden' : 'solid';
              s.ui({ roofMode: next });
            }}
          >
            {s.roofMode === 'hidden' ? <EyeOff size={11} /> : <Eye size={11} />}
            Atap: {s.roofMode === 'solid' ? 'Penuh' : s.roofMode === 'xray' ? 'X-Ray' : 'Dollhouse'}
          </button>

          {/* Section Cut */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              className={`btn btn-sm ${s.sectionCut.enabled ? 'btn-primary' : 'btn-secondary'}`}
              style={{ height: 25, padding: '0 7px', fontSize: 10.5 }}
              onClick={() => s.ui({ sectionCut: { ...s.sectionCut, enabled: !s.sectionCut.enabled } })}
            >
              <Scissors size={11} /> Potongan
            </button>
            {s.sectionCut.enabled && (
              <>
                <select
                  className="input"
                  style={{ height: 26, width: 62, fontSize: 11, padding: '0 4px' }}
                  value={s.sectionCut.axis}
                  onChange={(e) => s.ui({ sectionCut: { ...s.sectionCut, axis: e.target.value as 'y' | 'x' | 'z' } })}
                >
                  <option value="y">Denah</option>
                  <option value="x">Sumbu X</option>
                  <option value="z">Sumbu Z</option>
                </select>
                {s.sectionCut.axis === 'y' &&
                  scene.levels.map((lv) => {
                    const cutH = Number((lv.elevationM + 1.4).toFixed(1));
                    return (
                      <button
                        key={`cut-${lv.index}`}
                        type="button"
                        className={`btn btn-sm ${Math.abs(s.sectionCut.offsetM - cutH) < 0.25 ? 'btn-primary' : 'btn-ghost'}`}
                        style={{ height: 24, padding: '0 5px', fontSize: 10 }}
                        title={`Potong melintang Lantai ${lv.index + 1} (${cutH} m)`}
                        onClick={() => s.ui({ sectionCut: { enabled: true, axis: 'y', offsetM: cutH } })}
                      >
                        P.Lt{lv.index + 1}
                      </button>
                    );
                  })}
                <input
                  type="range"
                  min={s.sectionCut.axis === 'y' ? 0.5 : -6}
                  max={s.sectionCut.axis === 'y' ? 9 : 6}
                  step={0.2}
                  value={s.sectionCut.offsetM}
                  onChange={(e) => s.ui({ sectionCut: { ...s.sectionCut, offsetM: parseFloat(e.target.value) } })}
                  style={{ width: 76 }}
                  title="Geser bidang potongan"
                />
                <span className="mono text-[10.5px]">{s.sectionCut.offsetM.toFixed(1)}m</span>
              </>
            )}
          </div>

          {/* Pencahayaan 4 Preset & Slider Exposure */}
          <div ref={lightRef} className="relative shrink-0">
            <button
              type="button"
              className={`btn btn-sm ${lightOpen ? 'btn-primary' : 'btn-secondary'}`}
              style={{ height: 25, padding: '0 7px', fontSize: 10.5 }}
              aria-label="Preset Pencahayaan dan Exposure"
              aria-expanded={lightOpen}
              onClick={() => setLightOpen((v) => !v)}
            >
              <Sun size={11} /> {activePreset.label} <ChevronDown size={10} />
            </button>
            {lightOpen && (
              <div
                className="fixed z-[280] rounded-xl p-3 shadow-xl space-y-2.5 w-64"
                style={{
                  top: 84,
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
                      className={`btn btn-sm justify-start ${s.lightingPreset === preset.id ? 'btn-primary' : 'btn-secondary'}`}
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

          {/* Gambar Kerja 2D + Wizard Rumah + AI */}
          <button
            type="button"
            className="btn btn-sm btn-secondary shrink-0"
            style={{ height: 25, padding: '0 7px', fontSize: 10.5 }}
            title="Gambar Kerja 2D"
            onClick={() => s.ui({ showBlueprint2D: true })}
          >
            <FileCode2 size={11} /> <span className="hidden xl:inline">Gambar Kerja 2D</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary shrink-0"
            style={{ height: 25, padding: '0 7px', fontSize: 10.5 }}
            title="Wizard Rumah"
            onClick={() => s.ui({ showHouseWizard: true })}
          >
            <Wand2 size={11} /> <span className="hidden xl:inline">Wizard Rumah</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm shrink-0 ${s.showAiChat ? 'btn-primary' : 'btn-secondary'}`}
            style={{ height: 25, padding: '0 7px', fontSize: 10.5 }}
            title="AI Arsitek"
            onClick={() => s.ui({ showAiChat: !s.showAiChat })}
          >
            <Sparkles size={11} /> <span className="hidden xl:inline">AI Arsitek</span>
          </button>

          <div className="flex-1 min-w-1" />

          {/* Mode Mudah vs Pro */}
          <div className="seg shrink-0">
            <button type="button" style={{ padding: '0 6px', fontSize: 10.5 }} className={s.uiMode === 'simple' ? 'active' : ''} onClick={() => s.setUiMode('simple')}>
              Mudah
            </button>
            <button type="button" style={{ padding: '0 6px', fontSize: 10.5 }} className={s.uiMode === 'advanced' ? 'active' : ''} onClick={() => s.setUiMode('advanced')}>
              Arsitek Pro
            </button>
          </div>
        </>
      )}
    </div>
  );
}

