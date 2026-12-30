import { useMemo } from 'react';
import { Box, ChevronLeft, Factory, Gauge, Receipt, Scissors } from 'lucide-react';
import { useStore } from '../../store';
import type { ProdTab } from '../../types';
import { activeScenario, fmtRp } from '../../production/hpp';
import { buildProduction } from '../../production';
import { buildFrame } from '../../production/frame';
import { planPartCuts, totalBuy } from '../../production/cutlist';
import { hppTotals } from '../../production/hpp2';
import { overallProgress } from '../../production/status';
import { isHouseDomain, isInteriorDomain, isKitchenDomain, PRODUCTION_GUARD_MESSAGES, resolveProductionDomain } from '../../production/productionGuard';
import { downloadBlob } from '../../lib/utils';
import { useIsMobile } from '../ui';
import { CuttingTab } from './CuttingTab';
import { FramePanel } from './FramePanel';
import { HppTab } from './HppTab';

function KpiChip({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'ok' | 'warn' }) {
  return (
    <div className="kpi-chip" title={sub ? `${label}: ${value} (${sub})` : `${label}: ${value}`}>
      <span className="kpi-chip-l">{label}</span>
      <b className="kpi-chip-v mono" style={tone === 'warn' ? { color: 'var(--warning)' } : tone === 'ok' ? { color: 'var(--brand-primary)' } : undefined}>{value}</b>
    </div>
  );
}

