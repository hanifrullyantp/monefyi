import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Hash, Search, ArrowRight, Link2 } from 'lucide-react';

export function SignupHubPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'owner' | 'join'>('owner');

  return (
    <div className="min-h-screen bg-[#F4F7F5] blueprint-grid flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <Link to="/" className="text-[#5B6B7A] hover:text-[#162B23] font-semibold text-sm mb-6 inline-block transition-colors">← Beranda</Link>
        <div className="bg-white rounded-[20px] border border-[#E5EAE8] p-7 sm:p-8 soft-shadow">
          <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#71847A] mb-1">FROYEK · AKUN BARU</div>
          <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-[#162B23] mb-1">Daftar Gratis</h1>
          <p className="text-sm text-[#5B6B7A] mb-6">Pilih cara bergabung dengan Froyek</p>

          <div className="flex gap-1 p-[3px] rounded-[10px] bg-[#E9EEEA] mb-6">
            {(['owner', 'join'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`flex-1 min-h-[38px] py-2 rounded-[7px] text-xs sm:text-sm font-semibold border transition-all ${
                  tab === t
                    ? 'bg-white text-[#155F43] border-[#DBE4DC] shadow-[0_1px_4px_rgba(29,64,52,0.07)]'
                    : 'border-transparent text-[#64756B] hover:text-[#162B23]'
                }`}
              >
                {t === 'owner' ? 'Buat Perusahaan' : 'Join Perusahaan'}
              </button>
            ))}
          </div>

          {tab === 'owner' ? (
            <div className="space-y-4">
              <p className="text-sm text-[#5B6B7A]">Daftar sebagai Owner dan buat workspace perusahaan baru.</p>
              <button
                type="button"
                onClick={() => navigate('/signup/owner')}
                className="w-full min-h-[46px] py-3 bg-[#157F5F] hover:bg-[#11694F] text-white font-bold rounded-xl flex items-center justify-center gap-2 transition-colors"
              >
                <Building2 className="w-4 h-4" /> Lanjut Daftar Owner <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => navigate('/join')}
                className="w-full p-4 border border-[#E5EAE8] rounded-[14px] text-left hover:border-[#A7D7C6] hover:bg-[#FBFDFC] transition-colors"
              >
                <div className="font-bold text-[#162B23] flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[#157F5F]" /> Saya punya link undangan
                </div>
                <p className="text-xs text-[#5B6B7A] mt-1">Klik link dari email atau WhatsApp</p>
              </button>
              <button
                type="button"
                onClick={() => navigate('/join-by-code')}
                className="w-full p-4 border border-[#E5EAE8] rounded-[14px] text-left hover:border-[#A7D7C6] hover:bg-[#FBFDFC] transition-colors"
              >
                <div className="font-bold text-[#162B23] flex items-center gap-2">
                  <Hash className="w-4 h-4 text-[#157F5F]" /> Saya punya kode (6 digit)
                </div>
                <p className="text-xs text-[#5B6B7A] mt-1">Contoh: MNF-749</p>
              </button>
              <button
                type="button"
                onClick={() => navigate('/find-company')}
                className="w-full p-4 border border-[#E5EAE8] rounded-[14px] text-left hover:border-[#A7D7C6] hover:bg-[#FBFDFC] transition-colors"
              >
                <div className="font-bold text-[#162B23] flex items-center gap-2">
                  <Search className="w-4 h-4 text-[#157F5F]" /> Cari perusahaan saya
                </div>
                <p className="text-xs text-[#5B6B7A] mt-1">Kirim permintaan bergabung untuk disetujui Owner</p>
              </button>
            </div>
          )}

          <p className="text-center text-sm text-[#5B6B7A] mt-6">
            Sudah punya akun? <Link to="/login" className="text-[#157F5F] font-semibold hover:underline">Masuk</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
