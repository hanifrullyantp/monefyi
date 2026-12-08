import { ArrowRight, BookOpen, CheckCircle2, HelpCircle, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';

export const TOUR_STORAGE_KEY = 'froyek_dashboard_tour_v1_seen';

interface OnboardingTourModalProps {
  open: boolean;
  onClose: () => void;
  onStartGuidedCleanup?: () => void;
}

const TOUR_STEPS = [
  {
    title: '1. Cek Kesehatan Usaha & Periode Angka',
    body: 'Empat kotak angka di atas menunjukkan kondisi usaha Anda hari ini: jumlah proyek aktif, uang kas masuk sejak awal dibanding yang keluar, kehadiran tim hari ini, dan hal yang menunggu keputusan Anda.',
    tip: 'Klik tanda i atau salah satu kotak untuk melihat arti angka dan periode waktunya.',
    icon: CheckCircle2,
  },
  {
    title: '2. Lihat "Apa yang Sebaiknya Saya Lakukan Sekarang?"',
    body: 'AI merangkum maksimal 3 prioritas terpenting hari ini—misalnya tagihan jatuh tempo, proyek lewat target, atau data yang belum lengkap—supaya Anda langsung tahu harus menekan tombol mana.',
    tip: 'Klik salah satu tugas prioritas untuk membuka halaman atau detail penjelasannya.',
    icon: Sparkles,
  },
  {
    title: '3. Aman Tanpa Takut Salah Klik',
    body: 'Saat meninjau usulan perbaikan, AI selalu menampilkan alasan, dampak rupiah, dan jaminan: tidak ada pesan WhatsApp/email keluar otomatis, tidak ada data yang dihapus, dan bisa dibatalkan (Undo).',
    tip: 'Jika belum yakin, klik "Tanya AI" di setiap kartu.',
    icon: ShieldCheck,
  },
  {
    title: '4. Rapikan Data Lama Dengan "Bimbing Saya"',
    body: 'Klik "Mulai Perbaiki" di kartu Data Kerapian Bisnis untuk membuka Halaman Rencana, lalu klik "Bimbing saya". AI akan menuntun 1 keputusan per layar dari yang paling penting.',
    tip: 'Anda selalu bisa membuka panduan ini lagi lewat tombol "Bantuan" di bagian atas.',
    icon: BookOpen,
  },
];

export default function OnboardingTourModal({
  open,
  onClose,
  onStartGuidedCleanup,
}: OnboardingTourModalProps) {
  const [step, setStep] = useState(0);

  if (!open) return null;

  const current = TOUR_STEPS[step] ?? TOUR_STEPS[0];
  const Icon = current.icon;
  const isLast = step >= TOUR_STEPS.length - 1;

  const handleFinish = (goWizard = false) => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
      }
    } catch {
      // Abaikan jika storage terkunci
    }
    onClose();
    if (goWizard && onStartGuidedCleanup) {
      onStartGuidedCleanup();
    }
  };

  const modal = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Panduan Singkat Pemilik Usaha"
      data-testid="onboarding-tour-modal"
    >
      <div className="max-w-lg w-full rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-2xl text-[#0F172A] text-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-emerald-800">
                Panduan Singkat Pemilik ({step + 1}/{TOUR_STEPS.length})
              </div>
              <h3 className="text-base font-black text-[#0F172A]">{current.title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleFinish(false)}
            aria-label="Tutup panduan"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-1.5">
          {TOUR_STEPS.map((_, idx) => (
            <div
              key={idx}
              className={`h-1.5 flex-1 rounded-full ${
                idx <= step ? 'bg-emerald-600' : 'bg-slate-200'
              }`}
            />
          ))}
        </div>

        <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">{current.body}</p>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-950 flex items-start gap-2">
          <HelpCircle className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{current.tip}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleFinish(false)}
            className="min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 font-bold text-[#475569]"
          >
            Lewati panduan
          </button>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 font-bold"
              >
                Kembali
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                onClick={() => handleFinish(Boolean(onStartGuidedCleanup))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 font-bold text-white"
              >
                {onStartGuidedCleanup ? 'Bimbing saya rapikan data' : 'Mengerti & Mulai'}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 font-bold text-white"
              >
                Lanjut
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
