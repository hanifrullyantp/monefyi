import { Lock } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { FroyekChatWorkspace } from '../components/chat/FroyekChatWorkspace';
import { useEntitlement } from '../hooks/useEntitlement';
import { isAdminFullAccess, isEstimatorOnlyPlan } from '../lib/entitlement';
import { useAppStore } from '../store/appStore';

export default function ChatPage() {
  const { sessionId } = useParams<{ sessionId?: string }>();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const platformRole = useAppStore((s) => s.platformRole);
  const entitlement = useEntitlement();
  const adminFullAccess = isAdminFullAccess(platformRole, user?.email);
  const estimatorOnly = !adminFullAccess && !entitlement.isLoading && isEstimatorOnlyPlan(entitlement);

  if (estimatorOnly) {
    return (
      <div
        data-testid="chat-estimator-standard-gate"
        style={{ colorScheme: 'light' }}
        className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-900 shadow-sm my-8"
      >
        <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-700 border border-amber-200">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Chat AI Froyek Khusus Paket Pro</h2>
        <p className="mt-2 text-sm text-slate-600">
          Paket <strong>Estimator Standard</strong> mencakup modul Proyek dan Estimator tanpa akses Chat AI. Upgrade ke <strong>Froyek Pro</strong> untuk memakai Asisten AI manajemen proyek &amp; keuangan.
        </p>
        <button
          type="button"
          onClick={() => navigate('/app/estimator', { replace: true })}
          className="mt-5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Kembali ke Estimator
        </button>
      </div>
    );
  }

  return (
    <div
      style={{ colorScheme: 'light' }}
      className="mx-auto flex h-[calc(100dvh-11rem)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm sm:h-[calc(100dvh-9.75rem)] lg:h-[calc(100dvh-5.25rem)]"
    >
      <FroyekChatWorkspace
        mode="page"
        routeSessionId={sessionId ?? null}
      />
    </div>
  );
}
