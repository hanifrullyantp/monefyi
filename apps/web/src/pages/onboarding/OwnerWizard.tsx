import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, SkipForward } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { completeOwnerOnboarding } from '../../services/onboardingService';
import { runBootstrap } from '../../hooks/useBootstrap';
import { getSession } from '../../services/authService';
import { showToast } from '../../store/uiStore';

type Step = 1 | 2 | 3 | 4;

export function OwnerOnboardingWizard() {
  const { tenant, setOnboardingCompleted, setHasMembership } = useAppStore();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(1);
  const [brandColor, setBrandColor] = useState('#059669');
  const [timezone, setTimezone] = useState('Asia/Jakarta');
  const [startTarget, setStartTarget] = useState<'/app' | '/app?tab=projects' | '/app?tab=hr'>('/app');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const finish = async (skipped = false, destination?: string) => {
    setLoading(true);
    setError('');
    try {
      const session = await getSession();
      if (!session) throw new Error('Sesi tidak ditemukan. Silakan masuk lagi.');

      let orgId = tenant?.id || useAppStore.getState().tenant?.id;
      if (!orgId) {
        await runBootstrap(session);
        orgId = useAppStore.getState().tenant?.id;
      }
      if (!orgId) {
        throw new Error('Organisasi belum ditemukan. Muat ulang halaman atau selesaikan pendaftaran owner.');
      }

      await completeOwnerOnboarding(orgId, {
        brand_color: brandColor,
        timezone,
      });

      setOnboardingCompleted(true);
      setHasMembership(true);

      try {
        await runBootstrap(session);
      } catch {
        /* keep local onboarding flag if refresh fails */
      }

      if (!useAppStore.getState().onboardingCompleted) {
        setOnboardingCompleted(true);
      }

      showToast(skipped ? 'Onboarding dilewati' : 'Workspace siap!', 'success');
      navigate(skipped ? '/app' : (destination || startTarget), { replace: true });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Gagal menyimpan';
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7F5] blueprint-grid flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white rounded-[20px] p-7 sm:p-8 soft-shadow border border-[#E5EAE8]">
        <div className="flex gap-1 mb-6">
          {[1, 2, 3, 4].map(s => (
            <div key={s} className={`h-1.5 flex-1 rounded-full ${s <= step ? 'bg-[#157F5F]' : 'bg-[#E5EAE8]'}`} />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold tracking-[-0.025em] text-[#162B23]">Setup workspace</h1>
            <p className="text-sm text-[#5B6B7A]">Atur tampilan dasar {tenant?.name || 'perusahaan Anda'}</p>
            <div>
              <label htmlFor="wizard-brand-color" className="block text-xs font-bold text-[#405160] mb-1.5">Warna brand</label>
              <input
                id="wizard-brand-color"
                name="brandColor"
                type="color"
                value={brandColor}
                onChange={e => setBrandColor(e.target.value)}
                className="w-full h-10 rounded-xl cursor-pointer border border-[#E5EAE8]"
              />
            </div>
            <div>
              <label htmlFor="wizard-timezone" className="block text-xs font-bold text-[#405160] mb-1.5">Timezone</label>
              <select
                id="wizard-timezone"
                name="timezone"
                value={timezone}
                onChange={e => setTimezone(e.target.value)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E5EAE8] text-sm focus:border-[#A7D7C6] focus:outline-none"
              >
                <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
              </select>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="text-center space-y-1.5">
              <h1 className="text-xl font-extrabold tracking-[-0.025em] text-[#162B23]">Siap buat proyek pertama?</h1>
              <p className="text-sm text-[#5B6B7A]">
                Pilih apakah Anda ingin langsung membuka halaman Proyek setelah setup selesai atau mulai dari Dashboard dulu.
              </p>
            </div>
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => { setStartTarget('/app?tab=projects'); setStep(3); }}
                className={`w-full p-4 rounded-[14px] border text-left transition-colors ${
                  startTarget === '/app?tab=projects'
                    ? 'border-[#A7D7C6] bg-[#EAF7F1]'
                    : 'border-[#E5EAE8] hover:border-[#A7D7C6]'
                }`}
              >
                <div className="font-bold text-sm text-[#162B23]">Langsung buka menu Proyek setelah setup</div>
                <div className="text-xs text-[#5B6B7A] mt-0.5">Buat proyek pertama dengan template RAP & jadwal kerja.</div>
              </button>
              <button
                type="button"
                onClick={() => { setStartTarget('/app'); setStep(3); }}
                className={`w-full p-4 rounded-[14px] border text-left transition-colors ${
                  startTarget === '/app'
                    ? 'border-[#A7D7C6] bg-[#EAF7F1]'
                    : 'border-[#E5EAE8] hover:border-[#A7D7C6]'
                }`}
              >
                <div className="font-bold text-sm text-[#162B23]">Nanti dulu — mulai dari Dashboard</div>
                <div className="text-xs text-[#5B6B7A] mt-0.5">Proyek bisa dibuat kapan saja lewat tombol Buat Proyek di Dashboard.</div>
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="text-center space-y-1.5">
              <h1 className="text-xl font-extrabold tracking-[-0.025em] text-[#162B23]">Undang anggota tim?</h1>
              <p className="text-sm text-[#5B6B7A]">
                Anda bisa membagikan link atau kode undangan 6-digit untuk manajer, staf, dan pekerja lapangan dari menu HR & Karyawan.
              </p>
            </div>
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => { setStartTarget('/app?tab=hr'); setStep(4); }}
                className={`w-full p-4 rounded-[14px] border text-left transition-colors ${
                  startTarget === '/app?tab=hr'
                    ? 'border-[#A7D7C6] bg-[#EAF7F1]'
                    : 'border-[#E5EAE8] hover:border-[#A7D7C6]'
                }`}
              >
                <div className="font-bold text-sm text-[#162B23]">Buka menu HR & Karyawan untuk undang tim</div>
                <div className="text-xs text-[#5B6B7A] mt-0.5">Kirim undangan link/kode langsung setelah setup selesai.</div>
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="w-full p-4 rounded-[14px] border border-[#E5EAE8] hover:border-[#A7D7C6] text-left transition-colors"
              >
                <div className="font-bold text-sm text-[#162B23]">Lewati undangan tim untuk sekarang</div>
                <div className="text-xs text-[#5B6B7A] mt-0.5">Lanjutkan ke ringkasan akhir dan mulai pakai Froyek sendiri dulu.</div>
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="text-center space-y-4">
            <CheckCircle className="w-12 h-12 text-[#157F5F] mx-auto" />
            <h1 className="text-xl font-extrabold tracking-[-0.025em] text-[#162B23]">Tour singkat</h1>
            <ul className="text-sm text-[#5B6B7A] text-left space-y-2">
              <li>• <strong className="text-[#162B23]">Dashboard</strong> — ringkasan proyek & AI insights</li>
              <li>• <strong className="text-[#162B23]">Projects</strong> — RAP, timeline, biaya</li>
              <li>• <strong className="text-[#162B23]">Froyek AI Button</strong> — perintah suara/teks</li>
            </ul>
          </div>
        )}

        {error && (
          <p className="text-sm text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2 mt-4">{error}</p>
        )}

        <div className="flex gap-3 mt-8">
          <button type="button" onClick={() => finish(true)} disabled={loading} className="flex items-center gap-1 px-4 py-2 text-sm font-medium text-[#5B6B7A] hover:text-[#162B23] disabled:opacity-50">
            <SkipForward className="w-4 h-4" /> Lewati
          </button>
          {step < 4 ? (
            <button type="button" onClick={() => setStep((step + 1) as Step)} className="flex-1 min-h-[44px] py-3 bg-[#157F5F] hover:bg-[#11694F] text-white font-bold rounded-xl transition-colors">Lanjut</button>
          ) : (
            <button type="button" onClick={() => finish(false)} disabled={loading} className="flex-1 min-h-[44px] py-3 bg-[#157F5F] hover:bg-[#11694F] text-white font-bold rounded-xl disabled:opacity-60 transition-colors">
              {loading ? 'Menyimpan...' : 'Mulai menggunakan'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
