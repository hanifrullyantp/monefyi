import { Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { useAppStore } from '../../store/appStore';
import { isRabEnabled, isRabSuperAdmin } from '../../lib/rab';
import { EstimatorModule } from '@rab-module/EstimatorModule';
import '@rab-module/ui/workspace.css';
import AhspImport from './AhspImport';

function RabWorkspace() {
  const { user } = useAppStore();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#F4F7F5]">
      <div className="border-b border-[#E5EAE8] bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E3F7EC] px-2.5 py-0.5 font-semibold text-[#157F5F]">
            Estimator RAB Rumah
          </span>
          <span>Super Admin: {user?.email}</span>
        </div>
        <Link
          to="/app/rab/ahsp-import"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#157F5F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0E6B4E] transition"
        >
          Impor &amp; Verifikasi AHSP →
        </Link>
      </div>

      <EstimatorModule
        host={{
          currentUser: {
            name: user?.name || 'Super Admin',
            email: user?.email || '',
          },
          onNavigateBack: () => navigate('/app'),
          theme: {
            accent: '#157F5F',
            surface: '#F4F7F5',
          },
        }}
      />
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
