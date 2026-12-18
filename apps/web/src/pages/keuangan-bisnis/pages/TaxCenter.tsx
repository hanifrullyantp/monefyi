import React, { useState } from 'react';
import { 
  ReceiptText, Home, BarChart3, Lightbulb, 
  Calendar, FileText, Archive, GraduationCap, 
  UserRound, CheckCircle2, Clock, Download, CreditCard,
  ArrowRight, ShieldCheck, TrendingDown, BellRing, PieChart as PieChartIcon,
  AlertTriangle, ExternalLink, Plus, Zap
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell
} from 'recharts';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatRupiahShort } from '../utils/format';
import Badge from '../components/ui/Badge';

const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tglPendek = (iso: string) => { const d = new Date(`${iso}T00:00:00`); return `${d.getDate()} ${BULAN_ID[d.getMonth()]}`; };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const hariLagi = (iso: string): number | null => {
  if (!ISO_DATE.test(iso)) return null;
  const ms = Date.parse(`${iso}T00:00:00`);
  return Number.isNaN(ms) ? null : Math.ceil((ms - Date.now()) / 86_400_000);
};
interface TaxDeadline { label: string; amount: number; days: number | null; color: string; period?: string; type?: string }

/**
 * Estimasi pajak dari data nyata:
 * - PPh Final 0,5% (PP 55/2022) = 0,5% × omzet diakui per bulan (buku besar), jatuh tempo tgl 15 bulan berikutnya.
 * - Hutang pajak terbuka = tabel hutang kategori "pajak".
 * Mode demo memakai angka contoh dari paket asli.
 */
interface TaxSummaryItem { label: string; desc: string; amount: number; status: string; date?: string; deadline?: string }

