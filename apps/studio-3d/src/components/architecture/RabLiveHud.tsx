import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Download, FileSpreadsheet, Link2, Save, TrendingDown, TrendingUp } from 'lucide-react';
import { useStore } from '../../store';
import { downloadFroyek3dFile, triggerFroyekSave } from '../../architecture/bridgeRuntime';
import { computeHouseAreas, dist2D } from '../../architecture/geometry';
import { toast, useIsMobile } from '../ui';

function fmtRp(n: number): string {
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

export function RabLiveHud() {
  const s = useStore();
  const isMobile = useIsMobile();
  const connected = s.froyekSession.connected;
  const [collapsed, setCollapsed] = useState(!connected);

  useEffect(() => {
    if (connected) setCollapsed(false);
  }, [connected]);

  if (isMobile || s.designDomain !== 'architecture' || !s.houseScene) return null;

  const scene = s.houseScene;
  const rab = scene.rabSnapshot;
  const budget = scene.meta.budgetTargetRp;

  const areas = computeHouseAreas(scene);
  const fallbackFloorM2 = areas.buildingAreaM2;
  const fallbackWallM2 = scene.archWalls.reduce(
    (sum, w) => sum + dist2D(w.start, w.end) * w.heightM,
    0,
  );
  const fallbackDoors = scene.openings.filter((o) => o.kind.startsWith('pintu')).length;
  const fallbackWindows = scene.openings.length - fallbackDoors;

  const delta = rab?.baselineTotalRp !== undefined ? rab.totalRp - rab.baselineTotalRp : 0;
  const budgetPct = rab && budget && budget > 0 ? Math.min(140, (rab.totalRp / budget) * 100) : null;
  const overBudget = budgetPct !== null && rab && budget ? rab.totalRp > budget : false;

  const topPackages = rab
    ? Object.entries(rab.packages)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
    : [];

  const furnCount = scene.furniture.length;
  const furnSpanM = scene.furniture.reduce((sum, f) => sum + f.wM, 0);
  const hasBuilding = scene.rooms.length > 0 || fallbackFloorM2 > 0;
  const capsuleText = hasBuilding
    ? `${fallbackFloorM2.toFixed(1)} m² Bangunan${areas.carportM2 > 0 ? ` · +${areas.carportM2.toFixed(1)} m² Carport` : ''}${rab ? ` · ${fmtRp(rab.totalRp)}` : ''}`
    : `${furnCount} Unit Kabinet · Bentang ${furnSpanM.toFixed(2)} m${rab ? ` · ${fmtRp(rab.totalRp)}` : ''}`;

  return (
    <div
      data-testid="rab-live-hud"
      className={`fixed top-[112px] right-3 z-50 max-w-[calc(100vw-24px)] rounded-2xl shadow-xl backdrop-blur-md transition-all ${collapsed ? 'h-[34px]' : 'w-64'}`}
      style={{
        background: 'var(--bg-panel)',
        border: '1px solid var(--border)',
        color: 'var(--text-primary)',
        pointerEvents: 'none',
      }}
    >
      {/* Header / capsule */}
      <div
        className={`flex items-center justify-between cursor-pointer ${collapsed ? 'h-[34px] px-3 gap-2 whitespace-nowrap' : 'px-3.5 py-2.5'}`}
        onClick={() => setCollapsed((v) => !v)}
        style={{ borderBottom: collapsed ? 'none' : '1px solid var(--border)', pointerEvents: 'auto' }}
        role="button"
        aria-expanded={!collapsed}
        aria-label="Buka atau lipat rincian RAB live"
      >
        {collapsed ? (
          <>
            <div className="flex items-center gap-1.5 min-w-0 text-[11px] tabular-nums">
              <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: connected ? '#10b981' : '#f59e0b' }} />
              <span className="font-bold whitespace-nowrap" data-testid="rab-capsule-text">{capsuleText}</span>
            </div>
            <button type="button" className="btn btn-icon-sm btn-ghost shrink-0" aria-label="Toggle RAB HUD">
              <ChevronUp size={14} />
            </button>
          </>
        ) : (
          <>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: connected ? '#10b981' : '#f59e0b' }} />
                <span className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap" style={{ color: 'var(--text-tertiary)' }}>
                  {connected ? 'Live Froyek RAB' : 'Estimasi RAB 3D'}
                </span>
              </div>
              {rab ? (
                <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                  <span className="text-[15px] font-extrabold tracking-tight">{fmtRp(rab.totalRp)}</span>
                  <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{fmtRp(rab.perM2Rp)}/m²</span>
                </div>
              ) : (
                <div className="text-[12px] font-bold mt-0.5 tabular-nums">
                  {fallbackFloorM2.toFixed(1)} m² bangunan{areas.carportM2 > 0 ? ` · +${areas.carportM2.toFixed(1)} m² carport` : ''} · {fallbackWallM2.toFixed(1)} m² dinding
                </div>
              )}
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                className="btn btn-icon-sm btn-ghost"
                title="Unduh file .froyek3d.json"
                aria-label="Unduh file .froyek3d.json"
                onClick={(e) => { e.stopPropagation(); downloadFroyek3dFile(scene); toast('File .froyek3d.json diunduh', 'success'); }}
              >
                <Download size={14} />
              </button>
              <button type="button" className="btn btn-icon-sm btn-ghost" aria-label="Toggle RAB HUD">
                <ChevronDown size={15} />
              </button>
            </div>
          </>
        )}
      </div>

      {!collapsed && (
        <div className="p-3.5 space-y-2.5 text-[11.5px]">
          {rab ? (
            <>
              {delta !== 0 && (
                <div
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                  style={{
                    background: delta > 0 ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)',
                    color: delta > 0 ? '#ef4444' : '#10b981',
                  }}
                >
                  <span className="flex items-center gap-1">
                    {delta > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                    Selisih dari desain awal
                  </span>
                  <span>
                    {delta > 0 ? '+' : ''}
                    {fmtRp(delta)}
                  </span>
                </div>
              )}

              {budget && budgetPct !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <span>Target Anggaran</span>
                    <span className="font-bold" style={{ color: overBudget ? '#ef4444' : '#10b981' }}>
                      {fmtRp(budget)} ({Math.round((rab.totalRp / budget) * 100)}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-secondary)' }}>
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, budgetPct)}%`,
                        background: overBudget ? '#ef4444' : '#10b981',
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="p-1.5 rounded-lg" style={{ background: 'var(--bg-secondary)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Lantai</div>
                  <div className="font-bold">{rab.keyVolumes.floorM2.toFixed(1)} m²</div>
                </div>
                <div className="p-1.5 rounded-lg" style={{ background: 'var(--bg-secondary)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Dinding</div>
                  <div className="font-bold">{rab.keyVolumes.wallM2.toFixed(1)} m²</div>
                </div>
                <div className="p-1.5 rounded-lg" style={{ background: 'var(--bg-secondary)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Atap / P·J</div>
                  <div className="font-bold">{rab.keyVolumes.roofM2.toFixed(0)}m² · {rab.keyVolumes.doors}/{rab.keyVolumes.windows}</div>
                </div>
              </div>

              {topPackages.length > 0 && (
                <div className="space-y-1 pt-1" style={{ borderTop: '1px solid var(--border)' }}>
                  <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--text-tertiary)' }}>
                    Komponen Utama
                  </div>
                  {topPackages.map(([pkg, val]) => (
                    <div key={pkg} className="flex justify-between text-[11px]">
                      <span className="truncate pr-2" style={{ color: 'var(--text-secondary)' }}>{pkg}</span>
                      <span className="font-semibold tabular-nums">{fmtRp(val)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2">
              <div
                className="flex items-start gap-2 px-2.5 py-2 rounded-lg text-[11px]"
                style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}
              >
                <Link2 size={14} className="shrink-0 mt-0.5 text-amber-500" />
                <span>Hubungkan ke Froyek untuk kalkulasi harga AHSP real-time.</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="p-1.5 rounded-lg" style={{ background: 'var(--bg-secondary)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Bangunan</div>
                  <div className="font-bold">{scene.rooms.length} rg ({fallbackFloorM2.toFixed(1)}m²)</div>
                </div>
                <div className="p-1.5 rounded-lg" style={{ background: 'var(--bg-secondary)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Dinding</div>
                  <div className="font-bold">{fallbackWallM2.toFixed(1)} m²</div>
                </div>
                <div className="p-1.5 rounded-lg" style={{ background: 'var(--bg-secondary)' }}>
                  <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Pintu/Jdl</div>
                  <div className="font-bold">{fallbackDoors} / {fallbackWindows}</div>
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-1.5 pt-1" style={{ pointerEvents: 'auto' }}>
            {connected && !s.froyekSession.readOnly && (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-primary flex-1"
                  onClick={() => {
                    if (triggerFroyekSave('rab_project')) toast('Disimpan ke Proyek RAB Froyek', 'success');
                  }}
                >
                  <Save size={12} /> Simpan RAB
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  title="Buat Penawaran di Estimator Froyek"
                  onClick={() => {
                    if (triggerFroyekSave('estimator_quotation')) toast('Mengirim ke Penawaran Estimator...', 'success');
                  }}
                >
                  <FileSpreadsheet size={12} /> Penawaran
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              title="Unduh file .froyek3d.json"
              onClick={() => {
                downloadFroyek3dFile(scene);
                toast('File .froyek3d.json diunduh', 'success');
              }}
            >
              <Download size={12} /> {!connected ? 'Unduh .froyek3d' : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
