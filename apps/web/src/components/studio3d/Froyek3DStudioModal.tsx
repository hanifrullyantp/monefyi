import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  Radio,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { Project, RabResult } from '@rab-module/data/types';
import {
  houseSceneFilename,
  houseSceneV1Schema,
  type HouseSceneV1,
  type RabSnapshot,
} from '@rab-module/integration/houseSceneContract';
import {
  MAX_ARCH_HASH_CHARS,
  buildFroyekStudioLaunchPlan,
  computeProjectAndRabFromScene,
  createFroyek3dHostSession,
  downloadHouseSceneFile,
  generateBridgeNonce,
  openFroyekStudioTab,
  openInteroOneWayTab,
  resolveFroyek3dBaseUrl,
  type Froyek3dHostSession,
  type FroyekSyncStatus,
} from '../../services/froyek3dBridge';

export interface Froyek3DStudioModalProps {
  open: boolean;
  onClose: () => void;
  project: Project;
  initialScene: HouseSceneV1;
  applyBack: (scene: HouseSceneV1) => void;
  onSyncActivity?: (info: {
    status: FroyekSyncStatus;
    projectName: string;
    revision: number;
    totalRp: number;
  }) => void;
}

function fmtRupiah(n: number): string {
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

const STATUS_META: Record<
  FroyekSyncStatus,
  { label: string; badgeClass: string; detail: string }
> = {
  idle: {
    label: 'Siap Diluncurkan',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    detail: 'Klik Buka Froyek 3D Studio untuk memulai sesi sinkronisasi dua arah.',
  },
  waiting_ready: {
    label: 'Menunggu Koneksi Tab 3D…',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    detail: 'Tab Studio 3D sedang memuat dan mengirim sinyal FROYEK_3D_READY.',
  },
  connected: {
    label: 'Terhubung Live (2 Arah)',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    detail: 'Perubahan yang disimpan di Froyek 3D Studio otomatis menghitung ulang RAB.',
  },
  saved: {
    label: 'Tersimpan & RAB Diperbarui',
    badgeClass: 'bg-emerald-600 text-white border-emerald-600',
    detail: 'Perubahan geometri 3D telah diterapkan dan RAB selesai dihitung ulang.',
  },
  error: {
    label: 'Gangguan Sinkronisasi',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    detail: 'Terjadi kendala komunikasi dari tab 3D. Anda tetap dapat mengunduh/mengimpor .froyek3d.json.',
  },
};

export default function Froyek3DStudioModal({
  open,
  onClose,
  project,
  initialScene,
  applyBack,
  onSyncActivity,
}: Froyek3DStudioModalProps) {
  const [syncStatus, setSyncStatus] = useState<FroyekSyncStatus>('idle');
  const [connectedOrigin, setConnectedOrigin] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [showInteroSecondary, setShowInteroSecondary] = useState(false);

  const studioWindowRef = useRef<Window | null>(null);
  const sessionRef = useRef<Froyek3dHostSession | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const applyBackRef = useRef(applyBack);
  applyBackRef.current = applyBack;
  const onSyncActivityRef = useRef(onSyncActivity);
  onSyncActivityRef.current = onSyncActivity;

  const sessionNonce = useMemo(
    () => generateBridgeNonce(),
    [project.id, initialScene.meta.geometryHash],
  );

  const [liveData, setLiveData] = useState<{
    scene: HouseSceneV1;
    rab: RabResult | null;
    snapshot: RabSnapshot | undefined;
  }>(() => {
    const calc = computeProjectAndRabFromScene(project, initialScene);
    return {
      scene: { ...initialScene, rabSnapshot: calc.snapshot },
      rab: calc.rab,
      snapshot: calc.snapshot,
    };
  });

  useEffect(() => {
    const calc = computeProjectAndRabFromScene(project, initialScene);
    setLiveData({
      scene: { ...initialScene, rabSnapshot: calc.snapshot },
      rab: calc.rab,
      snapshot: calc.snapshot,
    });
    setSyncStatus('idle');
    setErrorMessage(null);

    const session = createFroyek3dHostSession({
      nonce: sessionNonce,
      initialProject: project,
      initialScene,
      getTargetWindow: () => studioWindowRef.current,
      applyBack: (updatedScene) => {
        applyBackRef.current(updatedScene);
      },
      onStatusChange: (nextStatus) => {
        setSyncStatus(nextStatus);
      },
      onReady: ({ origin }) => {
        setConnectedOrigin(origin);
        setErrorMessage(null);
      },
      onScenePatch: (payload) => {
        setLiveData({
          scene: payload.scene,
          rab: payload.rab,
          snapshot: payload.snapshot,
        });
        onSyncActivityRef.current?.({
          status: 'connected',
          projectName: payload.scene.meta.projectName,
          revision: payload.scene.meta.revision,
          totalRp: payload.snapshot.totalRp,
        });
      },
      onSave: (payload) => {
        setLiveData({
          scene: payload.scene,
          rab: payload.rab,
          snapshot: payload.snapshot,
        });
        setStatusToast(`Rev #${payload.scene.meta.revision} diterapkan · RAB dihitung ulang`);
        setTimeout(() => setStatusToast(null), 3200);
        onSyncActivityRef.current?.({
          status: 'saved',
          projectName: payload.scene.meta.projectName,
          revision: payload.scene.meta.revision,
          totalRp: payload.snapshot.totalRp,
        });
      },
      onError: (err) => {
        setErrorMessage(err.message);
      },
    });

    sessionRef.current = session;
    return () => {
      session.dispose();
      sessionRef.current = null;
    };
  }, [project.id, sessionNonce]);

  const launchPlan = useMemo(
    () => buildFroyekStudioLaunchPlan(liveData.scene, { target: 'froyek', nonce: sessionNonce }),
    [liveData.scene, sessionNonce],
  );

  if (!open) return null;

  const froyekDomainLabel = resolveFroyek3dBaseUrl('froyek').replace(/^https?:\/\//, '');
  const interoDomainLabel = resolveFroyek3dBaseUrl('intero').replace(/^https?:\/\//, '');
  const filename = houseSceneFilename({ name: liveData.scene.meta.projectName });
  const statusInfo = STATUS_META[syncStatus];

  const handleOpenFroyekStudio = () => {
    setErrorMessage(null);
    setSyncStatus('waiting_ready');
    const opened = openFroyekStudioTab(launchPlan.url);
    studioWindowRef.current = opened;
    onSyncActivityRef.current?.({
      status: 'waiting_ready',
      projectName: liveData.scene.meta.projectName,
      revision: liveData.scene.meta.revision,
      totalRp: liveData.snapshot?.totalRp ?? 0,
    });
  };

  const handleDownloadJson = () => {
    const savedName = downloadHouseSceneFile(liveData.scene, liveData.scene.meta.projectName);
    setStatusToast(`Berkas ${savedName} berhasil diunduh`);
    setTimeout(() => setStatusToast(null), 2600);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = houseSceneV1Schema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        setErrorMessage('Berkas tidak sesuai skema HouseSceneV1.');
        return;
      }
      const calc = computeProjectAndRabFromScene(project, parsed.data);
      const nextScene = { ...parsed.data, rabSnapshot: calc.snapshot };
      sessionRef.current?.updateScene(nextScene);
      setLiveData({ scene: nextScene, rab: calc.rab, snapshot: calc.snapshot });
      applyBack(nextScene);
      setSyncStatus('saved');
      setErrorMessage(null);
      setStatusToast('Berkas .froyek3d.json diterapkan & RAB dihitung ulang');
      setTimeout(() => setStatusToast(null), 3000);
    } catch {
      setErrorMessage('Gagal membaca berkas JSON. Pastikan format .froyek3d.json valid.');
    }
  };

  const handleOpenInteroSecondary = () => {
    const res = openInteroOneWayTab(liveData.scene);
    if (res.hashTruncated) {
      setStatusToast('Proyek berukuran besar: unduh .froyek3d.json lalu buka lewat menu File → Buka di 3d.intero.id');
      setTimeout(() => setStatusToast(null), 4000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="froyek-3d-modal-title"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-[#064E3B] via-[#047857] to-[#059669] px-6 py-4 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
              <Box className="h-5 w-5 text-emerald-200" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="froyek-3d-modal-title" className="truncate text-base font-extrabold tracking-tight">
                  Froyek 3D Studio
                </h2>
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                  HouseSceneV1 · 2-Way Sync
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-emerald-100">
                {liveData.scene.meta.projectName} · {project.model.area} m² · {liveData.scene.levels.length} lantai
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog Froyek 3D Studio"
            className="rounded-xl p-1.5 text-emerald-100 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6 text-xs text-slate-700">
          {/* Status Sinkronisasi Live & Ringkasan RAB */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${statusInfo.badgeClass}`}
              >
                <Radio className="h-3 w-3" />
                {statusInfo.label}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                Rev #{liveData.scene.meta.revision} · hash {liveData.scene.meta.geometryHash.slice(0, 8)}
              </span>
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
              {statusInfo.detail}
              {connectedOrigin && (
                <span className="ml-1 font-semibold text-emerald-700">({connectedOrigin})</span>
              )}
            </p>

            {liveData.snapshot && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Total RAB Saat Ini
                  </span>
                  <strong className="mt-0.5 block text-sm font-extrabold text-emerald-800">
                    {fmtRupiah(liveData.snapshot.totalRp)}
                  </strong>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Harga / m²
                  </span>
                  <strong className="mt-0.5 block text-sm font-bold text-slate-800">
                    {fmtRupiah(liveData.snapshot.perM2Rp)}
                  </strong>
                </div>
                <div className="col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 sm:col-span-1">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Elemen Model
                  </span>
                  <strong className="mt-0.5 block text-xs font-bold text-slate-800">
                    {liveData.scene.rooms.length} ruang · {liveData.scene.openings.length} bukaan
                  </strong>
                </div>
              </div>
            )}

            {statusToast && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{statusToast}</span>
              </div>
            )}

            {errorMessage && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          {/* Pilihan Utama: Froyek 3D Studio (2 Arah) */}
          <div className="rounded-2xl border-2 border-emerald-600/30 bg-emerald-50/40 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-slate-900">
                    Buka Froyek 3D Studio ({froyekDomainLabel})
                  </span>
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    Utama · 2 Arah
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  Membuka tab penuh terhubung ke proyek ini. Saat Anda klik <strong>Simpan ke RAB</strong> di Studio 3D,
                  geometri diterapkan kembali dan RAB langsung dihitung ulang tanpa kehilangan override harga.
                </p>
                <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-emerald-800">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  {launchPlan.inlineHashIncluded
                    ? `Transport hibrid: #arch= ringkas (${launchPlan.archHashLength.toLocaleString('id-ID')}/${MAX_ARCH_HASH_CHARS.toLocaleString('id-ID')} kar) + postMessage terverifikasi nonce.`
                    : `Proyek besar (${launchPlan.archHashLength.toLocaleString('id-ID')} kar > ${MAX_ARCH_HASH_CHARS.toLocaleString('id-ID')}): otomatis dikirim utuh lewat FROYEK_3D_INIT tanpa membebani URL.`}
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-2">
                <button
                  type="button"
                  onClick={handleOpenFroyekStudio}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#047857] px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition hover:bg-[#065F46]"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Buka Froyek 3D Studio</span>
                </button>
                {connectedOrigin && (
                  <button
                    type="button"
                    onClick={() => sessionRef.current?.sendInit()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Kirim Ulang Scene</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Berkas Lokal .froyek3d.json */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900">Berkas Pertukaran {filename}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Cadangan offline JSON kanonik `HouseSceneV1` untuk disimpan lokal atau dibuka manual lewat menu File.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh .froyek3d.json</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Impor .froyek3d.json</span>
              </button>
            </div>
          </div>

          {/* Opsi Sekunder Eksplisit: 3d.intero.id (1 Arah) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60">
            <button
              type="button"
              onClick={() => setShowInteroSecondary((prev) => !prev)}
              aria-expanded={showInteroSecondary}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-[11px] font-bold text-slate-600 hover:text-slate-900"
            >
              <span>Opsi sekunder: Buka di {interoDomainLabel} (ekspor 1 arah, tanpa sinkronisasi otomatis)</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${showInteroSecondary ? 'rotate-180' : ''}`}
              />
            </button>
            {showInteroSecondary && (
              <div className="border-t border-slate-200 px-4 py-3 space-y-2.5">
                <p className="text-[11px] leading-relaxed text-slate-600">
                  Membuka model pada <strong>{interoDomainLabel}</strong> dengan atribut keamanan{' '}
                  <code>noopener,noreferrer</code> (satu arah). Perubahan di {interoDomainLabel} tidak dikirim otomatis
                  ke tab ini; gunakan ekspor/impor berkas <code>.froyek3d.json</code> bila perlu membawa perubahan balik.
                </p>
                <button
                  type="button"
                  onClick={handleOpenInteroSecondary}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Buka di {interoDomainLabel} (1 Arah)</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3 text-[11px] text-slate-500">
          <span>Zero token di URL · Validasi origin &amp; nonce aktif</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200/70"
          >
            Tutup
          </button>
        </div>

        <input
          ref={importInputRef}
          type="file"
          accept=".json,.froyek3d.json"
          className="hidden"
          onChange={handleImportJson}
        />
      </div>
    </div>
  );
}
