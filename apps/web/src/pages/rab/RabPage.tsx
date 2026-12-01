import { useState } from 'react';
import { Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import type { Project } from '@rab-module/data/types';
import { useAppStore } from '../../store/appStore';
import { isRabEnabled, isRabSuperAdmin } from '../../lib/rab';
import { EstimatorModule } from '@rab-module/EstimatorModule';
import type { PriceReference } from '@rab-module/data/types';
import '@rab-module/ui/workspace.css';
import AhspImport from './AhspImport';
import Froyek3DStudioModal from '../../components/studio3d/Froyek3DStudioModal';
import { rabAppState, rabProjectToEstimationDraft, type RabAppState, type RabCatalogItem } from '../../services/rabService';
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
  const { user } = useAppStore();
  const navigate = useNavigate();
  const [lastQuotationCreated, setLastQuotationCreated] = useState<string | null>(null);
  const [studioSession, setStudioSession] = useState<{
    project: Project;
    applyBack: (scene: unknown) => void;
  } | null>(null);
  const ahspSummary = readAhspBadgeSummary();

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
          onNavigateBack: () => navigate('/app'),
          onOpenAhspCatalog: () => navigate('/app/rab/ahsp-import'),
          onOpen3DStudio: (project, applyBack) => setStudioSession({ project, applyBack }),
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

      {studioSession && (
        <Froyek3DStudioModal
          open={Boolean(studioSession)}
          onClose={() => setStudioSession(null)}
          project={studioSession.project}
          onApplyProject={(_updatedProject, scene) => {
            studioSession.applyBack(scene);
          }}
          onCreateQuotation={async (updatedProject, rab) => {
            studioSession.applyBack(updatedProject.houseScene);
            if (!user) throw new Error('Pengguna belum masuk.');
            const items = rab.items.map((it) => ({
              kode: it.workItemId || it.analisisId || 'AHSP',
              uraian: it.uraian,
              jenis: 'bahan' as const,
              satuan: it.satuan,
              harga: it.unitPrice,
              wilayah: updatedProject.location,
              volume: it.volume,
              paket: it.packageKey,
            }));
            const draft = rabProjectToEstimationDraft(
              {
                id: updatedProject.id,
                name: updatedProject.name,
                customerName: null,
                location: updatedProject.location,
              },
              items as unknown as RabCatalogItem[],
            );
            await createEstimation(user.tenant_id, user.id, draft);
            setLastQuotationCreated(updatedProject.name);
            setStudioSession(null);
          }}
        />
      )}
    </div>
  );
}

export default function RabPage() {
  const { user, emailVerified } = useAppStore();

  if (!isRabEnabled()) {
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