function useTaxEstimates() {
  const { trend, hutangPajak, dataSource } = useApp();
  const isDb = dataSource === 'database';
  const cur = trend[trend.length - 1];
  const nextMonth15 = (() => {
    const [y, m] = (cur?.periode ?? new Date().toISOString().slice(0, 7)).split('-').map(Number);
    const d = new Date(Date.UTC(y, m, 15));
    return d.toISOString().slice(0, 10);
  })();
  const pphFinal = Math.round((cur?.omzet ?? 0) * 0.005);
  const openTax = hutangPajak.filter(h => h.status === 'belum_bayar');
  const paidTax = hutangPajak.filter(h => h.status === 'sudah_bayar');
  const omzetYtd = trend.reduce((s, t) => s + t.omzet, 0);

  const summary: TaxSummaryItem[] = isDb ? [
    { label: 'PPh FINAL 0.5%', desc: `Estimasi omzet ${cur ? cur.bulan : ''}`, amount: pphFinal, status: 'belum', deadline: nextMonth15 },
    ...openTax.slice(0, 3).map(h => ({ label: h.jenis_pajak, desc: `Periode ${h.periode}`, amount: h.jumlah, status: 'belum', deadline: h.periode })),
    ...paidTax.slice(0, Math.max(0, 3 - openTax.length)).map(h => ({ label: h.jenis_pajak, desc: `Periode ${h.periode}`, amount: h.jumlah, status: 'lunas', date: h.tanggal_setor || h.periode })),
  ] : [
    { label: 'PPh FINAL 0.5% (CONTOH)', desc: 'Estimasi dari omzet contoh', amount: pphFinal, status: 'belum', deadline: nextMonth15 },
    ...openTax.map(h => ({ label: `${h.jenis_pajak} (CONTOH)`, desc: `Periode ${h.periode}`, amount: h.jumlah, status: 'belum', deadline: h.periode })),
    ...paidTax.map(h => ({ label: `${h.jenis_pajak} (CONTOH)`, desc: `Periode ${h.periode}`, amount: h.jumlah, status: 'lunas', date: h.tanggal_setor || h.periode })),
  ];

  const chart = trend.map(t => ({ name: t.bulan, pph: Math.round(t.omzet * 0.005), pph21: 0, pph23: 0 }));

  const deadlines: TaxDeadline[] = [
    { label: 'PPh Final 0.5%', amount: pphFinal, days: hariLagi(nextMonth15), color: 'text-orange-600 bg-orange-50' },
    ...openTax.slice(0, 3).map(h => ({ label: h.jenis_pajak, amount: h.jumlah, days: hariLagi(`${h.periode}-28`), period: h.periode, color: 'text-red-600 bg-red-50' })),
    { label: 'SPT Masa 21', amount: 0, days: hariLagi(nextMonth15.slice(0, 8) + '20'), color: 'text-blue-600 bg-blue-50', type: 'Lapor' },
  ];

  const reports = [
    { type: 'PPh Final 0.5% (estimasi)', amount: pphFinal, status: '⏳ Belum', color: 'orange' },
    ...hutangPajak.map(h => ({ type: `${h.jenis_pajak} · ${h.periode}${isDb ? '' : ' (CONTOH)'}`, amount: h.jumlah, status: h.status === 'sudah_bayar' ? '✅ Lunas' : '⏳ Belum', color: h.status === 'sudah_bayar' ? 'green' : 'orange' })),
  ];

  const periodeLabel = cur ? new Date(`${cur.periode}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }) : '-';
  return { summary, chart, deadlines, reports, omzetYtd, periodeLabel, isDb };
}

const COLORS = ['#1E3A5F', '#FFD700', '#FFA500', '#28A745', '#DC3545'];

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: BERANDA PAJAK
// ─────────────────────────────────────────────────────────
const BerandaPajak: React.FC = () => {
  const { businessName } = useApp();
  const tax = useTaxEstimates();
  const taxSummary = tax.summary;
  const chartData = tax.chart;

  return (
    <div className="space-y-4">
      {/* Profil Pajak */}
      <div className="bg-white rounded-2xl shadow-xl border border-gray-100 p-4 md:p-5 flex flex-col md:flex-row gap-4 items-start">
        <div className="flex-1 space-y-4">
          <div className="flex items-center gap-3">
             <div className="w-12 h-12 bg-blue-100 rounded-2xl flex items-center justify-center text-blue-600">
                <ReceiptText size={24} />
             </div>
             <div>
                <h3 className="text-xl font-black text-gray-900 uppercase">{businessName}</h3>
                <p className="text-sm text-gray-500 font-medium">NPWP: {tax.isDb ? 'atur di profil organisasi' : '12.345.678.9-012.000'}</p>
             </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
             <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Status PKP</p>
                <p className="text-sm font-bold text-gray-700">❌ Non-PKP</p>
             </div>
             <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Skema Pajak</p>
                <p className="text-sm font-bold text-gray-700">PPh Final 0.5%</p>
             </div>
             <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Omzet 6 Bulan</p>
                <p className="text-sm font-bold text-gray-700">{formatRupiahShort(tax.omzetYtd)}</p>
             </div>
             <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Batas PKP</p>
                <p className="text-sm font-bold text-gray-700">Rp 4.8 Miliar</p>
             </div>
          </div>
        </div>
        <div className="w-full md:w-64 bg-orange-50 border-2 border-orange-100 rounded-2xl p-5 space-y-3">
           <div className="flex items-center gap-2 text-orange-700">
              <ShieldCheck size={18} />
              <span className="text-xs font-black uppercase tracking-tighter">Tax Health Alert</span>
           </div>
           <p className="text-xs text-orange-800 font-medium leading-relaxed">
             Omzet 6 bulan terakhir {formatRupiahShort(tax.omzetYtd)} = {Math.round((tax.omzetYtd / 4_800_000_000) * 100)}% dari batas UMKM Rp 4,8 M. Jika lewat, tarif pajak bisa berubah.
           </p>
           <button className="w-full py-2 bg-orange-500 text-white text-[10px] font-black uppercase rounded-xl hover:bg-orange-600 transition-colors">
              Lihat Rekomendasi
           </button>
        </div>
      </div>

      {/* Ringkasan Kartu */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {taxSummary.map((t, i) => (
          <div key={i} className="bg-white rounded-2xl border border-gray-100 p-6 shadow-lg shadow-gray-200/40 group hover:border-blue-200 transition-all">
            <div className="flex justify-between items-start mb-4">
               <div>
                  <h4 className="font-black text-gray-900 text-sm tracking-tight">{t.label}</h4>
                  <p className="text-[10px] text-gray-400 font-bold uppercase">{t.desc}</p>
               </div>
               {t.status === 'lunas' ? <CheckCircle2 className="text-green-500" size={18} /> : <Clock className="text-orange-400 animate-pulse" size={18} />}
            </div>
            <p className="text-lg font-black text-gray-800 mb-1">{formatRupiah(t.amount)}</p>
            <div className="flex justify-between items-center mt-4">
               <span className={`text-[10px] font-black px-2 py-1 rounded-lg ${t.status === 'lunas' ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                  {t.status === 'lunas' ? `DIBAYAR: ${t.date}` : `${ISO_DATE.test(t.deadline ?? '') ? 'DEADLINE' : 'PERIODE'}: ${t.deadline}`}
               </span>
               {t.status === 'belum' && (
                 <button className="text-blue-600 hover:text-blue-800"><ArrowRight size={16} /></button>
               )}
            </div>
          </div>
        ))}
      </div>

      {/* Kalender & Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
         <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm p-4 md:p-5">
            <div className="flex items-center justify-between mb-4">
               <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                  <BarChart3 className="text-blue-600" /> Estimasi PPh Final 6 Bulan
               </h3>
               <div className="flex items-center gap-4 text-[10px] font-bold text-gray-400">
                  <div className="flex items-center gap-1"><div className="w-2 h-2 bg-[#1E3A5F] rounded-full" /> PPh Final</div>
                  <div className="flex items-center gap-1"><div className="w-2 h-2 bg-[#FFD700] rounded-full" /> PPh 21</div>
               </div>
            </div>
            <div className="h-[280px]">
               <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 'bold' }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} tickFormatter={v => `${v/1000}k`} />
                    <Tooltip 
                      cursor={{ fill: '#f8fafc' }}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      formatter={(v: any) => [formatRupiah(Number(v))]} 
                      contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)' }} 
                    />
                    <Bar dataKey="pph" stackId="a" fill="#1E3A5F" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="pph21" stackId="a" fill="#FFD700" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="pph23" stackId="a" fill="#FFA500" radius={[4, 4, 0, 0]} />
                  </BarChart>
               </ResponsiveContainer>
            </div>
         </div>

         <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 md:p-5 flex flex-col">
            <h3 className="text-lg font-black text-gray-900 mb-6 flex items-center gap-2">
               <Calendar className="text-blue-600" /> Deadline Terdekat
            </h3>
            <div className="flex-1 space-y-4">
               {tax.deadlines.map((d, i) => (
                 <div key={i} className="flex items-center gap-4 p-4 border border-gray-50 rounded-2xl hover:bg-gray-50 transition-colors cursor-pointer">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-xs ${d.color}`}>
                       {d.days === null ? (d.period ?? '—') : d.days >= 0 ? `${d.days}h` : `${d.days}h`}
                    </div>
                    <div className="flex-1 min-w-0">
                       <p className="text-sm font-black text-gray-800">{d.label}</p>
                       <p className="text-xs text-gray-400 font-bold">
                          {d.amount > 0 ? formatRupiah(d.amount) : (d.type ?? 'Pajak')}
                          {d.days !== null && (d.days >= 0 ? ` · ${d.days} hari lagi` : ` · lewat ${Math.abs(d.days)} hari`)}
                       </p>
                    </div>
                    <button className="p-2 text-gray-300 hover:text-blue-600 transition-colors">
                       <BellRing size={16} />
                    </button>
                 </div>
               ))}
            </div>
            <button className="w-full mt-6 py-4 bg-[#1E3A5F] text-white rounded-2xl font-black text-xs uppercase shadow-lg shadow-blue-900/20 hover:scale-[1.02] transition-all">
               Set WhatsApp Reminder
            </button>
         </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: ANALISA PAJAK
// ─────────────────────────────────────────────────────────
const AnalisaPajak: React.FC = () => {
  const tax = useTaxEstimates();
  const omzet = Math.max(0, tax.omzetYtd);
  const totalPphFinal = tax.chart.reduce((s, c) => s + c.pph, 0);
  // Dihitung dari basis yang sama: PPh Final (0,5% omzet) terhadap omzet, bukan terhadap laba.
  const etr = omzet > 0 ? Number(((totalPphFinal / omzet) * 100).toFixed(2)) : 0;
  const pieData = [
    { name: 'PPh Final', value: totalPphFinal },
    ...tax.reports.filter(r => r.amount > 0 && !r.type.startsWith('PPh Final')).map(r => ({ name: r.type.split(' · ')[0], value: r.amount })),
  ].filter(d => d.value > 0);

  return (
    <div className="space-y-4">
       <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-gray-100 p-4 md:p-5 shadow-sm">
             <h3 className="text-xl font-black text-gray-900 mb-6 flex items-center gap-2">
                <ShieldCheck className="text-blue-600" /> Analisa Beban Pajak (ETR)
             </h3>
             <div className="flex items-center gap-5 mb-4">
                <div className="relative w-32 h-32 flex items-center justify-center">
                   <svg className="w-full h-full rotate-[-90deg]">
                      <circle cx="64" cy="64" r="58" fill="none" stroke="#f1f5f9" strokeWidth="12" />
                      <circle cx="64" cy="64" r="58" fill="none" stroke="#DC3545" strokeWidth="12" strokeDasharray="364" strokeDashoffset={364 - (etr / 100 * 364)} strokeLinecap="round" />
                   </svg>
                   <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <p className="text-lg md:text-xl font-black text-gray-900">{etr}%</p>
                      <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest">Rate Pajak</p>
                   </div>
                </div>
                <div className="flex-1 space-y-3">
                   <div className="bg-blue-50 text-blue-800 px-4 py-3 rounded-2xl text-xs font-bold leading-relaxed border border-blue-100">
                      <strong>Basis yang sama:</strong> {etr}% dari omzet (PPh Final {formatRupiah(totalPphFinal)} terhadap omzet {formatRupiah(omzet)}). Tidak dibandingkan dengan tarif pajak atas laba.
                   </div>
                   <div className="flex items-center gap-2 text-xs font-black text-gray-500">
                      <TrendingDown size={16} /> Angka mengikuti data {tax.isDb ? 'buku besar' : 'contoh (mode demo)'}.
                   </div>
                </div>
             </div>
             <div className="space-y-2">
                <p className="text-xs font-black text-gray-400 uppercase tracking-widest">Penyebab Beban Tinggi:</p>
                <div className="space-y-1">
                   {['Belum memanfaatkan deductible expense optimal', 'Double taxation pada skema jasa tertentu', 'Kredit pajak PPh 23 belum terkumpul semua'].map((item, i) => (
                     <div key={i} className="flex items-center gap-2 text-sm font-medium text-gray-700">
                        <div className="w-1.5 h-1.5 bg-red-400 rounded-full" /> {item}
                     </div>
                   ))}
                </div>
             </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 p-4 md:p-5 shadow-sm">
             <h3 className="text-xl font-black text-gray-900 mb-6 flex items-center gap-2">
                <PieChartIcon size={20} className="text-blue-600" /> Komposisi Pajak 2024
             </h3>
             <div className="h-[250px] flex items-center gap-4">
                <ResponsiveContainer width="100%" height="100%">
                   <PieChart>
                      <Pie data={pieData} innerRadius={60} outerRadius={100} paddingAngle={5} dataKey="value">
                        {pieData.map((_, index) => <Cell key={index} fill={COLORS[index % COLORS.length]} />)}
                      </Pie>
                      <Tooltip 
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        formatter={(v: any) => [formatRupiah(Number(v))]} 
                      />
                   </PieChart>
                </ResponsiveContainer>
                <div className="space-y-2 min-w-[120px]">
                   {pieData.map((d, i) => (
                     <div key={i} className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                        <span className="text-[10px] font-black text-gray-500 uppercase">{d.name}</span>
                     </div>
                   ))}
                </div>
             </div>
          </div>
       </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: TAX PLANNING
// ─────────────────────────────────────────────────────────
const TaxPlanning: React.FC = () => {
  const recommendations = [
    { 
      title: 'Kumpulkan & Simpan Bukti Potong PPh 23', 
      saving: 500000, 
      diff: 'Mudah', 
      desc: 'Ada 1 bukti potong dari PT Graha Indah yang belum kamu terima. Ini bisa jadi pengurang pajak tahunan kamu.',
      law: 'Pasal 23 UU PPh',
      priority: 'tinggi'
    },
    { 
      title: 'Pisahkan Reimbursement Material dari Omzet', 
      saving: 6000000, 
      diff: 'Sedang', 
      desc: 'Material yang bukan bagian jasa harus didukung kontrak dan bukti yang jelas; jangan memecah invoice untuk menghindari pajak.',
      law: 'SE-02/PJ/2015',
      priority: 'tinggi'
    },
    { 
      title: 'Optimasi Tunjangan Karyawan (Natura)', 
      saving: 4500000, 
      diff: 'Sedang', 
      desc: 'Berikan uang makan/transport sesuai plafon natura UU HPP agar bisa dibiayakan (deductible) oleh bisnis.',
      law: 'PP 55 Tahun 2022',
      priority: 'sedang'
    }
  ];

  return (
    <div className="space-y-4">
       <div className="bg-gradient-to-br from-[#1E3A5F] to-[#2d5b8e] rounded-2xl p-4 md:p-5 text-white shadow-2xl shadow-blue-900/20">
          <div className="flex items-center justify-between flex-wrap gap-4">
             <div className="space-y-2">
                <p className="text-[10px] font-black text-blue-300 uppercase tracking-[0.2em]">Optimization Score</p>
                <div className="flex items-end gap-3">
                   <h3 className="text-6xl font-black">58<span className="text-lg md:text-xl text-blue-300">/100</span></h3>
                   <Badge variant="warning">🟡 CUKUP OPTIMAL</Badge>
                </div>
             </div>
             <div className="flex-1 max-w-sm">
                <p className="text-xl font-black text-green-400 mb-1">Potensi Hemat: Rp 8.500.000</p>
                <p className="text-xs text-blue-200 font-medium">Jika kamu menerapkan semua rekomendasi legal di bawah ini dalam satu tahun pajak.</p>
             </div>
          </div>
       </div>

       <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {recommendations.map((r, i) => (
            <div key={i} className="bg-white rounded-2xl border border-gray-100 p-6 flex flex-col shadow-lg shadow-gray-100/50 hover:border-blue-200 transition-all cursor-pointer">
               <div className="flex justify-between items-start mb-4">
                  <div className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase ${r.priority === 'tinggi' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
                    Prioritas {r.priority}
                  </div>
                  <Lightbulb size={20} className="text-yellow-500" />
               </div>
               <h4 className="font-black text-gray-900 text-lg mb-3 leading-tight">{r.title}</h4>
               <p className="text-xs text-gray-500 font-medium leading-relaxed mb-6 flex-1">{r.desc}</p>
               <div className="bg-green-50 rounded-2xl p-4 space-y-2 mb-4 border border-green-100">
                  <div className="flex justify-between items-center"><span className="text-[10px] font-black text-green-700 uppercase">Potensi Hemat</span><span className="text-sm font-black text-green-700">+{formatRupiah(r.saving)}</span></div>
                  <div className="flex justify-between items-center"><span className="text-[10px] font-black text-green-700 uppercase">Kesulitan</span><span className="text-sm font-black text-green-700">{r.diff}</span></div>
               </div>
               <div className="flex items-center justify-between pt-2">
                  <span className="text-[10px] font-bold text-gray-400">⚖️ {r.law}</span>
                  <button className="text-xs font-black text-blue-600 hover:underline">Terapkan →</button>
               </div>
            </div>
          ))}
       </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: LAPORAN BULANAN
// ─────────────────────────────────────────────────────────
const LaporanBulanan: React.FC = () => {
  const tax = useTaxEstimates();
  const reports = tax.reports;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-gray-100 p-4 md:p-5 shadow-sm">
        <div className="flex items-center justify-between mb-6">
           <h3 className="text-xl font-black text-gray-900 uppercase tracking-tight">Status Laporan {tax.periodeLabel}</h3>
           <div className="flex gap-2">
              <button className="px-4 py-2 bg-gray-100 text-gray-600 rounded-xl font-black text-[10px] uppercase">Export Semua</button>
              <button className="px-4 py-2 bg-blue-600 text-white rounded-xl font-black text-[10px] uppercase shadow-lg shadow-blue-200">Bayar Semua</button>
           </div>
        </div>
        <div className="overflow-x-auto">
           <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                 <tr>
                    <th className="px-6 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest">Jenis Pajak</th>
                    <th className="px-6 py-4 text-right text-[10px] font-black text-gray-400 uppercase tracking-widest">Jumlah Terutang</th>
                    <th className="px-6 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Status Setor</th>
                    <th className="px-6 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">Aksi</th>
                 </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                 {reports.map((r, i) => (
                   <tr key={i} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-6 py-4 font-bold text-gray-800">{r.type}</td>
                      <td className="px-6 py-4 text-right font-black text-gray-900">{formatRupiah(r.amount)}</td>
                      <td className="px-6 py-4 text-center">
                         <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${r.color === 'green' ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                            {r.status}
                         </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                         <button className="text-blue-600 font-black text-xs hover:underline">Detail →</button>
                      </td>
                   </tr>
                 ))}
              </tbody>
           </table>
        </div>
      </div>

      <div className="bg-gray-900 rounded-2xl p-4 md:p-5 text-white flex flex-col md:flex-row items-center gap-4 shadow-2xl shadow-blue-900/20">
         <div className="flex-1 space-y-2">
            <h4 className="text-xl font-black">Generate Bukti Potong A1/A2</h4>
            <p className="text-sm text-gray-400 font-medium leading-relaxed">Froyek secara otomatis menyiapkan dokumen bukti potong PPh 21 untuk seluruh karyawan sesuai data payroll kamu.</p>
         </div>
         <button className="px-5 py-4 bg-blue-600 text-white rounded-2xl font-black text-sm shadow-xl hover:scale-105 transition-all">
            Download Batch PDF
         </button>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: LAPORAN TAHUNAN (SPT)
// ─────────────────────────────────────────────────────────
const LaporanTahunan: React.FC = () => {
  return (
    <div className="space-y-4">
       <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 p-4 md:p-5 shadow-sm">
             <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-black text-gray-900 uppercase tracking-tight">Persiapan SPT Tahunan 2024</h3>
                <Badge variant="warning">⏳ 151 Hari Lagi</Badge>
             </div>
             <div className="space-y-4">
                <div className="space-y-2">
                   <div className="flex justify-between text-[10px] font-black text-gray-400 uppercase tracking-widest">
                      <span>Progres Kelengkapan Dokumen</span>
                      <span>40% READY</span>
                   </div>
                   <div className="h-4 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full" style={{ width: '40%' }} />
                   </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   {[
                     { label: 'Rekap Omzet & PPh Final', status: 'ready' },
                     { label: 'Data Aset & Penyusutan', status: 'ready' },
                     { label: 'Bukti Potong PPh 23', status: 'partial' },
                     { label: 'Rekening Koran Bank', status: 'not' },
                     { label: 'Daftar Harta/Hutang Akhir Tahun', status: 'not' },
                   ].map((item, i) => (
                     <div key={i} className="flex items-center gap-3 p-4 bg-gray-50 rounded-2xl border border-gray-100">
                        {item.status === 'ready' ? <CheckCircle2 className="text-green-500" size={18} /> : 
                         item.status === 'partial' ? <Clock className="text-orange-400" size={18} /> : 
                         <AlertTriangle className="text-gray-300" size={18} />}
                        <span className={`text-xs font-bold ${item.status === 'ready' ? 'text-gray-800' : 'text-gray-500'}`}>{item.label}</span>
                     </div>
                   ))}
                </div>
             </div>
          </div>
          <div className="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-2xl p-4 md:p-5 text-white flex flex-col justify-between shadow-xl">
             <div>
                <h4 className="text-lg font-black mb-2 uppercase tracking-tight">Butuh Bantuan SPT?</h4>
                <p className="text-xs text-blue-100 leading-relaxed font-medium">Jangan biarkan SPT kamu jadi beban. Konsultan mitra Froyek siap membantu review laporan tahunan kamu agar 100% aman.</p>
             </div>
             <div className="mt-4 space-y-3">
                <div className="p-4 bg-white/10 rounded-2xl border border-white/10 text-center">
                   <p className="text-[10px] font-black uppercase text-blue-200">Mulai dari</p>
                   <p className="text-xl font-black">Rp 999.000 / SPT</p>
                </div>
                <button className="w-full py-4 bg-white text-blue-700 rounded-2xl font-black text-xs uppercase hover:bg-blue-50 transition-all">
                   Booking Konsultasi
                </button>
             </div>
          </div>
       </div>

       <div className="bg-white rounded-2xl border border-gray-100 p-4 md:p-5 shadow-sm">
          <h3 className="text-xl font-black text-gray-900 uppercase tracking-tight mb-4">Draft Ringkasan SPT 1771 / 1770</h3>
          <div className="space-y-3">
             <div className="flex justify-between py-4 border-b border-gray-100 text-sm">
                <span className="text-gray-500 font-bold uppercase tracking-widest text-[10px]">Peredaran Bruto (Omzet)</span>
                <span className="font-black text-gray-900">{formatRupiah(587000000)}</span>
             </div>
             <div className="flex justify-between py-4 border-b border-gray-100 text-sm">
                <span className="text-gray-500 font-bold uppercase tracking-widest text-[10px]">PPh Final Disetor (0.5%)</span>
                <span className="font-black text-green-600">{formatRupiah(2935000)}</span>
             </div>
             <div className="flex justify-between py-4 border-b border-gray-100 text-sm">
                <span className="text-gray-500 font-bold uppercase tracking-widest text-[10px]">Kredit Pajak (PPh 23)</span>
                <span className="font-black text-blue-600">{formatRupiah(5000000)}</span>
             </div>
             <div className="flex justify-between py-6 text-lg">
                <span className="text-gray-800 font-black uppercase tracking-tighter">Status SPT Terakhir</span>
                <span className="font-black text-blue-700">✅ NIHIL (AMAT SANGAT AMAN)</span>
             </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-4">
             <button className="flex items-center gap-2 px-6 py-4 bg-[#1E3A5F] text-white rounded-2xl font-black text-xs uppercase shadow-lg">
                <Download size={16} /> Download Laporan SPT Lengkap
             </button>
             <button className="flex items-center gap-2 px-6 py-4 border-2 border-gray-200 text-gray-700 rounded-2xl font-black text-xs uppercase">
                <ExternalLink size={16} /> Tutorial e-Filing DJP
             </button>
          </div>
       </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: ARSIP DOKUMEN PAJAK
// ─────────────────────────────────────────────────────────
const ArsipPajak: React.FC = () => {
  const documents = [
    { name: 'Bukti Setor PPh Final Nov 24', date: '15 Des 2024', type: 'Setoran', file: 'NTPN_XXXX.pdf' },
    { name: 'Bukti Potong PPh 21 Nov 24', date: '10 Des 2024', type: 'Bukpot', file: 'BUPOT_A1.pdf' },
    { name: 'SPT Tahunan Badan 2023', date: '15 Mar 2024', type: 'SPT', file: 'BPE_2023.pdf' },
    { name: 'NPWP Perusahaan', date: '01 Jan 2024', type: 'Legal', file: 'NPWP_CV.pdf' },
  ];

  return (
    <div className="space-y-4">
       <div className="bg-white rounded-2xl border border-gray-100 p-4 md:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-4">
             <h3 className="text-xl font-black text-gray-900 uppercase tracking-tight">Gudang Dokumen Pajak</h3>
             <button className="px-6 py-3 bg-blue-600 text-white rounded-2xl font-black text-xs uppercase shadow-lg hover:scale-105 transition-all flex items-center gap-2">
                <Plus size={16} /> Upload Dokumen
             </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
             {documents.map((doc, i) => (
               <div key={i} className="group p-6 bg-gray-50 rounded-2xl border-2 border-transparent hover:border-blue-100 hover:bg-white transition-all cursor-pointer">
                  <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-blue-600 shadow-sm mb-4 group-hover:bg-blue-600 group-hover:text-white transition-all">
                     <FileText size={24} />
                  </div>
                  <h4 className="font-black text-gray-800 text-sm mb-1 leading-tight">{doc.name}</h4>
                  <p className="text-[10px] text-gray-400 font-bold uppercase mb-4">{doc.type} • {doc.date}</p>
                  <button className="flex items-center gap-1.5 text-[10px] font-black text-blue-600 uppercase group-hover:underline">
                     <Download size={12} /> {doc.file}
                  </button>
               </div>
             ))}
          </div>
       </div>

       <div className="p-4 md:p-5 bg-blue-50 rounded-2xl border border-blue-100 flex items-center gap-4">
          <ShieldCheck className="text-blue-600 flex-shrink-0" size={24} />
          <p className="text-xs text-blue-800 font-medium leading-relaxed">Semua dokumen kamu disimpan dengan enkripsi standard perbankan dan dibackup otomatis setiap hari. DJP merekomendasikan penyimpanan bukti transaksi minimal selama <strong>10 tahun</strong>.</p>
       </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: EDUKASI & KALKULATOR PAJAK
// ─────────────────────────────────────────────────────────
const EdukasiPajak: React.FC = () => {
  const [calc, setCalc] = useState<{ type: string; input: string; result: number | null }>({ type: '', input: '', result: null });

  const calculateTax = () => {
    const val = Number(calc.input);
    if (calc.type === 'pph-final') setCalc(c => ({ ...c, result: val * 0.005 }));
    if (calc.type === 'pph21') {
      // Estimasi PPh 21 tahunan (PTKP TK/0 Rp 54jt, tarif progresif Pasal 17) dibagi 12 bulan.
      const pkp = Math.max(0, val * 12 - 54000000);
      const brackets: Array<[number, number]> = [[60000000, 0.05], [190000000, 0.15], [250000000, 0.25], [4500000000, 0.30], [Infinity, 0.35]];
      let remaining = pkp, lower = 0, annualTax = 0;
      for (const [upper, rate] of brackets) {
        const taxable = Math.min(remaining, upper - lower);
        if (taxable > 0) annualTax += taxable * rate;
        remaining -= taxable;
        lower = upper;
        if (remaining <= 0) break;
      }
      setCalc(c => ({ ...c, result: Math.round(annualTax / 12) }));
    }
    if (calc.type === 'denda') setCalc(c => ({ ...c, result: val * 0.02 }));
  };

  const categories = [
    { 
      title: 'Seri Pemula', 
      desc: 'Pajak Bisnis untuk Orang Awam', 
      articles: [
        { title: 'Apa itu NPWP dan kenapa penting?', status: '✅ Selesai' },
        { title: 'Jenis pajak pemilik bisnis UMKM', status: '✅ Selesai' },
        { title: 'Memahami PPh Final 0.5%', status: '✅ Selesai' }
      ]
    },
    { 
      title: 'Seri Menengah', 
      desc: 'Optimasi Pajak Legal', 
      articles: [
        { title: '10 Cara Legal Hemat Pajak', status: '⏳ Segera' },
        { title: 'Biaya Deductible vs Non-Deductible', status: '⏳ Segera' },
        { title: 'Strategi Natura UU HPP', status: '⏳ Segera' }
      ]
    }
  ];

  return (
    <div className="space-y-4">
       <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-gray-100 p-4 md:p-5 shadow-sm">
             <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 bg-blue-100 rounded-2xl flex items-center justify-center text-blue-600">
                   <GraduationCap size={24} />
                </div>
                <h3 className="text-xl font-black text-gray-900 uppercase tracking-tight">Edukasi Pajak</h3>
             </div>
             
             <div className="space-y-4">
                {categories.map((cat, i) => (
                  <div key={i} className="space-y-4">
                     <div className="pb-2 border-b border-gray-100">
                        <h4 className="font-black text-gray-800 uppercase tracking-widest text-[10px]">{cat.title}</h4>
                        <p className="text-[11px] text-gray-400 font-medium">{cat.desc}</p>
                     </div>
                     <div className="space-y-2">
                        {cat.articles.map((art, j) => (
                          <div key={j} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl hover:bg-blue-50 cursor-pointer transition-colors group">
                             <span className="text-xs font-bold text-gray-700 group-hover:text-blue-700">{art.title}</span>
                             <span className="text-[9px] font-black text-gray-400">{art.status}</span>
                          </div>
                        ))}
                     </div>
                  </div>
                ))}
             </div>
          </div>

          <div className="bg-gray-900 rounded-2xl p-4 md:p-5 text-white flex flex-col">
             <h3 className="text-lg font-black mb-6 uppercase tracking-tight flex items-center gap-2">
               <Zap className="text-yellow-400" size={20} /> Kalkulator Pajak Cepat
             </h3>
             <div className="space-y-4 flex-1">
                <div className="flex gap-2 flex-wrap">
                   {[
                     { id: 'pph-final', label: 'PPh Final 0.5%' },
                     { id: 'pph21', label: 'PPh 21 TER' },
                     { id: 'denda', label: 'Denda Telat' }
                   ].map(btn => (
                     <button key={btn.id} onClick={() => setCalc({ type: btn.id, input: '', result: null })}
                       className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all border-2 
                       ${calc.type === btn.id ? 'bg-yellow-500 border-yellow-500 text-black' : 'border-white/10 hover:bg-white/5 text-gray-400'}`}>
                       {btn.label}
                     </button>
                   ))}
                </div>

                {calc.type && (
                  <div className="animate-in fade-in slide-in-from-top-2 duration-300 space-y-4">
                     <div>
                        <label className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] mb-2 block">
                           {calc.type === 'pph-final' ? 'Masukkan Omzet Bulanan' : calc.type === 'pph21' ? 'Gaji Bruto Karyawan' : 'Jumlah Pajak Tertunda'}
                        </label>
                        <div className="flex gap-2">
                           <input type="number" placeholder="Rp 0" value={calc.input} onChange={e => setCalc(c => ({ ...c, input: e.target.value }))}
                             className="flex-1 bg-white/5 border border-white/10 rounded-2xl px-5 py-3 outline-none focus:border-yellow-500 transition-all font-black text-lg" />
                           <button onClick={calculateTax} className="px-6 bg-yellow-500 text-black rounded-2xl font-black uppercase text-xs">Hitung</button>
                        </div>
                     </div>
                     {calc.result !== null && (
                       <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-2xl p-6 text-center animate-in zoom-in duration-300">
                          <p className="text-[10px] font-black text-yellow-500 uppercase tracking-widest mb-1">Hasil Estimasi Pajak</p>
                          <p className="text-3xl font-black text-yellow-500">{formatRupiah(calc.result)}</p>
                          <p className="text-[10px] text-gray-500 mt-2 italic">*Hanya simulasi indikatif</p>
                       </div>
                     )}
                  </div>
                )}
             </div>
          </div>
       </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// SUB-COMPONENT: PRICELIST JASA PELAPORAN
// ─────────────────────────────────────────────────────────
const PricelistPajak: React.FC = () => {
  const packages = [
    { 
      name: 'Starter Monthly', 
      target: 'UMKM / Freelancer',
      price: 'Rp 299.000',
      period: '/ bln',
      features: ['Laporan PPh Final 0.5%', 'Monitoring Batas Omzet', 'Arsip Dokumen 1GB', 'Support WhatsApp'],
      color: 'blue'
    },
    { 
      name: 'Business Pro', 
      target: 'CV / PT Kecil',
      price: 'Rp 749.000',
      period: '/ bln',
      features: ['All Monthly Reports', 'PPh 21 (max 10 staf)', 'PPh 23 & 4(2)', 'Tax Planning Strategic', 'Arsip Unlimited'],
      popular: true,
      color: 'indigo'
    },
    { 
      name: 'Annual SPT', 
      target: 'Laporan Tahunan',
      price: 'Rp 1.499.000',
      period: '/ tahun',
      features: ['Review Data 1 Tahun', 'Penyusunan SPT 1771', 'Lampiran Aset & Harta', 'Submit e-Filing Helper'],
      color: 'emerald'
    },
  ];

  return (
    <div className="space-y-4">
       <div className="text-center max-w-2xl mx-auto space-y-2">
          <h3 className="text-lg md:text-xl font-black text-gray-900 uppercase">Pricelist Jasa Pelaporan Pajak</h3>
          <p className="text-sm text-gray-500 font-medium">Bantu operasional kamu tetap fokus ke bisnis, biar kami yang urus perpajakannya secara profesional.</p>
       </div>
       
       <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {packages.map((p, i) => (
            <div key={i} className={`relative bg-white rounded-[40px] p-5 border-2 transition-all hover:scale-[1.02] shadow-xl shadow-gray-100/50 
              ${p.popular ? 'border-blue-500 ring-4 ring-blue-50' : 'border-gray-100'}`}>
               {p.popular && <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-blue-600 text-white px-4 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">Paling Populer</div>}
               <div className="mb-4">
                  <h4 className="text-xl font-black text-gray-900 mb-1">{p.name}</h4>
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{p.target}</p>
               </div>
               <div className="mb-4 flex items-baseline gap-1">
                  <span className="text-4xl font-black text-gray-900">{p.price}</span>
                  <span className="text-gray-400 font-bold text-sm">{p.period}</span>
               </div>
               <div className="space-y-4 mb-5">
                  {p.features.map((f, j) => (
                    <div key={j} className="flex items-center gap-3">
                       <CheckCircle2 size={16} className="text-green-500 flex-shrink-0" />
                       <span className="text-xs font-bold text-gray-600">{f}</span>
                    </div>
                  ))}
               </div>
               <button className={`w-full py-4 rounded-2xl font-black text-xs uppercase transition-all shadow-lg 
                 ${p.popular ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-blue-200' : 'bg-gray-900 text-white hover:bg-black shadow-gray-200'}`}>
                  Pesan Jasa Sekarang
               </button>
            </div>
          ))}
       </div>

       <div className="bg-blue-50 rounded-2xl p-4 md:p-5 border border-blue-100 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="space-y-1">
             <h4 className="font-black text-blue-900">Butuh Solusi Custom?</h4>
             <p className="text-xs text-blue-700 font-medium italic">Punya banyak entitas bisnis atau butuh audit pajak mendalam?</p>
          </div>
          <button className="px-5 py-4 bg-[#1E3A5F] text-white rounded-2xl font-black text-xs uppercase hover:bg-blue-900 transition-all">Hubungi Sales Executive</button>
       </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────
// MAIN TAX CENTER PAGE
// ─────────────────────────────────────────────────────────
const TaxCenter: React.FC = () => {
  const [activeTab, setActiveTab] = useState('beranda');

  const tabs = [
    { id: 'beranda', label: 'Beranda Pajak', icon: Home },
    { id: 'analisa', label: 'Analisa & Optimasi', icon: BarChart3 },
    { id: 'tax-plan', label: 'Tax Planning', icon: Lightbulb },
    { id: 'bulanan', label: 'Laporan Bulanan', icon: Calendar },
    { id: 'tahunan', label: 'Laporan Tahunan', icon: FileText },
    { id: 'arsip', label: 'Arsip Dokumen', icon: Archive },
    { id: 'edukasi', label: 'Edukasi Pajak', icon: GraduationCap },
    { id: 'konsul', label: 'Konsultasi', icon: UserRound },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-lg md:text-xl font-black text-gray-900 uppercase tracking-tighter">🧾 Tax Center</h1>
          <p className="text-gray-500 text-sm">Kelola kewajiban perpajakan bisnis dengan cerdas dan legal</p>
        </div>
        <div className="flex gap-2">
           <button className="flex items-center gap-2 px-5 py-3 border-2 border-gray-200 text-gray-700 rounded-2xl font-black text-xs hover:bg-gray-50 transition-all">
             <Download size={14} /> Export Rekap
           </button>
           <button className="flex items-center gap-2 px-5 py-3 bg-[#1E3A5F] text-white rounded-2xl font-black text-xs shadow-lg hover:scale-105 transition-all">
             <CreditCard size={14} /> Bayar Pajak
           </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 bg-gray-100 rounded-2xl p-1.5 overflow-x-auto no-scrollbar scroll-smooth">
        {tabs.map(t => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-6 py-3 rounded-xl text-xs font-black transition-all whitespace-nowrap
                ${active ? 'bg-white text-[#1E3A5F] shadow-sm' : 'text-gray-500 hover:bg-gray-200'}`}
            >
              <Icon size={16} /> {t.label}
            </button>
          );
        })}
      </div>

      <div className="min-h-[600px]">
        {activeTab === 'beranda' && <BerandaPajak />}
        {activeTab === 'analisa' && <AnalisaPajak />}
        {activeTab === 'tax-plan' && <TaxPlanning />}
        {activeTab === 'bulanan' && <LaporanBulanan />}
        {activeTab === 'tahunan' && <LaporanTahunan />}
        {activeTab === 'arsip' && <ArsipPajak />}
        {activeTab === 'edukasi' && <EdukasiPajak />}
        {activeTab === 'konsul' && <PricelistPajak />}
      </div>

      {/* Footer Disclaimer */}
      <div className="p-4 md:p-5 bg-gray-50 rounded-2xl border border-gray-100">
         <p className="text-[10px] font-black text-gray-400 uppercase mb-2">⚖️ Disclaimer Legal Penting</p>
         <p className="text-[10px] text-gray-400 font-medium leading-relaxed italic">
            Informasi perpajakan di Froyek bersifat EDUKATIF dan INDIKATIF berdasarkan regulasi yang berlaku. 
            Untuk keputusan perpajakan yang kompleks, selalu konsultasikan dengan konsultan pajak atau akuntan publik bersertifikat. 
            Froyek tidak bertanggung jawab atas keputusan perpajakan yang diambil berdasarkan informasi di platform ini.
         </p>
      </div>
    </div>
  );
};

export default TaxCenter;
