import { useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import type { KitchenShape } from '../../types';
import { COUNTERTOP_TYPES } from '../../lib/constants';
import {
  ACP_CATALOG_COLORS,
  ACP_CATALOG_COLOR_IDS,
  ACP_CATALOG_IMAGE_URL,
  ACP_CATALOG_MODELS,
  getAcpCatalogModel,
  type AcpColorId,
  type AcpCatalogModel,
  type NormalizedRect,
} from '../../lib/acpCatalogPresets';

export type AcpColorTarget = 'upper' | 'lower' | 'all';

export interface AcpCatalogSelection {
  catalogPresetId?: string;
  upperColorId: AcpColorId;
  lowerColorId: AcpColorId;
  countertopColor?: string;
  backsplashColor?: string;
}

export interface AcpCatalogPickerProps {
  shape: KitchenShape;
  selection: AcpCatalogSelection;
  onChange: (patch: Partial<AcpCatalogSelection>) => void;
  onApplyModelSuggestion?: (model: AcpCatalogModel) => void;
}

type ViewMode = 'grid' | 'poster';

/** Util crop/hotspot CSS absolut dari NormalizedRect (0..1) — dipakai mode grid & poster. */
function cropStyle(rect: NormalizedRect): React.CSSProperties {
  return {
    position: 'absolute',
    maxWidth: 'none',
    width: `${100 / rect.w}%`,
    height: `${100 / rect.h}%`,
    left: `${-(rect.x / rect.w) * 100}%`,
    top: `${-(rect.y / rect.h) * 100}%`,
  };
}

function hotspotStyle(rect: NormalizedRect): React.CSSProperties {
  return {
    position: 'absolute',
    left: `${rect.x * 100}%`,
    top: `${rect.y * 100}%`,
    width: `${rect.w * 100}%`,
    height: `${rect.h * 100}%`,
  };
}

/** Fallback SVG rapi bila foto katalog gagal dimuat (mis. environment test headless). */
function ModelPhotoFallback({ model }: { model: AcpCatalogModel }) {
  const color = ACP_CATALOG_COLORS[model.lowerColorId]?.hex ?? '#C9A97A';
  const upper = ACP_CATALOG_COLORS[model.upperColorId]?.hex ?? color;
  return (
    <svg viewBox="0 0 160 100" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" role="img" aria-label={model.title}>
      <rect width="160" height="100" fill="#EDE9E2" />
      <rect x="0" y="0" width="160" height="40" fill={upper} opacity={0.85} />
      <rect x="0" y="62" width="160" height="38" fill={color} opacity={0.9} />
      <rect x="0" y="58" width="160" height="4" fill="#D8D2C6" />
    </svg>
  );
}

function ModelPhoto({ model, className }: { model: AcpCatalogModel; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <ModelPhotoFallback model={model} />;
  return (
    <div className={`relative overflow-hidden w-full h-full ${className ?? ''}`}>
      <img
        src={ACP_CATALOG_IMAGE_URL}
        alt={model.title}
        style={cropStyle(model.photoCrop)}
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function ModelCard({
  model, selected, recommended, onSelect,
}: { model: AcpCatalogModel; selected: boolean; recommended: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="tile p-0 flex flex-col overflow-hidden text-left relative"
      style={selected ? { borderColor: 'var(--brand-primary)', boxShadow: '0 0 0 2px var(--brand-primary)' } : undefined}
      aria-pressed={selected}
    >
      {selected && (
        <span className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: 'var(--brand-primary)' }}>
          <Check size={11} />Terpilih
        </span>
      )}
      <div className="w-full aspect-[16/10]" style={{ background: '#EDE9E2' }}>
        <ModelPhoto model={model} />
      </div>
      <div className="p-2 flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[15px] font-extrabold leading-none" style={{ color: 'var(--brand-primary)' }}>{model.code}.</span>
          <span className="text-[11px] font-bold leading-tight line-clamp-2">{model.title}</span>
        </div>
        <span className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>Layout: {model.subtitle}</span>
        <span className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>Warna: {model.materialLabel}</span>
        {recommended && (
          <span className="mt-1 self-start rounded-full px-1.5 py-0.5 text-[9.5px] font-bold" style={{ background: 'rgba(16,185,129,0.15)', color: '#059669' }}>
            Cocok dgn Ruangan
          </span>
        )}
      </div>
    </button>
  );
}

function PosterHotspot({
  model, selected, onSelect,
}: { model: AcpCatalogModel; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`${model.code}. ${model.title}`}
      aria-pressed={selected}
      className="absolute rounded-lg transition-all"
      style={{
        ...hotspotStyle(model.cardHotspot),
        border: selected ? '3px solid #10B981' : '3px solid transparent',
        background: selected ? 'rgba(16,185,129,0.08)' : 'transparent',
      }}
    >
      {selected && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-white whitespace-nowrap" style={{ background: '#10B981' }}>
          <Check size={11} />Terpilih
        </span>
      )}
    </button>
  );
}