/** Mode Produksi — Rangka 3D (melayang di atas viewport utama) · Cutting List · HPP. */
export function ProductionMode() {
  const s = useStore();
  const isMobile = useIsMobile();
  const tab = s.prodTab;
  const prod = s.settings.production;
  const scenario = activeScenario(s.settings);
  const frame = useMemo(() => buildFrame(s.items, s.walls, s.settings, prod.frameMaterial), [s.items, s.walls, s.settings, prod.frameMaterial]);
  const bundle = useMemo(() => buildProduction(s.items, s.settings, scenario.method), [s.items, s.settings, scenario.method]);
  const plans = useMemo(() => planPartCuts(bundle.parts ?? []), [bundle.parts]);
  const rows = prod.hppRows[scenario.id] ?? [];
  const totals = useMemo(() => hppTotals(rows, scenario.margin, scenario.ppnOn), [rows, scenario.margin, scenario.ppnOn]);
  const sheetCount = bundle.nests.reduce((a, n) => a + n.sheets.length, 0);
  const worstWaste = bundle.nests.reduce((a, n) => Math.max(a, n.wastePct), 0);
  const progress = overallProgress(s.items.map((i) => i.config.prodStatus));
  const methodLabel = scenario.method === 'papan_hpl' ? 'Papan + HPL' : 'Rangka + ACP';
  const domainState = resolveProductionDomain({ designDomain: s.designDomain, houseScene: s.houseScene, items: s.items });
  const houseReady = isHouseDomain(domainState) && domainState.scene === 'ready';
  const housePending = isHouseDomain(domainState) && domainState.scene === 'pending';
  const showCabinetControls = isKitchenDomain(domainState) || isInteriorDomain(domainState);
  const structuralStatus = !s.houseScene?.structural ? 'missing' : s.houseScene.sourceGeometryHash !== s.houseScene.meta.geometryHash ? 'stale' : 'ready';
  const structural = s.houseScene?.structural;
  const foundationVolume = structural?.foundations.reduce((sum, foundation) => sum + ((foundation.topWidth + foundation.bottomWidth) / 2) * foundation.height * Math.hypot(foundation.end.x - foundation.start.x, foundation.end.z - foundation.start.z), 0) ?? 0;
  const concreteVolume = structural ? structural.columns.reduce((sum, column) => sum + column.width * column.depth * column.height, 0) + structural.beams.reduce((sum, beam) => sum + beam.width * beam.depth * Math.hypot(beam.end.x - beam.start.x, beam.end.z - beam.start.z), 0) + structural.slabs.reduce((sum, slab) => sum + slab.area * slab.thickness, 0) : 0;
  const exportPartsCsv = () => {
    const lines = [['Kode', 'Kabinet', 'Jenis', 'Material', 'Lebar mm', 'Tinggi mm', 'Tebal mm'], ...(bundle.parts ?? []).map((part) => [part.code, part.itemTag, part.kind, part.material, part.cut.w, part.cut.h, part.cut.d])];
    const csv = lines.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadBlob(`${s.projectName}_daftar-potong.csv`, new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  };

  const tabs: [ProdTab, string, React.ReactNode][] = [['rangka', 'Rangka 3D', <Box size={13} key="a" />], ['cutting', 'Cutting List', <Scissors size={13} key="b" />], ['hpp', 'HPP', <Receipt size={13} key="c" />]];
  const rangka = tab === 'rangka';
  return (
    <div className="absolute inset-0 z-40 flex flex-col" style={{ pointerEvents: rangka ? 'none' : 'auto', background: rangka ? 'transparent' : 'var(--bg-main)', color: 'var(--text-primary)' }}>
      <div className="shrink-0" style={{ pointerEvents: 'auto', background: 'var(--bg-panel)', borderBottom: '1px solid var(--border)', boxShadow: rangka ? 'var(--shadow-sm)' : undefined }}>
        <div className="prod-tabbar" style={{ minHeight: 42, padding: '4px 10px' }}>
          <span className="badge badge-ok shrink-0" style={{ padding: '2px 7px', fontSize: 10.5 }}><Factory size={11} />PRODUKSI</span>
          <div className="seg shrink-0">{tabs.map(([id, label, icon]) => <button key={id} className={tab === id ? 'active' : ''} style={{ height: 28, fontSize: 12, padding: '0 10px' }} onClick={() => s.setProdTab(id)}>{icon}{label}</button>)}</div>
          <div className="kpi-inline-strip">
            <KpiChip label="Kabinet" value={String(bundle.items.length)} sub={`${frame.blocks.length} blok rangka`} />
            <KpiChip label="Rangka" value={`${totalBuy(plans)} btg`} sub={`${(plans.reduce((sum, plan) => sum + plan.lengthMm, 0) / 1000).toFixed(1)} m hollow`} />
            <KpiChip label="Panel" value={`${sheetCount} lbr`} sub={`${bundle.panels.length} panel · waste ${worstWaste.toFixed(0)}%`} tone={worstWaste > 15 ? 'warn' : undefined} />
            {!!bundle.concreteExisting?.length && <KpiChip label="Beton eksisting" value={`${bundle.concreteExisting.length} unit`} />}
            <KpiChip label="Est. HPP" value={rows.length ? fmtRp(totals.estTotal) : '—'} sub={rows.length ? `${rows.length} item` : 'buka tab HPP'} />
            <KpiChip label="Harga Jual" value={rows.length ? fmtRp(totals.sellFinal) : '—'} sub={`margin ${scenario.margin}%${scenario.ppnOn ? ' + PPN' : ''}`} tone="ok" />
            <KpiChip label="Progres" value={`${progress}%`} sub="status produksi" />
            {showCabinetControls && <div className="flex items-center gap-1" data-testid="interior-production-controls">
              <span className="text-[10px] font-semibold">Visual:</span>
              {(['solid', 'frame', 'frame_acp', 'exploded'] as const).map((view) => <button key={view} type="button" className={`btn btn-sm ${prod.frameView === view ? 'pill-active' : 'btn-ghost'}`} data-testid={`production-view-${view}`} onClick={() => {
                if (view === 'exploded' && !s.explodeAmount) s.setExplodeView(150, false);
                s.setFrame({ frameView: view });
              }}>{view === 'solid' ? 'Rakitan Utuh' : view === 'frame' ? 'Rangka' : view === 'frame_acp' ? 'Rangka + ACP' : 'Urai'}</button>)}
              <select aria-label="Konstruksi kabinet" value={prod.frameConstruction ?? 'auto'} onChange={(event) => s.setFrame({ frameConstruction: event.target.value as 'auto' | 'multiplek18' | 'hollow_acp' })}><option value="multiplek18">Multiplek 18 mm</option><option value="hollow_acp">Hollow + ACP</option><option value="auto">Otomatis</option></select>
              <select aria-label="Ukuran profil hollow" value={prod.hollowProfileMm ?? 20} onChange={(event) => s.setFrame({ hollowProfileMm: Number(event.target.value) === 25 ? 25 : 20 })}><option value={20}>Hollow 20 mm</option><option value={25}>Hollow 25 mm</option></select>
              <label className="flex items-center gap-1 text-[10px]">Urai Kabinet<input aria-label="Urai Kabinet" data-testid="cabinet-explode-slider" type="range" min="0" max="1000" step="50" value={s.explodeAmount} onChange={(event) => {
                s.setExplodeView(Number(event.target.value), false);
                if (prod.frameView !== 'exploded') s.setFrame({ frameView: 'exploded' });
              }} /></label>
              <button type="button" className="btn btn-sm btn-secondary" onClick={exportPartsCsv}>Unduh daftar potong CSV</button>
            </div>}
          </div>
          <span className="flex-1" />
          <span className="badge shrink-0 hidden sm:inline-flex" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-secondary)', fontSize: 11 }}>{methodLabel}</span>
          <button className="btn btn-sm btn-secondary shrink-0" style={{ height: 28, padding: '0 10px' }} onClick={() => s.setAppMode('design')}><ChevronLeft size={14} />Desain</button>
        </div>
        {houseReady && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-2" data-testid="engineering-layer-panel" style={{ borderTop: '1px solid var(--border)', pointerEvents: 'auto' }}>
            <span className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>Struktur 3D</span>
            {structural && <>
              <button type="button" className={`btn btn-sm ${s.engineeringLayers.foundation ? 'pill-active' : 'btn-secondary'}`} data-testid="toggle-structural-foundation" onClick={() => s.ui({ engineeringLayers: { ...s.engineeringLayers, foundation: !s.engineeringLayers.foundation } })}>Pondasi</button>
              <button type="button" className={`btn btn-sm ${s.engineeringLayers.concrete ? 'pill-active' : 'btn-secondary'}`} data-testid="toggle-structural-concrete" onClick={() => s.ui({ engineeringLayers: { ...s.engineeringLayers, concrete: !s.engineeringLayers.concrete } })}>Beton</button>
              <button type="button" className={`btn btn-sm ${s.engineeringLayers.rebar ? 'pill-active' : 'btn-secondary'}`} data-testid="toggle-structural-rebar" onClick={() => s.ui({ engineeringLayers: { ...s.engineeringLayers, rebar: !s.engineeringLayers.rebar } })}>Tulangan Besi</button>
              <button type="button" className={`btn btn-sm ${s.engineeringLayers.trusses ? 'pill-active' : 'btn-secondary'}`} data-testid="toggle-structural-trusses" onClick={() => s.ui({ engineeringLayers: { ...s.engineeringLayers, trusses: !s.engineeringLayers.trusses } })}>Kuda-Kuda</button>
              <button type="button" className={`btn btn-sm ${s.engineeringLayers.xray ? 'pill-active' : 'btn-secondary'}`} data-testid="toggle-structural-xray" onClick={() => s.ui({ engineeringLayers: { ...s.engineeringLayers, xray: !s.engineeringLayers.xray } })}>X-Ray</button>
            </>}
            <button type="button" className={`btn btn-sm ${s.engineeringLayers.mep ? 'pill-active' : 'btn-secondary'}`} data-testid="toggle-mep-layer" onClick={() => s.ui({ engineeringLayers: { ...s.engineeringLayers, mep: !s.engineeringLayers.mep } })}>Pipa & Titik MEP</button>
            <button type="button" className={`btn btn-sm ${s.exposedBrick ? 'pill-active' : 'btn-secondary'}`} data-testid="toggle-exposed-brick" onClick={() => s.ui({ exposedBrick: !s.exposedBrick })}>Dinding Bata</button>
            {s.engineeringLayers.mep && <span className="text-[10px]" data-testid="mep-status">MEP {s.mepStatus}: {s.mepMeshCount} mesh · {s.mepSkipped} dilewati · {s.mepBuildMs.toFixed(1)} ms</span>}
            {s.engineeringLayers.rebar && <span className="text-[10px]" data-testid="rebar-skipped-count">Tulangan dilewati: {s.engineeringRebarSkipped}</span>}
            <span className="text-[11px]" data-testid="structural-status" style={{ color: structuralStatus === 'ready' ? 'var(--brand-primary)' : 'var(--warning)' }}>
          {structuralStatus === 'ready' ? 'Graph struktur siap' : structuralStatus === 'stale' ? 'Graph struktur stale: hitung ulang dari geometri terbaru' : 'Graph struktur belum tersedia; geometri tidak dibuat'}
            </span>
            <div className="flex gap-2 text-[10px]" data-testid="house-volume-summary">
              {structural ? <><span>Pondasi {(foundationVolume / 1e9).toFixed(2)} m³</span><span>Beton {(concreteVolume / 1e9).toFixed(2)} m³</span></> : <span>Volume pondasi/beton belum tersedia karena graph struktur belum dihitung.</span>}
              {s.houseScene?.mep ? <span>MEP: {s.houseScene.mep.electrical.lighting.length} lampu · {s.houseScene.mep.electrical.outlets.length} stopkontak</span> : <span>Data MEP belum tersedia.</span>}
            </div>
            {s.explodeHouseAmount > 0 && <button type="button" className="btn btn-sm btn-primary" data-testid="reassemble-explode" onClick={() => s.setHouseExplode(0)}>Rakit Kembali (Tutup Urai)</button>}
            <label className="flex items-center gap-2 text-[11px]">Urai Per Lantai<input aria-label="Urai Per Lantai" type="range" min="0" max="2400" step="100" value={s.explodeHouseAmount} onChange={(event) => s.setHouseExplode(Number(event.target.value))} /></label>
          </div>
        )}
      </div>

      {housePending && (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="panel rounded-2xl p-5 text-center max-w-sm" role="status" data-testid="house-production-pending" style={{ pointerEvents: 'auto' }}>
            {PRODUCTION_GUARD_MESSAGES.housePending}
          </div>
        </div>
      )}
      {rangka && !housePending && (
        <div className="flex-1 min-h-0 relative" style={{ pointerEvents: 'none' }}>
          {!s.items.length ? (
            <div className="absolute inset-0 flex items-center justify-center p-6"><div className="panel rounded-2xl p-5 text-center max-w-sm" style={{ pointerEvents: 'auto' }}><Gauge size={28} style={{ color: 'var(--text-tertiary)' }} className="mx-auto mb-2" /><b>Belum ada kabinet</b><p className="text-[12.5px] mt-1" style={{ color: 'var(--text-secondary)' }}>Kembali ke Mode Desain atau jalankan Magic Generator untuk membuat layout, lalu rangka akan tampil di sini.</p><button className="btn btn-primary btn-sm mt-3" onClick={() => s.setAppMode('design')}>Kembali ke Desain</button></div></div>
          ) : isMobile ? (
            <FramePanelWrap compact><FramePanel result={frame} parts={bundle.parts ?? []} compact /></FramePanelWrap>
          ) : (
            <div className="absolute" style={{ left: 12, top: 12, bottom: 12, pointerEvents: 'none', display: 'flex' }}><div style={{ pointerEvents: 'auto', maxHeight: '100%', display: 'flex' }}><FramePanel result={frame} parts={bundle.parts ?? []} /></div></div>
          )}
        </div>
      )}
      {rangka && showCabinetControls && s.explodeAmount > 0 && <button type="button" className="fixed bottom-5 right-5 z-[80] btn btn-primary shadow-xl" data-testid="reassemble-explode" style={{ pointerEvents: 'auto' }} onClick={() => s.setExplodeView(0)}>Rakit Kembali (Tutup Urai)</button>}
      {showCabinetControls && (tab === 'rangka' || tab === 'cutting') && (bundle.parts ?? []).length > 0 && <div className="fixed right-4 bottom-16 z-[80] max-h-44 overflow-auto rounded-lg p-2 text-[10px]" data-testid="production-part-codes" style={{ pointerEvents: 'auto', background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>{(bundle.parts ?? []).map((part) => <div key={part.id} className="mono">{part.code} · {part.itemTag} · {part.kind}</div>)}</div>}
      {tab === 'cutting' && !housePending && <div className="flex-1 min-h-0"><CuttingTab items={s.items} frame={frame} bundle={bundle} methodLabel={methodLabel} /></div>}
      {tab === 'hpp' && !housePending && <div className="flex-1 min-h-0"><HppTab items={s.items} walls={s.walls} settings={s.settings} scenario={scenario} /></div>}
    </div>
  );
}

function FramePanelWrap({ children }: { children: React.ReactNode; compact?: boolean }) {
  return <div className="absolute inset-0" style={{ pointerEvents: 'none' }}><div style={{ pointerEvents: 'auto' }}>{children}</div></div>;
}
