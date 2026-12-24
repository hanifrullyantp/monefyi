import { AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Sofa, Trash2 } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useStore } from '../../store';
import { collectSiteRegulationWarnings } from '../../mcp/designValidator';
import {
  FLOOR_MATERIALS,
  ROOM_FUNCTIONS,
  WALL_MATERIALS,
  WALL_ENCLOSURES,
  type ArchFacade,
  type ArchFloorMaterial,
  type ArchRoof,
  type ArchWallMaterial,
  type WallEnclosure,
  type RoomFunction,
} from '../../architecture/contract';
import {
  autoFurnishScene,
  computeHouseAreas,
  ensureBalconyAccessDoor,
  moveRoomOrElement,
  placeOpeningOnNearestWall,
  polygonArea2D,
  polygonBBox2D,
  resizeRoomRect,
  syncWallsAfterEdit,
} from '../../architecture/geometry';
import { toast } from '../ui';

const STYLE_LABELS: Record<ArchFacade['style'], string> = {
  minimalis: 'Minimalis',
  tropis: 'Tropis',
  skandinavia: 'Skandinavia',
  klasik_modern: 'Klasik Modern',
  industrial: 'Industrial',
};

export function ArchInspectorPanel() {
  const s = useStore();
  const scene = s.houseScene;
  const selId = s.selectedArchIds[0] ?? null;
  const selRoom = selId && scene ? scene.rooms.find((r) => r.id === selId) : undefined;
  const selWall = selId && scene ? scene.archWalls.find((w) => w.id === selId) : undefined;
  const selOpening = selId && scene ? scene.openings.find((o) => o.id === selId) : undefined;
  const selFurn = selId && scene ? scene.furniture.find((f) => f.id === selId) : undefined;

  const [wInput, setWInput] = useState('');
  const [dInput, setDInput] = useState('');

  useEffect(() => {
    if (selRoom) {
      const bb = polygonBBox2D(selRoom.polygon);
      setWInput(bb.w.toFixed(1));
      setDInput(bb.d.toFixed(1));
    }
  }, [selRoom?.id, selRoom?.polygon]);

  if (!scene) {
    return (
      <div className="p-4 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
        Belum ada model rumah aktif. Klik <b>Wizard Rumah</b> untuk membuat rumah 3D dalam 10 detik.
      </div>
    );
  }

  const areas = computeHouseAreas(scene);
  const totalArea = areas.buildingAreaM2;
  const kdbPct = areas.kdbPct;
  const siteRegulationWarnings = collectSiteRegulationWarnings(scene.site);

  return (
    <div className="p-3.5 space-y-4 overflow-y-auto h-full text-[12.5px]">
      {selRoom && (
        <div className="rounded-xl p-3 space-y-3" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--brand-primary)' }}>Ruang Terpilih</div>
              <div className="font-bold text-[14px]">{selRoom.name}</div>
              <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                Luas {polygonArea2D(selRoom.polygon).toFixed(1)} m² · Lantai {selRoom.level + 1}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              title="Hapus ruang"
              onClick={() => {
                if (scene.rooms.length <= 1) { toast('Minimal 1 ruang harus tersisa', 'warning'); return; }
                s.updateHouseScene((prev) => syncWallsAfterEdit({
                  ...prev,
                  rooms: prev.rooms.filter((r) => r.id !== selRoom.id),
                  furniture: prev.furniture.filter((f) => f.roomId !== selRoom.id),
                }));
                s.setArchSelection([]);
                toast(`Ruang ${selRoom.name} dihapus`, 'info');
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px]">
              Nama Ruang
              <input
                className="input w-full mt-1"
                value={selRoom.name}
                onChange={(e) => {
                  const name = e.target.value;
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    rooms: prev.rooms.map((r) => (r.id === selRoom.id ? { ...r, name } : r)),
                  }), false);
                }}
              />
            </label>
            <label className="text-[11px]">
              Fungsi
              <select
                className="input w-full mt-1"
                value={selRoom.fungsi}
                onChange={(e) => {
                  const fungsi = e.target.value as RoomFunction;
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    rooms: prev.rooms.map((r) => (r.id === selRoom.id ? { ...r, fungsi, wet: fungsi === 'kamar_mandi' || fungsi === 'dapur' || fungsi === 'cuci' } : r)),
                  }));
                }}
              >
                {ROOM_FUNCTIONS.map((f) => <option key={f} value={f}>{f.replace(/_/g, ' ')}</option>)}
              </select>
            </label>
          </div>
          {(selRoom.fungsi === 'carport' || selRoom.fungsi === 'teras') && (
            <label className="text-[11px] block">
              Enclosure Ruang Terbuka
              <select
                className="input w-full mt-1"
                value={selRoom.wallEnclosure ?? ''}
                onChange={(e) => {
                  const wallEnclosure = e.target.value ? (e.target.value as WallEnclosure) : undefined;
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    rooms: prev.rooms.map((r) => r.id === selRoom.id ? { ...r, wallEnclosure } : r),
                  }));
                }}
              >
                <option value="">Otomatis</option>
                {WALL_ENCLOSURES.map((value) => <option key={value} value={value}>{value === 'closed' ? 'Tertutup penuh' : value === 'half' ? 'Setengah tinggi' : 'Terbuka'}</option>)}
              </select>
            </label>
          )}

          <form
            className="grid grid-cols-3 gap-1.5 items-end"
            onSubmit={(e) => {
              e.preventDefault();
              const w = parseFloat(wInput);
              const d = parseFloat(dInput);
              if (!Number.isFinite(w) || !Number.isFinite(d) || w < 1 || d < 1) return;
              s.updateHouseScene((prev) => resizeRoomRect(prev, selRoom.id, w, d));
              toast(`Ukuran ${selRoom.name} diubah ke ${w.toFixed(1)}×${d.toFixed(1)} m`, 'success');
            }}
          >
            <label className="text-[11px]">
              Lebar (m)
              <input className="input w-full mt-1" type="number" step="0.1" min="1" value={wInput} onChange={(e) => setWInput(e.target.value)} />
            </label>
            <label className="text-[11px]">
              Panjang (m)
              <input className="input w-full mt-1" type="number" step="0.1" min="1" value={dInput} onChange={(e) => setDInput(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-primary btn-sm" style={{ height: 34 }}>Terapkan</button>
          </form>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px]">
              Material Lantai
              <select
                className="input w-full mt-1"
                value={selRoom.floorMaterial}
                onChange={(e) => {
                  const floorMaterial = e.target.value as ArchFloorMaterial;
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    rooms: prev.rooms.map((r) => (r.id === selRoom.id ? { ...r, floorMaterial } : r)),
                  }));
                }}
              >
                {FLOOR_MATERIALS.map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
              </select>
            </label>
            <div className="text-[11px]">
              Geser 0.2m
              <div className="flex gap-1 mt-1">
                <button type="button" className="btn btn-sm btn-secondary flex-1" onClick={() => s.updateHouseScene((p) => moveRoomOrElement(p, selRoom.id, -0.2, 0))}><ArrowLeft size={12} /></button>
                <button type="button" className="btn btn-sm btn-secondary flex-1" onClick={() => s.updateHouseScene((p) => moveRoomOrElement(p, selRoom.id, 0, -0.2))}><ArrowUp size={12} /></button>
                <button type="button" className="btn btn-sm btn-secondary flex-1" onClick={() => s.updateHouseScene((p) => moveRoomOrElement(p, selRoom.id, 0, 0.2))}><ArrowDown size={12} /></button>
                <button type="button" className="btn btn-sm btn-secondary flex-1" onClick={() => s.updateHouseScene((p) => moveRoomOrElement(p, selRoom.id, 0.2, 0))}><ArrowRight size={12} /></button>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm w-full"
            onClick={() => {
              s.updateHouseScene((prev) => autoFurnishScene(prev, selRoom.id));
              toast(`Furnitur ${selRoom.name} ditata otomatis`, 'success');
            }}
          >
            <Sofa size={13} /> Isi Furnitur Ruang Ini
          </button>
        </div>
      )}

      {selWall && (
        <div className="rounded-xl p-3 space-y-2.5" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
          <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--brand-primary)' }}>
            {selWall.interior ? 'Dinding Dalam' : 'Dinding Luar'} · Lt {selWall.level + 1}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px]">
              Material Dinding
              <select
                className="input w-full mt-1"
                value={selWall.material}
                onChange={(e) => {
                  const mat = e.target.value as ArchWallMaterial;
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    archWalls: prev.archWalls.map((w) => (w.id === selWall.id ? { ...w, material: mat } : w)),
                  }));
                }}
              >
                {WALL_MATERIALS.map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
              </select>
            </label>
            <label className="text-[11px]">
              Warna Cat
              <input
                type="color"
                className="input w-full mt-1 p-1"
                value={selWall.color}
                onChange={(e) => {
                  const color = e.target.value;
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    archWalls: prev.archWalls.map((w) => (w.id === selWall.id ? { ...w, color } : w)),
                  }), false);
                }}
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-sm btn-secondary flex-1"
              onClick={() => {
                const mid = { x: (selWall.start.x + selWall.end.x) / 2, z: (selWall.start.z + selWall.end.z) / 2 };
                s.updateHouseScene((prev) => placeOpeningOnNearestWall(prev, selWall.level, mid, 'pintu'));
              }}
            >
              <Plus size={12} /> Pintu
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary flex-1"
              onClick={() => {
                const mid = { x: (selWall.start.x + selWall.end.x) / 2, z: (selWall.start.z + selWall.end.z) / 2 };
                s.updateHouseScene((prev) => placeOpeningOnNearestWall(prev, selWall.level, mid, 'jendela'));
              }}
            >
              <Plus size={12} /> Jendela
            </button>
          </div>
          {!selWall.interior && (
            <label className="text-[11px] block">
              Enclosure Dinding
              <select
                className="input w-full mt-1"
                value={selWall.wallEnclosure ?? ''}
                onChange={(e) => {
                  const wallEnclosure = e.target.value ? (e.target.value as WallEnclosure) : undefined;
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    archWalls: prev.archWalls.map((w) => w.id === selWall.id ? { ...w, wallEnclosure } : w),
                  }));
                }}
              >
                <option value="">Otomatis</option>
                {WALL_ENCLOSURES.map((value) => <option key={value} value={value}>{value === 'closed' ? 'Tertutup penuh' : value === 'half' ? 'Setengah tinggi' : 'Terbuka'}</option>)}
              </select>
            </label>
          )}
        </div>
      )}

      {selOpening && (
        <div className="rounded-xl p-3 space-y-2.5" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
          <div className="flex items-center justify-between">
            <span className="font-bold">Bukaan: {selOpening.kind.replace(/_/g, ' ')}</span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                s.updateHouseScene((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                  openings: prev.openings.filter((o) => o.id !== selOpening.id),
                }));
                s.setArchSelection([]);
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
          <label className="block text-[11px]">
            Geser Sepanjang Dinding ({Math.round(selOpening.t * 100)}%)
            <input
              type="range"
              min={0.08}
              max={0.92}
              step={0.02}
              value={selOpening.t}
              onChange={(e) => {
                const rawT = parseFloat(e.target.value);
                const t = Math.min(0.98, Math.max(0.02, Number.isFinite(rawT) ? rawT : selOpening.t));
                s.updateHouseScene((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                  openings: prev.openings.map((o) => (o.id === selOpening.id ? { ...o, t } : o)),
                }), false);
              }}
              className="w-full mt-1"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px]">
              Lebar (m)
              <input
                className="input w-full mt-1"
                type="number"
                step="0.1"
                min="0.35"
                max="4.5"
                value={selOpening.widthM}
                onChange={(e) => {
                  const parsedW = parseFloat(e.target.value);
                  const widthM = Math.min(4.5, Math.max(0.35, Number.isFinite(parsedW) ? parsedW : 0.9));
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    openings: prev.openings.map((o) => (o.id === selOpening.id ? { ...o, widthM } : o)),
                  }));
                }}
              />
            </label>
            <label className="text-[11px]">
              Tinggi (m)
              <input
                className="input w-full mt-1"
                type="number"
                step="0.1"
                min="0.35"
                max="3.5"
                value={selOpening.heightM}
                onChange={(e) => {
                  const parsedH = parseFloat(e.target.value);
                  const heightM = Math.min(3.5, Math.max(0.35, Number.isFinite(parsedH) ? parsedH : 2.1));
                  s.updateHouseScene((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                    openings: prev.openings.map((o) => (o.id === selOpening.id ? { ...o, heightM } : o)),
                  }));
                }}
              />
            </label>
          </div>
          {selOpening.kind.startsWith('pintu') && (
            <button type="button" className="btn btn-sm btn-secondary w-full" onClick={() => s.toggleArchDoor(selOpening.id)}>
              Buka / Tutup Daun Pintu
            </button>
          )}
        </div>
      )}

      {selFurn && (
        <div className="rounded-xl p-3 space-y-2.5" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
          <div className="flex items-center justify-between">
            <span className="font-bold">{selFurn.label}</span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                s.updateHouseScene((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                  furniture: prev.furniture.filter((f) => f.id !== selFurn.id),
                }));
                s.setArchSelection([]);
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              className="btn btn-sm btn-secondary flex-1"
              onClick={() => s.updateHouseScene((prev) => ({
                ...prev,
                meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                furniture: prev.furniture.map((f) => (f.id === selFurn.id ? { ...f, rotationDeg: (f.rotationDeg + 90) % 360 } : f)),
              }))}
            >
              Putar 90°
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => s.updateHouseScene((p) => moveRoomOrElement(p, selFurn.id, -0.2, 0))}><ArrowLeft size={12} /></button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => s.updateHouseScene((p) => moveRoomOrElement(p, selFurn.id, 0.2, 0))}><ArrowRight size={12} /></button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => s.updateHouseScene((p) => moveRoomOrElement(p, selFurn.id, 0, -0.2))}><ArrowUp size={12} /></button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => s.updateHouseScene((p) => moveRoomOrElement(p, selFurn.id, 0, 0.2))}><ArrowDown size={12} /></button>
          </div>
        </div>
      )}

      {/* Ringkasan Rumah & Atap / Fasad */}
      <div className="space-y-2.5">
        <div className="font-bold text-[12px]">Ringkasan Bangunan &amp; Tapak</div>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg p-2" style={{ background: 'var(--bg-secondary)' }}>
            <div style={{ color: 'var(--text-tertiary)' }}>Luas Bangunan</div>
            <div className="font-bold text-[13px]">{totalArea.toFixed(1)} m² ({scene.levels.length} Lt)</div>
            {areas.carportM2 > 0 && (
              <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                +{areas.carportM2.toFixed(1)} m² carport
              </div>
            )}
          </div>
          <div className="rounded-lg p-2" style={{ background: 'var(--bg-secondary)' }}>
            <div style={{ color: 'var(--text-tertiary)' }}>KDB Lahan</div>
            <div className="font-bold text-[13px]">{kdbPct}% ({scene.site.landWidthM}×{scene.site.landDepthM}m)</div>
          </div>
        </div>
        {siteRegulationWarnings.length > 0 && (
          <div
            role="alert"
            data-testid="inspector-site-warnings"
            className="rounded-lg p-2.5 text-[11px] flex flex-col gap-1"
            style={{
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
            }}
          >
            <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
              <AlertTriangle size={13} className="shrink-0" />
              <span>Peringatan Aturan Lahan Non-Default</span>
            </div>
            {siteRegulationWarnings.map((w) => (
              <div key={w.code} className="leading-snug text-amber-900 dark:text-amber-200">
                • {w.message}
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px]">
            Gaya Fasad
            <select
              className="input w-full mt-1"
              value={scene.facade.style}
              onChange={(e) => {
                const style = e.target.value as ArchFacade['style'];
                s.updateHouseScene((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                  facade: { ...prev.facade, style },
                }));
              }}
            >
              {(Object.keys(STYLE_LABELS) as ArchFacade['style'][]).map((k) => (
                <option key={k} value={k}>{STYLE_LABELS[k]}</option>
              ))}
            </select>
          </label>
          <label className="text-[11px]">
            Model Atap
            <select
              className="input w-full mt-1"
              value={scene.roof.type}
              onChange={(e) => {
                const roofType = e.target.value as ArchRoof['type'];
                s.updateHouseScene((prev) => ({
                  ...prev,
                  meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                  roof: { ...prev.roof, type: roofType },
                  facade: { ...prev.facade, roofType },
                }));
              }}
            >
              <option value="pelana">Pelana</option>
              <option value="limasan">Limasan</option>
              <option value="sandar">Sandar (Miring 1 Arah)</option>
              <option value="perisai">Perisai</option>
              <option value="datar">Dak Beton</option>
            </select>
          </label>
        </div>

        <label className="block text-[11px]">
          Kelas Finishing &amp; Material RAB
          <select
            className="input w-full mt-1"
            value={scene.spec.finishing}
            onChange={(e) => {
              const finishing = e.target.value as 'standar' | 'menengah' | 'premium';
              s.updateHouseScene((prev) => ({
                ...prev,
                meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                spec: { ...prev.spec, finishing },
              }));
            }}
          >
            <option value="standar">Standar (Ekonomis)</option>
            <option value="menengah">Menengah</option>
            <option value="premium">Premium</option>
          </select>
        </label>

        <div className="space-y-1.5 pt-1">
          <div className="text-[11px] font-semibold">Elemen Fasad (Sinkron ke RAB)</div>
          {(
            [
              ['canopy', 'Kanopi Teras'],
              ['balcony', 'Balkon Lantai Atas'],
              ['secondarySkin', 'Secondary Skin Kisi Kayu'],
              ['fence', 'Pagar Depan'],
            ] as [keyof Pick<ArchFacade, 'canopy' | 'balcony' | 'secondarySkin' | 'fence'>, string][]
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between text-[11.5px] py-0.5 cursor-pointer">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(scene.facade[key])}
                disabled={key === 'balcony' && scene.levels.length < 2}
                onChange={(e) => {
                  const val = e.target.checked;
                  if (key === 'balcony' && val && scene.levels.length < 2) {
                    toast('Tambahkan Lantai 2 terlebih dahulu untuk memasang balkon', 'warning');
                    return;
                  }
                  s.updateHouseScene((prev) => {
                    const updated = {
                      ...prev,
                      meta: { ...prev.meta, revision: prev.meta.revision + 1 },
                      facade: { ...prev.facade, [key]: val },
                    };
                    return key === 'balcony' && val ? ensureBalconyAccessDoor(updated) : updated;
                  });
                }}
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
