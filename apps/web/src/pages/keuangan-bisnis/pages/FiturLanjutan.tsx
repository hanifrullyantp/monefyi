import React from 'react';
import { Link } from 'react-router-dom';
import { Landmark, Lock, FileBarChart, CalendarRange, PiggyBank, Package, Scale, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRupiah } from '../utils/format';

const features = [
  { to: '/app/finance-v2/bisnis/rapikan', icon: Sparkles, title: 'Wizard Rapikan Keuangan Lama', desc: 'Set saldo kas riil & cut-off, sinkron 8 transaksi tertunda, tutup proyek selesai, & catat pendanaan.' },
  { to: '/app/finance-v2/kasbank', icon: Landmark, title: 'Rekonsiliasi Bank CSV', desc: 'Impor mutasi BCA/Mandiri/BRI/BNI, pencocokan 1-ke-1 dan selisih (K3).' },
  { to: '/app/finance-v2/laporan', icon: FileBarChart, title: 'Laporan Bulanan 1 Halaman', desc: 'L/R, Arus Kas, Neraca, RAP vs Realisasi, Aging, hash SHA-256, ekspor PDF/XLSX (K2).' },
  { to: '/app/finance-v2/laporan', icon: Lock, title: 'Tutup Bulan Atomik', desc: 'Gerbang 6 invarian + snapshot periode terkunci.' },
  { to: '/app/finance-v2/labarugi', icon: Scale, title: 'Laba Rugi & Revenue Recognition', desc: 'Pengakuan pendapatan berbasis progres (Q-05).' },
  { to: '/app/finance-v2/perencanaan', icon: CalendarRange, title: 'Perencanaan & Proyeksi', desc: 'Forecast pendapatan dan arus kas.' },
  { to: '/app/finance-v2/budget', icon: PiggyBank, title: 'Budget Proyek', desc: 'Anggaran vs realisasi per proyek & RAP.' },
  { to: '/app/finance-v2/stok', icon: Package, title: 'Stok Detail', desc: 'Kartu stok dan penyesuaian.' },
];

const FiturLanjutan: React.FC = () => {
  const { ledger, dataSource } = useApp();
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wide">Suite Akuntansi Lanjutan (K0–K3)</h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Modul Keuangan Bisnis memakai buku besar yang sama. Fitur audit berikut tetap tersedia di suite klasik.
          </p>
        </div>
        {dataSource === 'database' && ledger && (
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <ShieldCheck size={15} className={ledger.isBalanced ? 'text-emerald-600' : 'text-red-600'} />
            Aset {formatRupiah(ledger.totalAktiva)} · Pasiva {formatRupiah(ledger.totalPasiva)}
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {features.map(f => {
          const Icon = f.icon;
          return (
            <Link key={f.title} to={f.to} className="group rounded-xl border border-slate-200 bg-white p-3.5 hover:border-emerald-300 hover:shadow-xs transition-all">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0"><Icon size={16} /></div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-900">{f.title}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{f.desc}</p>
                </div>
                <ArrowRight size={14} className="text-slate-300 group-hover:text-emerald-500 shrink-0 mt-0.5" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
};

export default FiturLanjutan;

