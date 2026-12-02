import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, SkipForward } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { completeMemberOnboarding } from '../../services/onboardingService';
import { runBootstrap } from '../../hooks/useBootstrap';
import { getSession } from '../../services/authService';
import { showToast } from '../../store/uiStore';

type Step = 1 | 2 | 3;

export function MemberOnboardingWizard() {
  const { user, tenant, setOnboardingCompleted } = useAppStore();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState({
    position: '',
    department: '',
    phone: '',
    bio: '',
  });

  const finish = async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      await completeMemberOnboarding(user.id, profile);
      setOnboardingCompleted(true);
      const session = await getSession();
      if (session) await runBootstrap(session);
      showToast('Selamat datang!', 'success');
      navigate('/app');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7F5] blueprint-grid flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white rounded-[20px] p-7 sm:p-8 soft-shadow border border-[#E5EAE8]">
        <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#71847A] mb-1">FROYEK · ONBOARDING</div>
        <h1 className="text-xl font-extrabold tracking-[-0.025em] text-[#162B23] mb-1">Selamat datang di {tenant?.name}</h1>
        <p className="text-sm text-[#5B6B7A] mb-6">Lengkapi profil Anda (opsional)</p>

        {step === 1 && (
          <div className="space-y-3">
            <input value={profile.position} onChange={e => setProfile({ ...profile, position: e.target.value })} placeholder="Posisi / jabatan" className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E5EAE8] text-sm focus:border-[#A7D7C6] focus:outline-none focus:ring-3 focus:ring-[#DCF3E9]" />
            <input value={profile.department} onChange={e => setProfile({ ...profile, department: e.target.value })} placeholder="Departemen" className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E5EAE8] text-sm focus:border-[#A7D7C6] focus:outline-none focus:ring-3 focus:ring-[#DCF3E9]" />
            <input value={profile.phone} onChange={e => setProfile({ ...profile, phone: e.target.value })} placeholder="No. HP" className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E5EAE8] text-sm focus:border-[#A7D7C6] focus:outline-none focus:ring-3 focus:ring-[#DCF3E9]" />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-sm text-[#5B6B7A]">
            <p><strong className="text-[#162B23]">Dashboard</strong> — lihat proyek yang ditugaskan</p>
            <p><strong className="text-[#162B23]">Projects</strong> — update progress & task</p>
            <p><strong className="text-[#162B23]">Worker view</strong> — absensi & work items</p>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2">
            <CheckCircle className="w-10 h-10 text-[#157F5F]" />
            <p className="text-sm font-bold text-[#162B23]">Checklist memulai:</p>
            <ul className="text-sm text-[#5B6B7A] space-y-1">
              <li>☐ Lengkapi profil</li>
              <li>☐ Buka project pertama</li>
              <li>☐ Selesaikan task pertama</li>
              <li>☐ Atur preferensi notifikasi</li>
            </ul>
          </div>
        )}

        <div className="flex gap-3 mt-8">
          <button type="button" onClick={finish} disabled={loading} className="flex items-center gap-1 px-4 py-2 text-sm font-medium text-[#5B6B7A] hover:text-[#162B23]">
            <SkipForward className="w-4 h-4" /> Lewati
          </button>
          {step < 3 ? (
            <button type="button" onClick={() => setStep((step + 1) as Step)} className="flex-1 min-h-[44px] py-3 bg-[#157F5F] hover:bg-[#11694F] text-white font-bold rounded-xl transition-colors">Lanjut</button>
          ) : (
            <button type="button" onClick={finish} disabled={loading} className="flex-1 min-h-[44px] py-3 bg-[#157F5F] hover:bg-[#11694F] text-white font-bold rounded-xl transition-colors">Mulai</button>
          )}
        </div>
      </div>
    </div>
  );
}
