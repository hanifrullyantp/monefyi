import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Check, Download, ExternalLink, FileSpreadsheet, RefreshCw, Upload, X } from 'lucide-react';
import type { Project, RabResult } from '@rab-module/data/types';
import {
  houseSceneV1Schema,
  projectToHouseScene,
  type HouseSceneV1,
  type RabSnapshot,
} from '@rab-module/integration/houseSceneContract';
import {
  buildFroyek3dStudioUrl,
  computeProjectAndRabFromScene,
  startFroyek3dHostBridge,
  type StudioDomainMode,
} from '../../services/froyek3dBridge';

interface Froyek3DStudioModalProps {
  open: boolean;
  onClose: () => void;
  project: Project;
  initialRab?: RabResult;
  onApplyProject?: (updatedProject: Project, scene: HouseSceneV1, rab: RabResult) => void;
  onCreateQuotation?: (updatedProject: Project, rab: RabResult) => void | Promise<void>;
}

function fmtRp(n: number): string {
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

export default function Froyek3DStudioModal({
  open,
  onClose,
  project,
  initialRab,
  onApplyProject,
  onCreateQuotation,
}: Froyek3DStudioModalProps) {
  const [domainMode, setDomainMode] = useState<StudioDomainMode>('intero');
  const [savingQuote, setSavingQuote] = useState(false);
  const [appliedToast, setAppliedToast] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const bridgeRef = useRef<ReturnType<typeof startFroyek3dHostBridge> | null>(null);

  const initialScene = useMemo(
    () => projectToHouseScene(project, initialRab),
    [project, initialRab],
  );

  const sessionNonce = useMemo(
    () => `froyek3d-${project.id}-${Date.now().toString(36)}`,
    [project.id, open],
  );

  const [liveState, setLiveState] = useState<{
    scene: HouseSceneV1;
    project: Project;
    rab: RabResult | null;
    snapshot: RabSnapshot | undefined;
  }>({
    scene: initialScene,
    project,
    rab: initialRab ?? null,
    snapshot: initialScene.rabSnapshot,
  });

  useEffect(() => {
    if (!open) return;
    const initCalc = computeProjectAndRabFromScene(project, initialScene);
    setLiveState({
      scene: { ...initialScene, rabSnapshot: initCalc.snapshot },
      project: initCalc.project,
      rab: initCalc.rab,
      snapshot: initCalc.snapshot,
    });

    const bridge = startFroyek3dHostBridge({
      sessionNonce,
      initialProject: initCalc.project,
      initialScene,
      getTargetWindow: () => iframeRef.current?.contentWindow ?? null,
      onSceneUpdated: (payload) => {
        setLiveState({
          scene: payload.scene,
          project: payload.project,
          rab: payload.rab,
          snapshot: payload.snapshot,
        });
        onApplyProject?.(payload.project, payload.scene, payload.rab);
      },
      onSaveRequested: async (payload) => {
        setLiveState({
          scene: payload.scene,
          project: payload.project,
          rab: payload.rab,
          snapshot: payload.snapshot,
        });
        onApplyProject?.(payload.project, payload.scene, payload.rab);
        if (payload.target === 'estimator_quotation' || payload.target === 'both') {
          if (onCreateQuotation) {
            setSavingQuote(true);
            try {
              await onCreateQuotation(payload.project, payload.rab);
            } finally {
              setSavingQuote(false);
            }
          }
        }
        setAppliedToast('Desain & RAB tersinkron ke Froyek');
        setTimeout(() => setAppliedToast(null), 2600);
      },
    });
    bridgeRef.current = bridge;

    return () => {
      bridge.dispose();
      bridgeRef.current = null;
    };
  }, [open, project.id, sessionNonce]);

  const embedUrl = useMemo(
    () => (open ? buildFroyek3dStudioUrl(initialScene, { mode: domainMode, embed: true }) : ''),
    [open, initialScene, domainMode],
  );

  if (!open) return null;

  const snap = liveState.snapshot;

  const handleOpenNewTab = () => {
    const url = buildFroyek3dStudioUrl(liveState.scene, { mode: domainMode, embed: false });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleDownload = () => {
    const blob = new Blob([JSON.stringify(liveState.scene, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.froyek3d.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const parsed = houseSceneV1Schema.safeParse(JSON.parse(await f.text()));
      if (!parsed.success) return;
      const calc = computeProjectAndRabFromScene(project, parsed.data);
      setLiveState({ scene: parsed.data, project: calc.project, rab: calc.rab, snapshot: calc.snapshot });
      onApplyProject?.(calc.project, parsed.data, calc.rab);
      setAppliedToast('File .froyek3d diimpor & dihitung ulang');
      setTimeout(() => setAppliedToast(null), 2600);
    } catch {
      /* abaikan file rusak */
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-slate-950/90 backdrop-blur-sm">
      {/* Live RAB & Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-900 border-b border-slate-800 text-white">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <Box className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold truncate">{liveState.scene.meta.projectName}</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Rev #{liveState.scene.meta.revision} · 2-Way Live RAB
              </span>
              {appliedToast && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                  <Check className="w-3 h-3" /> {appliedToast}
                </span>
              )}
            </div>
            {snap && (
              <p className="text-[11px] text-slate-300 mt-0.5">
                Total RAB: <strong className="text-emerald-400">{fmtRp(snap.totalRp)}</strong> ·{' '}
                <span>{fmtRp(snap.perM2Rp)}/m²</span> · Lantai {snap.keyVolumes.floorM2.toFixed(1)} m² · Dinding {snap.keyVolumes.wallM2.toFixed(1)} m²
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={domainMode}
            onChange={(e) => setDomainMode(e.target.value as StudioDomainMode)}
            className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-200"
            title="Server Studio 3D"
          >
            <option value="intero">3d.intero.id (Cloud)</option>
            <option value="froyek">3d.froyek.com (Cloud)</option>
            <option value="local">localhost:5173 (Dev)</option>
          </select>

          <button
            type="button"
            onClick={() => bridgeRef.current?.pushInit()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
            title="Kirim ulang state ke Studio 3D"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sync
          </button>

          <button
            type="button"
            onClick={handleOpenNewTab}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Tab Penuh
          </button>

          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
            title="Impor file .froyek3d.json"
          >
            <Upload className="w-3.5 h-3.5" /> Impor
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
            title="Unduh file .froyek3d.json"
          >
            <Download className="w-3.5 h-3.5" /> .froyek3d
          </button>

          {onApplyProject && liveState.rab && (
            <button
              type="button"
              onClick={() => {
                if (liveState.rab) onApplyProject(liveState.project, liveState.scene, liveState.rab);
                setAppliedToast('Disimpan ke Proyek RAB');
                setTimeout(() => setAppliedToast(null), 2200);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
            >
              <Check className="w-3.5 h-3.5" /> Simpan ke RAB
            </button>
          )}

          {onCreateQuotation && liveState.rab && (
            <button
              type="button"
              disabled={savingQuote}
              onClick={async () => {
                if (!liveState.rab) return;
                setSavingQuote(true);
                try {
                  await onCreateQuotation(liveState.project, liveState.rab);
                } finally {
                  setSavingQuote(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> {savingQuote ? 'Menyimpan...' : 'Buat Penawaran'}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white transition-colors"
            aria-label="Tutup Studio 3D"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Embedded Interactive Studio 3D Canvas */}
      <iframe
        ref={iframeRef}
        src={embedUrl}
        onLoad={() => bridgeRef.current?.pushInit()}
        title={`Froyek Studio 3D - ${project.name}`}
        className="w-full flex-1 border-0 bg-slate-950"
        allow="fullscreen; microphone"
      />

      <input
        ref={importRef}
        type="file"
        accept=".json,.froyek3d.json"
        className="hidden"
        onChange={handleImportFile}
      />
    </div>
  );
}

