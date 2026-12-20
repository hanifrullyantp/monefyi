import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, SkipForward } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { completeOwnerOnboarding } from '../../services/onboardingService';
import { createProject } from '../../services/projectService';
import { createInvitation, sendInvitationEmails } from '../../services/invitationService';
import { runBootstrap } from '../../hooks/useBootstrap';
import { getSession } from '../../services/authService';
import { parseEmailList } from '../../lib/validators';
import { DEFAULT_PROJECT_TYPES } from '../../lib/projectTypes';
import type { MemberRole } from '../../types/onboarding';
import { showToast } from '../../store/uiStore';

type Step = 1 | 2 | 3 | 4;

const todayIso = () => new Date().toISOString().slice(0, 10);
const daysFromTodayIso = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

export function OwnerOnboardingWizard() {
  const { tenant, setOnboardingCompleted, setHasMembership } = useAppStore();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(1);
  const [brandColor, setBrandColor] = useState('#059669');
  const [timezone, setTimezone] = useState('Asia/Jakarta');
  const [startTarget, setStartTarget] = useState<'/app' | '/app?tab=projects' | '/app?tab=hr'>('/app');
  const [projectName, setProjectName] = useState('');
  const [projectLocation, setProjectLocation] = useState('');
  const [projectType, setProjectType] = useState('construction');
  const [projectStart, setProjectStart] = useState(todayIso);
  const [projectEnd, setProjectEnd] = useState(() => daysFromTodayIso(90));
  const [createdProjectName, setCreatedProjectName] = useState('');
  const [inviteEmails, setInviteEmails] = useState('');
  const [inviteRole, setInviteRole] = useState<MemberRole>('worker');
  const [sentInvites, setSentInvites] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const resolveOrgId = async (): Promise<{ session: NonNullable<Awaited<ReturnType<typeof getSession>>>; orgId: string }> => {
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
    return { session, orgId };
  };

  const finish = async (skipped = false, destination?: string) => {
    setLoading(true);
    setError('');
    try {
      const { session, orgId } = await resolveOrgId();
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

  const saveProjectAndNext = async () => {
    const name = projectName.trim();
    if (!name) {
      setError('');
      setStep(3);
      return;
    }
    if (!projectStart || !projectEnd || projectEnd < projectStart) {
      setError('Tanggal selesai harus sama atau setelah tanggal mulai.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { session, orgId } = await resolveOrgId();
      const currentTenant = useAppStore.getState().tenant;
      const project = await createProject(
        {
          name,
          location: projectLocation.trim(),
          start_date: projectStart,
          end_date: projectEnd,
          status: 'planning',
          type: projectType,
          org_id: orgId,
          created_by: session.user.id,
          total_budget: 0,
        },
        currentTenant?.currency || 'IDR',
        currentTenant?.plan,
      );
      useAppStore.getState().addProject(project);
      setCreatedProjectName(project.name);
      setStartTarget('/app?tab=projects');
      setStep(3);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Gagal membuat proyek';
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const inviteAndNext = async () => {
    if (!inviteEmails.trim()) {
      setError('');
      setStep(4);
      return;
    }
    const emails = parseEmailList(inviteEmails);
    if (!emails.length) {
      setError('Masukkan alamat email yang valid.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { orgId } = await resolveOrgId();
      const created = await createInvitation({
        org_id: orgId,
        type: 'email',
        role: inviteRole,
        expiry: '7d',
        max_uses: '1',
      });
      const res = await sendInvitationEmails(created.invitation.id, emails);
      const ok = res.results.filter(r => r.ok).length;
      if (!ok) {
        throw new Error(res.results.find(r => r.error)?.error || 'Gagal mengirim email undangan.');
      }
      setSentInvites(emails);
      showToast(`${ok}/${emails.length} undangan terkirim`, 'success');
      setStep(4);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Gagal mengirim undangan';
      setError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleNext = () => {
    if (step === 1) {
      setError('');
      setStep(2);
    } else if (step === 2) {
      void saveProjectAndNext();
    } else if (step === 3) {
      void inviteAndNext();
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white rounded-2xl p-8 shadow-sm border border-slate-100">
        <div className="flex gap-1 mb-6">
          {[1, 2, 3, 4].map(s => (
            <div key={s} className={`h-1 flex-1 rounded-full ${s <= step ? 'bg-emerald-600' : 'bg-slate-200'}`} />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <h1 className="text-xl font-black text-slate-900">Setup workspace</h1>
            <p className="text-sm text-slate-600">Atur tampilan dasar {tenant?.name || 'perusahaan Anda'}</p>
            <div>
              <label htmlFor="wizard-brand-color" className="block text-sm font-medium text-slate-700 mb-1.5">Warna brand</label>
              <input
                id="wizard-brand-color"
                name="brandColor"
                type="color"
                value={brandColor}
                onChange={e => setBrandColor(e.target.value)}
                className="w-full h-10 rounded-lg cursor-pointer"
              />
            </div>
            <div>
              <label htmlFor="wizard-timezone" className="block text-sm font-medium text-slate-700 mb-1.5">Timezone</label>
              <select
                id="wizard-timezone"
                name="timezone"
                value={timezone}
                onChange={e => setTimezone(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm"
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
            <div>
              <h1 className="text-xl font-black text-slate-900">Buat proyek pertama</h1>
              <p className="text-sm text-slate-600">Isi data dasar proyek — bisa diubah kapan saja setelah setup.</p>
            </div>
            <div>
              <label htmlFor="wizard-project-name" className="block text-sm font-medium text-slate-700 mb-1.5">Nama proyek</label>
              <input
                id="wizard-project-name"
                name="projectName"
                type="text"
                value={projectName}
                onChange={e => setProjectName(e.target.value)}
                placeholder="Contoh: Rumah Tinggal Bapak Andi"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="wizard-project-type" className="block text-sm font-medium text-slate-700 mb-1.5">Jenis proyek</label>
                <select
                  id="wizard-project-type"
                  name="projectType"
                  value={projectType}
                  onChange={e => setProjectType(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm"
                >
                  {DEFAULT_PROJECT_TYPES.map(t => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="wizard-project-location" className="block text-sm font-medium text-slate-700 mb-1.5">Lokasi</label>
                <input
                  id="wizard-project-location"
                  name="projectLocation"
                  type="text"
                  value={projectLocation}
                  onChange={e => setProjectLocation(e.target.value)}
                  placeholder="Kota / alamat"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="wizard-project-start" className="block text-sm font-medium text-slate-700 mb-1.5">Tanggal mulai</label>
                <input
                  id="wizard-project-start"
                  name="projectStart"
                  type="date"
                  value={projectStart}
                  onChange={e => setProjectStart(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label htmlFor="wizard-project-end" className="block text-sm font-medium text-slate-700 mb-1.5">Tanggal selesai</label>
                <input
                  id="wizard-project-end"
                  name="projectEnd"
                  type="date"
                  value={projectEnd}
                  onChange={e => setProjectEnd(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => { setProjectName(''); setError(''); setStep(3); }}
              className="w-full p-4 rounded-xl border border-slate-200 hover:border-emerald-300 text-left transition-colors"
            >
              <div className="font-bold text-sm text-slate-900">Nanti dulu — mulai dari Dashboard</div>
              <div className="text-xs text-slate-600 mt-0.5">Proyek bisa dibuat kapan saja lewat tombol Buat Proyek di Dashboard.</div>
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-black text-slate-900">Undang anggota tim?</h1>
              <p className="text-sm text-slate-600">
                Kirim undangan lewat email sekarang, atau lakukan nanti dari menu HR & Karyawan.
              </p>
            </div>
            <div>
              <label htmlFor="wizard-invite-emails" className="block text-sm font-medium text-slate-700 mb-1.5">Email anggota (pisahkan dengan koma)</label>
              <input
                id="wizard-invite-emails"
                name="inviteEmails"
                type="text"
                inputMode="email"
                value={inviteEmails}
                onChange={e => setInviteEmails(e.target.value)}
                placeholder="nama@email.com"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="wizard-invite-role" className="block text-sm font-medium text-slate-700 mb-1.5">Peran</label>
              <select
                id="wizard-invite-role"
                name="inviteRole"
                value={inviteRole}
                onChange={e => setInviteRole(e.target.value as MemberRole)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm"
              >
                <option value="worker">Pekerja / Staf</option>
                <option value="manager">Manajer</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => { setInviteEmails(''); setError(''); setStep(4); }}
              className="w-full p-4 rounded-xl border border-slate-200 hover:border-emerald-300 text-left transition-colors"
            >
              <div className="font-bold text-sm text-slate-900">Lewati undangan tim untuk sekarang</div>
              <div className="text-xs text-slate-600 mt-0.5">Lanjutkan ke ringkasan akhir dan mulai pakai Froyek sendiri dulu.</div>
            </button>
          </div>
        )}

        {step === 4 && (
          <div className="text-center space-y-4">
            <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto" />
            <h1 className="text-xl font-black text-slate-900">Tour singkat</h1>
            <ul className="text-sm text-slate-700 text-left space-y-2">
              <li>• Dashboard — ringkasan proyek & AI insights</li>
              <li>• Projects — RAP, timeline, biaya</li>
              <li>• Froyek AI Button — perintah suara/teks</li>
            </ul>
            {(createdProjectName || sentInvites.length > 0) && (
              <ul className="text-sm text-left text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2 space-y-1">
                {createdProjectName && <li>• Proyek pertama dibuat: {createdProjectName}</li>}
                {sentInvites.length > 0 && <li>• Undangan terkirim ke {sentInvites.join(', ')}</li>}
              </ul>
            )}
          </div>
        )}

        {error && (
          <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2 mt-4">{error}</p>
        )}

        <div className="flex gap-3 mt-8">
          <button type="button" onClick={() => finish(true)} disabled={loading} className="flex items-center gap-1 px-4 py-2 text-sm text-slate-600 hover:text-slate-900 disabled:opacity-50">
            <SkipForward className="w-4 h-4" /> Lewati
          </button>
          {step < 4 ? (
            <button type="button" onClick={handleNext} disabled={loading} className="flex-1 py-3 bg-emerald-600 text-white font-bold rounded-xl disabled:opacity-60">
              {loading ? 'Menyimpan...' : 'Lanjut'}
            </button>
          ) : (
            <button type="button" onClick={() => finish(false)} disabled={loading} className="flex-1 py-3 bg-emerald-600 text-white font-bold rounded-xl disabled:opacity-60">
              {loading ? 'Menyimpan...' : 'Mulai menggunakan'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
