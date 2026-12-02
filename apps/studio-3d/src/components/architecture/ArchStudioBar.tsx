import { Box, Eye, EyeOff, FileCode2, Layers, Plus, Scissors, Sparkles, Wand2 } from 'lucide-react';
import { useStore } from '../../store';
import { addUpperLevel, generateArchitecturalHouse } from '../../architecture/geometry';
import { toast } from '../ui';

export function ArchStudioBar() {
  const s = useStore();
  const scene = s.houseScene;
  const isArch = s.designDomain === 'architecture';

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
      className="flex items-center gap-2 px-3 py-1.5 overflow-x-auto shrink-0 text-[11.5px]"
      style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)', scrollbarWidth: 'none' }}
    >
      {/* Switch Domain */}
      <div className="seg shrink-0">
        <button
          type="button"
          className={isArch ? 'active' : ''}
          onClick={enterArch}
        >
          <Box size={13} /> Rumah &amp; Arsitek 3D
        </button>
        <button
          type="button"
          className={!isArch ? 'active' : ''}
          onClick={() => s.setDesignDomain('interior')}
        >
          Interior &amp; Kabinet
        </button>
      </div>

      {isArch && scene && (
        <>
          <div className="divider-v" />

          {/* Multi-Lantai */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10.5px] font-semibold mr-0.5" style={{ color: 'var(--text-tertiary)' }}>Lantai:</span>
            {scene.levels.map((lv) => (
              <button
                key={lv.index}
                type="button"
                className={`btn btn-sm ${s.activeLevel === lv.index ? 'btn-primary' : 'btn-secondary'}`}
                style={{ height: 26, padding: '0 8px', fontSize: 11 }}
                onClick={() => s.ui({ activeLevel: lv.index })}
              >
                Lt {lv.index + 1}
              </button>
            ))}
            {scene.levels.length < 3 && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                style={{ height: 26, padding: '0 7px', fontSize: 11 }}
                title="Tambah Lantai Atas + Tangga Otomatis"
                onClick={() => {
                  s.updateHouseScene((prev) => addUpperLevel(prev));
                  toast('Lantai atas + tangga ditambahkan', 'success');
                }}
              >
                <Plus size={12} /> Lantai
              </button>
            )}
            {scene.levels.length > 1 && (
              <button
                type="button"
                className={`btn btn-sm ${s.soloLevel ? 'btn-primary' : 'btn-ghost'}`}
                style={{ height: 26, padding: '0 8px', fontSize: 11 }}
                title="Fokus hanya lantai aktif"
                onClick={() => s.ui({ soloLevel: !s.soloLevel })}
              >
                <Layers size={12} /> Solo
              </button>
            )}
          </div>

          <div className="divider-v" />

          {/* Atap / Dollhouse */}
          <button
            type="button"
            className={`btn btn-sm shrink-0 ${s.roofMode !== 'solid' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ height: 26, padding: '0 9px', fontSize: 11 }}
            title="Mode Dollhouse: buka atau transparankan atap"
            onClick={() => {
              const next = s.roofMode === 'solid' ? 'xray' : s.roofMode === 'xray' ? 'hidden' : 'solid';
              s.ui({ roofMode: next });
            }}
          >
            {s.roofMode === 'hidden' ? <EyeOff size={12} /> : <Eye size={12} />}
            Atap: {s.roofMode === 'solid' ? 'Penuh' : s.roofMode === 'xray' ? 'X-Ray' : 'Dollhouse'}
          </button>

          {/* Section Cut */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              className={`btn btn-sm ${s.sectionCut.enabled ? 'btn-primary' : 'btn-secondary'}`}
              style={{ height: 26, padding: '0 9px', fontSize: 11 }}
              onClick={() => s.ui({ sectionCut: { ...s.sectionCut, enabled: !s.sectionCut.enabled } })}
            >
              <Scissors size={12} /> Potongan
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

          <div className="divider-v" />

          {/* Gambar Kerja 2D + Wizard Rumah + AI */}
          <button
            type="button"
            className="btn btn-sm btn-secondary shrink-0"
            style={{ height: 26, padding: '0 9px', fontSize: 11 }}
            onClick={() => s.ui({ showBlueprint2D: true })}
          >
            <FileCode2 size={12} /> Gambar Kerja 2D
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary shrink-0"
            style={{ height: 26, padding: '0 9px', fontSize: 11 }}
            onClick={() => s.ui({ showHouseWizard: true })}
          >
            <Wand2 size={12} /> Wizard Rumah
          </button>
          <button
            type="button"
            className={`btn btn-sm shrink-0 ${s.showAiChat ? 'btn-primary' : 'btn-secondary'}`}
            style={{ height: 26, padding: '0 9px', fontSize: 11 }}
            onClick={() => s.ui({ showAiChat: !s.showAiChat })}
          >
            <Sparkles size={12} /> AI Arsitek
          </button>

          <div className="flex-1" />

          {/* Mode Mudah vs Pro */}
          <div className="seg shrink-0">
            <button type="button" className={s.uiMode === 'simple' ? 'active' : ''} onClick={() => s.setUiMode('simple')}>
              Mudah
            </button>
            <button type="button" className={s.uiMode === 'advanced' ? 'active' : ''} onClick={() => s.setUiMode('advanced')}>
              Arsitek Pro
            </button>
          </div>
        </>
      )}
    </div>
  );
}

