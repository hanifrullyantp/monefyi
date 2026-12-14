import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useStore } from '../../store';
import { generateArchitecturalHouse } from '../../architecture/geometry';
import type { ArchFacade, ArchRoof } from '../../architecture/contract';
import { toast } from '../ui';

const AREA_PRESETS = [36, 45, 70, 120, 180];

export function HouseWizardModal() {
  const s = useStore();
  const [projectName, setProjectName] = useState(s.houseScene?.meta.projectName || 'Rumah Tropis Modern');
  const [areaM2, setAreaM2] = useState(70);
  const [floors, setFloors] = useState(2);
  const [bedrooms, setBedrooms] = useState(3);
  const [bathrooms, setBathrooms] = useState(2);
  const [style, setStyle] = useState<ArchFacade['style']>('minimalis');
  const [roofType, setRoofType] = useState<ArchRoof['type']>('limasan');
  const [finishing, setFinishing] = useState<'standar' | 'menengah' | 'premium'>('menengah');
  const [budgetJuta, setBudgetJuta] = useState<string>('');

  if (!s.showHouseWizard) return null;

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const budgetVal = Number(budgetJuta);
    const scene = generateArchitecturalHouse({
      projectId: s.houseScene?.meta.projectId,
      projectName: projectName.trim() || `Rumah Type ${areaM2}`,
      location: s.houseScene?.meta.location || 'Yogyakarta',
      areaM2: Math.max(24, Math.min(400, areaM2)),
      floors,
      bedrooms,
      bathrooms,
      style,
      roofType,
      finishing,
      ...(budgetVal > 0 ? { budgetTargetRp: Math.round(budgetVal * 1_000_000) } : {}),
    });
    if (s.houseScene?.meta.rabProjectId) scene.meta.rabProjectId = s.houseScene.meta.rabProjectId;
    if (s.houseScene?.meta.plannerProjectId) scene.meta.plannerProjectId = s.houseScene.meta.plannerProjectId;
    if (s.houseScene?.meta.estimationId) scene.meta.estimationId = s.houseScene.meta.estimationId;
    s.loadHouseScene(scene, { pushHistory: true, resetCamera: true });
    s.ui({ showHouseWizard: false });
    toast(`Desain "${scene.meta.projectName}" (${floors} lantai) dibuat`, 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div
        className="w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
      >
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-emerald-500" />
            <h2 className="text-[14px] font-bold">Wizard Desain Rumah Arsitek 3D</h2>
          </div>
          <button
            type="button"
            className="btn btn-icon-sm btn-ghost"
            onClick={() => s.ui({ showHouseWizard: false })}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleGenerate} className="p-5 space-y-4 text-[12px]">
          <div>
            <label htmlFor="wizard-project-name" className="block font-semibold mb-1">Nama Proyek</label>
            <input
              id="wizard-project-name"
              name="projectName"
              className="input w-full"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Rumah Tropis Modern 70m²"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="wizard-area-range" className="font-semibold">Luas Bangunan Target (m²)</label>
              <span className="font-bold text-emerald-500">{areaM2} m²</span>
            </div>
            <div className="flex gap-1.5 mb-2">
              {AREA_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`btn btn-sm flex-1 ${areaM2 === p ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setAreaM2(p);
                    if (p <= 45) { setFloors(1); setBedrooms(2); setBathrooms(1); }
                    else if (p >= 90) { setFloors(2); setBedrooms(3); setBathrooms(2); }
                  }}
                >
                  Type {p}
                </button>
              ))}
            </div>
            <input
              id="wizard-area-range"
              name="areaM2"
              type="range"
              min={30}
              max={260}
              step={2}
              value={areaM2}
              onChange={(e) => setAreaM2(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="wizard-floors" className="block font-semibold mb-1">Jumlah Lantai</label>
              <select id="wizard-floors" name="floors" className="input w-full" value={floors} onChange={(e) => setFloors(Number(e.target.value))}>
                <option value={1}>1 Lantai</option>
                <option value={2}>2 Lantai</option>
                <option value={3}>3 Lantai</option>
              </select>
            </div>
            <div>
              <label htmlFor="wizard-bedrooms" className="block font-semibold mb-1">Kamar Tidur</label>
              <select id="wizard-bedrooms" name="bedrooms" className="input w-full" value={bedrooms} onChange={(e) => setBedrooms(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>{n} Kamar</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wizard-bathrooms" className="block font-semibold mb-1">Kamar Mandi</label>
              <select id="wizard-bathrooms" name="bathrooms" className="input w-full" value={bathrooms} onChange={(e) => setBathrooms(Number(e.target.value))}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>{n} KM</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="wizard-style" className="block font-semibold mb-1">Gaya Arsitektur</label>
              <select
                id="wizard-style"
                name="style"
                className="input w-full"
                value={style}
                onChange={(e) => setStyle(e.target.value as ArchFacade['style'])}
              >
                <option value="minimalis">Minimalis Modern</option>
                <option value="tropis">Tropis Nusantara</option>
                <option value="skandinavia">Skandinavia</option>
                <option value="industrial">Industrial</option>
                <option value="klasik_modern">Klasik Modern</option>
              </select>
            </div>
            <div>
              <label htmlFor="wizard-roof" className="block font-semibold mb-1">Model Atap</label>
              <select
                id="wizard-roof"
                name="roofType"
                className="input w-full"
                value={roofType}
                onChange={(e) => setRoofType(e.target.value as ArchRoof['type'])}
              >
                <option value="limasan">Limasan</option>
                <option value="pelana">Pelana</option>
                <option value="perisai">Perisai</option>
                <option value="datar">Dak Beton Datar</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="wizard-finishing" className="block font-semibold mb-1">Kelas Finishing</label>
              <select
                id="wizard-finishing"
                name="finishing"
                className="input w-full"
                value={finishing}
                onChange={(e) => setFinishing(e.target.value as 'standar' | 'menengah' | 'premium')}
              >
                <option value="standar">Standar</option>
                <option value="menengah">Menengah</option>
                <option value="premium">Premium</option>
              </select>
            </div>
            <div>
              <label htmlFor="wizard-budget" className="block font-semibold mb-1">Target Budget (Juta Rp)</label>
              <input
                id="wizard-budget"
                name="budgetJuta"
                type="number"
                min={0}
                className="input w-full"
                placeholder="Opsional, misal 450"
                value={budgetJuta}
                onChange={(e) => setBudgetJuta(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2" style={{ borderTop: '1px solid var(--border)' }}>
            <button type="button" className="btn btn-secondary" onClick={() => s.ui({ showHouseWizard: false })}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary">
              <Sparkles size={14} /> Buat Rumah 3D Sekarang
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