/** Enam bulatan warna resmi ACP Doff persis bar bawah poster katalog. */
function ColorSwatches({
  activeColorId, onPick,
}: { activeColorId: AcpColorId | undefined; onPick: (id: AcpColorId) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {ACP_CATALOG_COLOR_IDS.map((id) => {
        const preset = ACP_CATALOG_COLORS[id];
        const active = activeColorId === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onPick(id)}
            className="flex flex-col items-center gap-1"
            aria-pressed={active}
            title={`${preset.name} — ${preset.subtitle}`}
          >
            <span
              className="w-9 h-9 rounded-full"
              style={{ background: preset.hex, border: active ? '3px solid var(--brand-primary)' : '2px solid var(--border)', boxShadow: active ? '0 0 0 2px var(--bg-panel)' : undefined }}
            />
            <span className="text-[10px] font-semibold text-center leading-none">{preset.name}</span>
            <span className="text-[9px] text-center leading-none" style={{ color: 'var(--text-tertiary)' }}>{preset.subtitle}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Step 3 persis poster "KATALOG KITCHEN SET ACP DOFF": grid 10 model (default)
 * atau poster utuh interaktif, + bar bawah 6 warna ACP Doff untuk kombinasi
 * 2-warna bebas (kabinet atas / kabinet bawah & tall / 1 warna semua).
 */
export function AcpCatalogPicker({ shape, selection, onChange, onApplyModelSuggestion }: AcpCatalogPickerProps) {
  const [view, setView] = useState<ViewMode>('grid');
  const [colorTarget, setColorTarget] = useState<AcpColorTarget>('upper');
  const selectedModel = selection.catalogPresetId ? getAcpCatalogModel(selection.catalogPresetId) : undefined;

  const selectModel = (model: AcpCatalogModel) => {
    onChange({
      catalogPresetId: model.code,
      upperColorId: model.upperColorId,
      lowerColorId: model.lowerColorId,
    });
  };

  const pickColor = (id: AcpColorId) => {
    if (colorTarget === 'all') onChange({ upperColorId: id, lowerColorId: id });
    else if (colorTarget === 'upper') onChange({ upperColorId: id });
    else onChange({ lowerColorId: id });
  };

  const swapColors = () => onChange({ upperColorId: selection.lowerColorId, lowerColorId: selection.upperColorId });

  const activeColorId = colorTarget === 'upper' ? selection.upperColorId : colorTarget === 'lower' ? selection.lowerColorId : selection.upperColorId === selection.lowerColorId ? selection.upperColorId : undefined;

  const suggestsExtra = selectedModel?.flags?.suggestDoubleStack || selectedModel?.flags?.suggestCeilingFiller;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-[16px] font-extrabold leading-tight">KATALOG KITCHEN SET ACP DOFF — 10 MODEL KITCHEN SET MINIMALIS MODERN</h3>
        <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          Desain Frameless (Tanpa Rangka Luar) • Anti Rayap &amp; Tahan Air • 100% Aluminium Composite Panel Matte Finish
        </p>
      </div>

      <div className="seg self-start">
        <button type="button" className={view === 'grid' ? 'active' : ''} onClick={() => setView('grid')}>Grid Katalog 10 Model</button>
        <button type="button" className={view === 'poster' ? 'active' : ''} onClick={() => setView('poster')}>Poster Utuh Interaktif</button>
      </div>

      {view === 'grid' ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {ACP_CATALOG_MODELS.map((model) => (
            <ModelCard
              key={model.code}
              model={model}
              selected={selectedModel?.code === model.code}
              recommended={model.recommendedShapes.includes(shape)}
              onSelect={() => selectModel(model)}
            />
          ))}
        </div>
      ) : (
        <div className="relative w-full rounded-xl overflow-hidden" style={{ aspectRatio: '16 / 9', border: '1px solid var(--border)' }}>
          <img
            src={ACP_CATALOG_IMAGE_URL}
            alt="Poster Katalog Kitchen Set ACP Doff"
            className="absolute inset-0 w-full h-full object-cover"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
          {ACP_CATALOG_MODELS.map((model) => (
            <PosterHotspot key={model.code} model={model} selected={selectedModel?.code === model.code} onSelect={() => selectModel(model)} />
          ))}
        </div>
      )}

      {selectedModel && suggestsExtra && onApplyModelSuggestion && (
        <button type="button" className="btn btn-secondary btn-sm self-start" onClick={() => onApplyModelSuggestion(selectedModel)}>
          Terapkan saran 2-lapis/tutup plafon model ini
        </button>
      )}

      <section className="rounded-xl p-3 flex flex-col gap-3" style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
        <h4 className="text-[13px] font-extrabold text-center tracking-wide">PILIHAN WARNA ACP DOFF (MATTE FINISH)</h4>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="seg">
            <button type="button" className={colorTarget === 'upper' ? 'active' : ''} onClick={() => setColorTarget('upper')}>Ubah Warna: Kabinet Atas</button>
            <button type="button" className={colorTarget === 'lower' ? 'active' : ''} onClick={() => setColorTarget('lower')}>Ubah Warna: Kabinet Bawah &amp; Tall</button>
            <button type="button" className={colorTarget === 'all' ? 'active' : ''} onClick={() => setColorTarget('all')}>1 Warna Semua</button>
          </div>
          <button type="button" className="btn btn-secondary btn-sm gap-1.5" onClick={swapColors}><RefreshCw size={13} />Tukar Atas &amp; Bawah</button>
        </div>
        <ColorSwatches activeColorId={activeColorId} onPick={pickColor} />
        <div className="grid sm:grid-cols-2 gap-3 pt-1" style={{ borderTop: '1px solid var(--border)' }}>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Top Table</span>
            <select className="input" value={selection.countertopColor ?? ''} onChange={(e) => onChange({ countertopColor: e.target.value || undefined })}>
              <option value="">Default model</option>
              {Object.entries(COUNTERTOP_TYPES).map(([key, ct]) => <option key={key} value={ct.base}>{ct.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>Backsplash</span>
            <select className="input" value={selection.backsplashColor ?? ''} onChange={(e) => onChange({ backsplashColor: e.target.value || undefined })}>
              <option value="">Default model</option>
              {Object.entries(COUNTERTOP_TYPES).map(([key, ct]) => <option key={key} value={ct.base}>{ct.name}</option>)}
            </select>
          </label>
        </div>
      </section>
    </div>
  );
}
