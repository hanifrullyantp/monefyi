import { useState } from 'react';
import { Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import type { Project } from '@rab-module/data/types';
import { useAppStore } from '../../store/appStore';
import { isRabEnabled, isRabSuperAdmin } from '../../lib/rab';
import { EstimatorModule } from '@rab-module/EstimatorModule';
import type { HouseSceneV1 } from '@rab-module/integration/houseSceneContract';
import type { PriceReference } from '@rab-module/data/types';
import '@rab-module/ui/workspace.css';
import AhspImport from './AhspImport';
import Froyek3DStudioModal from '../../components/studio3d/Froyek3DStudioModal';
import type { FroyekSyncStatus } from '../../services/froyek3dBridge';
import { runEstimatorEngines } from '../../services/estimatorEngineAdapter';
import { rabAppState, rabProjectToEstimationDraft, type RabAppState, type RabCatalogItem } from '../../services/rabService';
import { fetchLiveRabPriceData, publishReferencesStatusSupabase } from '../../services/rabPriceService';
import { deleteRawRabFileFromPrivateBucket, parseRabUploadFile, saveRabUploadSessionRemote } from '../../services/rabUploadService';
import { createEstimation } from '../../services/estimatorService';
import { readVerifiedMap } from '../../lib/ahspVerify';

function readAhspBadgeSummary(): { total: number; perAnalisis: number; massal: number } | null {
  try {
    const rawCatalog = localStorage.getItem('rab_ahsp_catalog_v1');
    const rawVerified = localStorage.getItem('rab_ahsp_verified_v1');
    if (!rawCatalog) return null;
    const parsed = JSON.parse(rawCatalog) as { payload?: { analisis?: Array<{ id?: string }> } };
    const list = parsed?.payload?.analisis ?? [];
    if (list.length === 0) return null;
    const vMap = readVerifiedMap(rawVerified);
    let perAnalisis = 0;
    let massal = 0;
    for (const a of list) {
      if (!a?.id) continue;
      if (vMap[a.id] === 'terverifikasi') perAnalisis++;
      else if (vMap[a.id] === 'terverifikasi_massal') massal++;
    }
    return { total: list.length, perAnalisis, massal };
  } catch {
    return null;
  }
}

function RabWorkspace() {
  const { user, emailVerified } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [lastQuotationCreated, setLastQuotationCreated] = useState<string | null>(null);
  const [studioRequest, setStudioRequest] = useState<{
    project: Project;
    scene: HouseSceneV1;
    applyBack: (scene: HouseSceneV1) => void;
  } | null>(null);
  const [studioModalOpen, setStudioModalOpen] = useState(false);
  const [engineSummary, setEngineSummary] = useState<{
    columns: number;
    rebarKg: number;
    mepPoints: number;
    dxfSheets: number;
  } | null>(null);
  const [studioSyncSummary, setStudioSyncSummary] = useState<{
    status: FroyekSyncStatus;
    projectName: string;
    revision: number;
  } | null>(null);
  const ahspSummary = readAhspBadgeSummary();
  const managerBrief = new URLSearchParams(location.search).get('brief')?.trim() || '';

  return (
    <div className="min-h-full bg-[#F4F7F5]">
      <div className="border-b border-[#E5EAE8] bg-white px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E3F7EC] px-2.5 py-0.5 font-semibold text-[#157F5F]">
            Mode Super Admin
          </span>
          <span className="hidden sm:inline text-slate-500">{user?.email}</span>
          {ahspSummary && (
            <span className="inline-flex items-center rounded-full border border-[#E5EAE8] bg-[#F8FAF9] px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
              AHSP: {ahspSummary.perAnalisis} per-analisis · {ahspSummary.massal} massal / {ahspSummary.total}
            </span>
          )}
          {studioSyncSummary && studioRequest && (
            <button
              type="button"
              onClick={() => setStudioModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#A7D7C6] bg-[#E9F6F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#064E3B] hover:bg-[#D7EFE4] transition"
            >
              3D Studio · {studioSyncSummary.projectName} (Rev #{studioSyncSummary.revision})
            </button>
          )}
          {engineSummary && (
            <span
              data-testid="rab-engine-summary"
              className="inline-flex items-center rounded-full border border-[#E5EAE8] bg-[#F8FAF9] px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
            >
              Engine: {engineSummary.columns} kolom · {engineSummary.rebarKg} kg tulangan · {engineSummary.mepPoints} titik MEP · {engineSummary.dxfSheets} lembar DXF
            </span>
          )}
          {managerBrief && (
            <span className="inline-flex max-w-[min(100%,36rem)] items-center truncate rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900" title={managerBrief}>
              Brief Manager: {managerBrief}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastQuotationCreated && (
            <Link
              to="/app/estimator"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#A7D7C6] bg-[#E9F6F0] px-3 py-1.5 text-xs font-semibold text-[#064E3B] hover:bg-[#D7EFE4] transition"
            >
              Penawaran &ldquo;{lastQuotationCreated}&rdquo; siap · Buka Estimator →
            </Link>
          )}
          <Link
            to="/app/rab/ahsp-import"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#157F5F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0E6B4E] transition"
          >
            Impor &amp; Verifikasi AHSP →
          </Link>
        </div>
      </div>

      <EstimatorModule
        host={{
          currentUser: {
            name: user?.name || 'Super Admin',
            email: user?.email || '',
          },
          isSuperAdmin: isRabSuperAdmin(user?.email, emailVerified),
          onNavigateBack: () => navigate('/app'),
          onOpenAhspCatalog: () => navigate('/app/rab/ahsp-import'),
          onOpen3dStudio: (payload) => {
            setStudioRequest(payload);
            setStudioModalOpen(true);
          },
          theme: {
            accent: '#157F5F',
            surface: '#F4F7F5',
          },
          /** GAP-01: penyimpanan proyek RAB ke host (Supabase rab_app_state). */
          loadPersistedState: () => rabAppState.load(),
          persistState: (state) => rabAppState.save(state as RabAppState),
          loadPriceReferenceDraft: async () => {
            const mod = await import('@rab-repo-harga');
            return (mod.default ?? []) as PriceReference[];
          },
          loadPublishedPrices: () => fetchLiveRabPriceData(),
          publishReferencesToRemote: (refs) => publishReferencesStatusSupabase(refs),
          parseUploadedFile: (file) => parseRabUploadFile(file),
          saveUploadedSession: async (session) => {
            await saveRabUploadSessionRemote(session);
          },
          deleteUploadedRawFile: async (uploadId, fileName) => {
            if (!user?.id) return;
            await deleteRawRabFileFromPrivateBucket({
              userId: user.id,
              uploadId,
              fileName,
            });
          },
          /** GAP-01: jembatan "Buat Penawaran" — proyek RAB -> draft estimasi host. */
          onCreateQuotation: async (payload) => {
            if (!user) throw new Error('Pengguna belum masuk.');
            const draft = rabProjectToEstimationDraft(
              {
                id: payload.project.id,
                name: payload.project.name,
                customerName: payload.project.customerName ?? null,
                location: payload.project.location ?? null,
              },
              payload.items as unknown as RabCatalogItem[],
              payload.meta,
            );
            try {
              await createEstimation(user.tenant_id, user.id, draft);
              setLastQuotationCreated(payload.project.name);
            } catch (err) {
              console.error('[RAB] gagal membuat penawaran', err);
              throw err instanceof Error ? err : new Error('Gagal menyimpan penawaran ke Estimator.');
            }
          },
        }}
      />

      {studioRequest && (
        <Froyek3DStudioModal
          open={studioModalOpen}
          onClose={() => setStudioModalOpen(false)}
          project={studioRequest.project}
          initialScene={studioRequest.scene}
          applyBack={studioRequest.applyBack}
          onSyncActivity={(info) => {
            setStudioSyncSummary({
              status: info.status,
              projectName: info.projectName,
              revision: info.revision,
            });
          }}
          onCreateQuotation={async (updatedProject, rab) => {
            if (updatedProject.houseScene) {
              studioRequest.applyBack(updatedProject.houseScene as HouseSceneV1);
              try {
                const engines = runEstimatorEngines(updatedProject, updatedProject.houseScene as HouseSceneV1);
                setEngineSummary({
                  columns: engines.structural.columns.length,
                  rebarKg: Math.round(engines.rebarTotalKg),
                  mepPoints: engines.mep.electrical.pointCount,
                  dxfSheets: engines.dedSheets.length,
                });
              } catch {
                setEngineSummary(null);
              }
            }
            if (!user) throw new Error('Pengguna belum masuk.');
            const items = rab.items.map((it) => ({
              kode: it.workItemId || it.analisisId || 'AHSP',
              uraian: it.uraian,
              jenis: 'bahan' as const,
              satuan: it.satuan,
              harga: Math.round(it.directUnitPrice ?? it.unitPrice),
              wilayah: updatedProject.location,
              volume: it.volume,
              paket: it.packageLabel,
            }));
            const structureConfirmed = Boolean(updatedProject.model.structureConfirmed);
            const isUncalibrated =
              rab.label !== 'RAB DETAIL' || rab.indikator.hargaDasar < 100 || !structureConfirmed;
            const overheadPercent =
              rab.rap.direct > 0 ? Math.round((rab.rap.overhead / rab.rap.direct) * 1000) / 10 : 0;
            const ppnPercent =
              rab.rap.ppnEnabled && rab.rap.sellingPrice > 0
                ? Math.round((rab.rap.ppn / rab.rap.sellingPrice) * 1000) / 10
                : 11;
            const draft = rabProjectToEstimationDraft(
              {
                id: updatedProject.id,
                name: updatedProject.name,
                customerName: null,
                location: updatedProject.location,
              },
              items as unknown as RabCatalogItem[],
              {
                label: rab.label,
                confidence: rab.confidence,
                indikator: rab.indikator,
                overheadPercent,
                profitPercent: rab.rap.marginPercent,
                ppnPercent,
                ppnEnabled: rab.rap.ppnEnabled,
                commercialProfile: rab.rap.commercialProfile,
                markupBasis: rab.rap.markupBasis,
                structureConfirmed,
                isUncalibrated,
                p10: rab.p10,
                p90: rab.p90,
              },
            );
            await createEstimation(user.tenant_id, user.id, draft);
            setLastQuotationCreated(updatedProject.name);
            setStudioModalOpen(false);
          }}
        />
      )}
    </div>
  );
}

export default function RabPage() {
  const { user, emailVerified } = useAppStore();
  const isSuper = isRabSuperAdmin(user?.email, emailVerified);

  if (!isRabEnabled() && !isSuper) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md text-center">
          <h2 className="text-lg font-semibold text-slate-900">Fitur RAB belum diaktifkan</h2>
          <p className="text-sm text-slate-500 mt-2">
            Fitur Estimator RAB Rumah belum dinyalakan di produksi.
          </p>
        </div>
      </div>
    );
  }

  if (!isRabSuperAdmin(user?.email, emailVerified)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md text-center">
          <h2 className="text-lg font-semibold text-slate-900">Akses ditolak</h2>
          <p className="text-sm text-slate-500 mt-2">
            Halaman RAB hanya tersedia untuk super admin terverifikasi.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<RabWorkspace />} />
      <Route path="ahsp-import" element={<AhspImport />} />
      <Route path="*" element={<Navigate to="/app/rab" replace />} />
    </Routes>
  );
}
