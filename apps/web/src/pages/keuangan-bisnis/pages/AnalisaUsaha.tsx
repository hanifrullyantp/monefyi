import React, { useState, useMemo } from 'react';
import { 
  ClipboardList, TrendingUp, Search, Lightbulb, 
  BarChart2, Archive, ChevronRight, ChevronLeft, 
  Save, Download, Share2, Plus, Target, 
  Activity, Zap, ShieldAlert, Trophy, Clock, CheckCircle2, Info, Briefcase, MousePointer2
} from 'lucide-react';
import { 
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, RadarChart, PolarGrid, PolarAngleAxis, Radar, Line
} from 'recharts';
import { useApp } from '../context/AppContext';
import { formatRupiah, formatRupiahCompact } from '../utils/format';
import Badge from '../components/ui/Badge';
import { OPEN_AGENT_EVENT } from '../components/ai/FinanceAgent';

// ─────────────────────────────────────────
// TAB 1: BUSINESS PLAN DIGITAL (PERFECTED)
// ─────────────────────────────────────────
const BusinessPlan: React.FC = () => {
  const { addToast, businessName } = useApp();
  const [step, setStep] = useState(1);
  const [plan, setPlan] = useState({
    nama_bisnis: businessName,
    bidang: 'Konstruksi & Interior',
    berdiri: '2024-01-01',
    visi: 'Menjadi mitra konstruksi interior terpercaya di Indonesia.',
    target_omzet: '1000000000',
    target_profit_pct: '25',
    modal_awal: '500000000',
  });

  const [swot, setSwot] = useState({
    s: ['Tim ahli interior berpengalaman', 'Workshop strategis'],
    w: ['Ketergantungan 1 supplier'],
    o: ['Tren renovasi naik'],
    t: ['Harga bahan fluktuatif']
  });

  const [milestones] = useState([
    { q: 'Q1 2025', focus: 'Membangun Pipeline Klien', target: '250jt', icon: '🎯' },
    { q: 'Q2 2025', focus: 'Ekspansi Tim Lapangan', target: '350jt', icon: '🚀' },
    { q: 'Q3 2025', focus: 'Upgrade Sertifikasi', target: '450jt', icon: '🏗️' },
    { q: 'Q4 2025', focus: 'Digital Marketing', target: '500jt', icon: '📱' },
  ]);

  const nextStep = () => setStep(s => Math.min(7, s + 1));
  const prevStep = () => setStep(s => Math.max(1, s - 1));

  const targetProfitRp = (Number(plan.target_omzet) * Number(plan.target_profit_pct)) / 100;
  const bepMonth = Math.ceil(Number(plan.modal_awal) / (targetProfitRp / 12));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-black text-slate-800 flex items-center gap-2 uppercase tracking-tighter">
          <ClipboardList className="text-emerald-600" /> Business Plan Digital
        </h2>
        <div className="flex items-center gap-2 bg-slate-100 rounded-full px-3 py-1">
          <span className="text-[10px] font-black text-slate-500 uppercase">Step {step} / 7</span>
          <div className="w-24 h-1 bg-slate-200 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-600 transition-all duration-500" style={{ width: `${(step / 7) * 100}%` }} />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-[40px] shadow-2xl shadow-slate-200/50 border border-slate-200 overflow-hidden min-h-[580px] flex flex-col scroll-reveal">
        <div className="flex-1 p-4 md:p-5">
          {step === 1 && (
            <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
              <div className="max-w-2xl mx-auto space-y-5">
                <div className="text-center space-y-3">
                  <div className="w-20 h-20 bg-emerald-50 rounded-[28px] flex items-center justify-center mx-auto mb-6 border border-emerald-100 shadow-inner">
                    <Target className="text-emerald-600" size={40} />
                  </div>
                  <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">Profil Bisnis</h3>
                  <p className="text-slate-400 font-medium max-w-sm mx-auto leading-relaxed">Definisikan identitas inti dan visi masa depan perusahaan Anda.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Nama Bisnis</label>
                    <input className="w-full bg-slate-50 border border-slate-200 rounded-[22px] px-6 py-4 text-sm font-bold text-slate-800 focus:bg-white focus:ring-8 focus:ring-emerald-500/5 outline-none transition-all shadow-sm" 
                      value={plan.nama_bisnis} onChange={e => setPlan(p => ({ ...p, nama_bisnis: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Bidang Usaha</label>
                    <select className="w-full bg-slate-50 border border-slate-200 rounded-[22px] px-6 py-4 text-sm font-bold text-slate-800 outline-none shadow-sm appearance-none"
                      value={plan.bidang} onChange={e => setPlan(p => ({ ...p, bidang: e.target.value }))}>
                      <option>Konstruksi & Interior</option>
                      <option>Teknologi & IT</option>
                      <option>Jasa Konsultasi</option>
                    </select>
                  </div>
                  <div className="md:col-span-2 space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Visi Strategis</label>
                    <textarea className="w-full bg-slate-50 border border-slate-200 rounded-[28px] px-6 py-4 text-sm font-bold text-slate-800 h-32 resize-none outline-none focus:bg-white transition-all shadow-sm" 
                      value={plan.visi} onChange={e => setPlan(p => ({ ...p, visi: e.target.value }))} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
               <div className="max-w-2xl mx-auto space-y-5">
                <div className="text-center space-y-3">
                  <div className="w-20 h-20 bg-blue-50 rounded-[28px] flex items-center justify-center mx-auto mb-6 border border-blue-100 text-blue-600 shadow-inner">
                    <TrendingUp size={40} />
                  </div>
                  <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">Target Keuangan</h3>
                  <p className="text-slate-400 font-medium">Tentukan target omzet dan target profitabilitas bisnis.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Target Omzet / Tahun</label>
                    <input type="number" className="w-full bg-slate-50 border border-slate-200 rounded-[22px] px-6 py-4 text-sm font-black text-slate-800 outline-none" 
                      value={plan.target_omzet} onChange={e => setPlan(p => ({ ...p, target_omzet: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-2">Margin Profit (%)</label>
                    <input type="number" className="w-full bg-slate-50 border border-slate-200 rounded-[22px] px-6 py-4 text-sm font-black text-slate-800 outline-none" 
                      value={plan.target_profit_pct} onChange={e => setPlan(p => ({ ...p, target_profit_pct: e.target.value }))} />
                  </div>
                </div>
                <div className="bg-slate-900 rounded-[40px] p-5 grid grid-cols-2 gap-5 shadow-2xl shadow-slate-950/20">
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.25em]">Proyeksi Laba</p>
                    <p className="text-3xl font-black text-white leading-none">{formatRupiahCompact(targetProfitRp)}</p>
                  </div>
                  <div className="space-y-2 text-right">
                    <p className="text-[10px] font-black text-blue-400 uppercase tracking-[0.25em]">Titik Impas (BEP)</p>
                    <p className="text-3xl font-black text-white leading-none">Bulan ke-{bepMonth}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
               <div className="max-w-4xl mx-auto space-y-5">
                <div className="text-center space-y-2">
                  <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">Analisa SWOT</h3>
                  <p className="text-slate-400 text-sm font-medium italic">Klik tombol "+" untuk menambah poin analisa strategis.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-5 bg-emerald-50 rounded-[40px] border border-emerald-100 flex flex-col group hover:shadow-xl transition-all">
                    <h4 className="font-black text-emerald-700 uppercase tracking-[0.2em] text-[11px] mb-6 flex items-center gap-2">
                      <Zap size={14} /> Strengths
                    </h4>
                    <div className="space-y-3 flex-1">
                       {swot.s.map((s, i) => (
                         <div key={i} className="flex gap-4 text-xs font-bold text-emerald-900 bg-white/60 p-4 rounded-2xl border border-emerald-100 shadow-sm">{s}</div>
                       ))}
                       <button onClick={() => setSwot(p => ({ ...p, s: [...p.s, 'Poin baru...'] }))} className="w-full border-2 border-dashed border-emerald-200 py-4 rounded-2xl text-[10px] font-black text-emerald-600 uppercase hover:bg-white transition-all">+ Add Strength</button>
                    </div>
                  </div>
                  <div className="p-5 bg-amber-50 rounded-[40px] border border-amber-100 flex flex-col group hover:shadow-xl transition-all">
                    <h4 className="font-black text-amber-700 uppercase tracking-[0.2em] text-[11px] mb-6 flex items-center gap-2">
                      <ShieldAlert size={14} /> Weaknesses
                    </h4>
                    <div className="space-y-3 flex-1">
                       {swot.w.map((s, i) => (
                         <div key={i} className="flex gap-4 text-xs font-bold text-amber-900 bg-white/60 p-4 rounded-2xl border border-amber-100 shadow-sm">{s}</div>
                       ))}
                       <button onClick={() => setSwot(p => ({ ...p, w: [...p.w, 'Poin baru...'] }))} className="w-full border-2 border-dashed border-amber-200 py-4 rounded-2xl text-[10px] font-black text-amber-500 uppercase hover:bg-white transition-all">+ Add Weakness</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="animate-in fade-in slide-in-from-bottom-6 duration-700 h-full flex flex-col justify-center">
               <div className="max-w-3xl mx-auto space-y-12 w-full text-center">
                <div className="w-20 h-20 bg-indigo-50 rounded-[28px] flex items-center justify-center mx-auto mb-4 border border-indigo-100 text-indigo-600 shadow-inner">
                   <Briefcase size={40} />
                </div>
                <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">Kapasitas & SDM</h3>
                <div className="space-y-4">
                   <div className="bg-slate-900 p-4 md:p-5 rounded-[40px] flex items-center justify-around text-white shadow-2xl shadow-slate-900/20">
                      <div className="text-center">
                        <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Max Project / Bln</p>
                        <p className="text-3xl font-black text-emerald-400">5 Unit</p>
                      </div>
                      <div className="w-[1px] h-12 bg-white/10" />
                      <div className="text-center">
                        <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Lead Conversion</p>
                        <p className="text-3xl font-black text-blue-400">20%</p>
                      </div>
                   </div>
                   <div className="p-4 md:p-5 bg-white border border-slate-200 rounded-[40px] shadow-sm text-left">
                      <p className="text-[11px] font-black text-slate-800 uppercase tracking-widest mb-6 border-b border-slate-100 pb-3 flex items-center gap-2">
                        <Plus size={14} className="text-emerald-500" /> Rencana Penambahan Tim:
                      </p>
                      <div className="space-y-4">
                        {['Project Interior Designer', 'Senior Workshop Lead'].map((role, i) => (
                          <div key={i} className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                             <span className="text-sm font-bold text-slate-700">{role}</span>
                             <Badge variant="success">Budget: 8.5 Jt/bln</Badge>
                          </div>
                        ))}
                      </div>
                   </div>
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
               <div className="max-w-5xl mx-auto space-y-5">
                <div className="text-center space-y-2">
                   <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">Cash Flow Projection</h3>
                   <p className="text-slate-400 text-sm font-medium">Estimasi perputaran dana operasional di 6 bulan pertama 2025.</p>
                </div>
                <div className="bg-slate-900 rounded-[44px] overflow-hidden shadow-[0_30px_60px_rgba(0,0,0,0.3)] border border-white/5">
                   <table className="w-full text-sm">
                      <thead className="bg-white/5 font-black text-[10px] text-slate-500 uppercase tracking-widest">
                         <tr>
                            <th className="px-5 py-6 text-left">Bulan</th>
                            <th className="px-5 py-6 text-right text-blue-400">Target Revenue</th>
                            <th className="px-5 py-6 text-right text-red-400">Prod. Cost</th>
                            <th className="px-5 py-6 text-right text-emerald-400">Net Profit</th>
                         </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-white">
                         {['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun'].map((m, i) => (
                           <tr key={i} className="hover:bg-white/5 transition-colors group">
                              <td className="px-5 py-5 font-black text-slate-400 group-hover:text-white">{m} 2025</td>
                              <td className="px-5 py-5 text-right font-black text-lg">85.0 Jt</td>
                              <td className="px-5 py-5 text-right text-red-500 font-bold opacity-80">51.0 Jt</td>
                              <td className="px-5 py-5 text-right font-black text-emerald-400 text-lg">18.5 Jt</td>
                           </tr>
                         ))}
                      </tbody>
                   </table>
                </div>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
               <div className="max-w-4xl mx-auto space-y-12">
                <div className="text-center">
                   <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">Strategic Milestones</h3>
                </div>
                <div className="relative space-y-20 before:absolute before:left-[27px] before:top-2 before:h-[calc(100%-16px)] before:w-1 before:bg-slate-100">
                   {milestones.map((item, i) => (
                     <div key={i} className="relative pl-20 group">
                        <div className="absolute left-0 top-0 w-14 h-14 bg-white border-4 border-emerald-500 rounded-2xl flex items-center justify-center text-lg md:text-xl z-10 shadow-xl transition-all group-hover:scale-110 group-hover:shadow-emerald-200">{item.icon}</div>
                        <div className="p-5 bg-slate-50 rounded-[44px] border border-slate-100 flex justify-between items-center group-hover:bg-white group-hover:border-emerald-200 group-hover:shadow-2xl transition-all cursor-pointer shadow-sm">
                           <div>
                              <p className="text-[11px] font-black text-emerald-600 uppercase tracking-[0.3em] mb-2">{item.q}</p>
                              <h4 className="text-lg md:text-xl font-black text-slate-900 tracking-tight">{item.focus}</h4>
                           </div>
                           <div className="text-right">
                              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Target Rev</p>
                              <p className="text-lg md:text-xl font-black text-slate-800">Rp {item.target}</p>
                           </div>
                        </div>
                     </div>
                   ))}
                </div>
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="animate-in fade-in zoom-in duration-1000 text-center h-full flex flex-col justify-center">
               <div className="w-28 h-28 bg-emerald-50 rounded-[40px] border border-emerald-100 flex items-center justify-center mx-auto mb-5 shadow-inner">
                  <Trophy className="text-emerald-600" size={56} />
               </div>
               <h3 className="text-4xl font-black text-slate-900 mb-3 uppercase tracking-tighter">Business Plan Completed!</h3>
               <p className="text-slate-500 mb-14 max-w-lg mx-auto text-xl font-medium leading-relaxed">Selamat! Strategi pertumbuhan bisnis Anda telah siap. Selaraskan seluruh tim dan mulai eksekusi peta jalan ini sekarang.</p>
               
               <div className="flex flex-wrap justify-center gap-4">
                  <button onClick={() => addToast('success', 'Plan Berhasil Disimpan')} className="flex items-center gap-4 px-12 py-6 bg-slate-900 text-white rounded-[28px] font-black uppercase text-sm shadow-[0_20px_50px_rgba(0,0,0,0.3)] hover:scale-105 active:scale-95 transition-all">
                    <Save size={24} className="text-emerald-400" /> Save Current Plan
                  </button>
                  <button className="flex items-center gap-4 px-12 py-6 border-2 border-slate-200 text-slate-800 rounded-[28px] font-black uppercase text-sm hover:bg-slate-50 transition-all">
                    <Download size={24} /> Export Strategic Report
                  </button>
               </div>
            </div>
          )}
        </div>

        <div className="bg-slate-50/80 p-5 flex items-center justify-between border-t border-slate-100 backdrop-blur-xl">
          <button onClick={prevStep} disabled={step === 1} className={`flex items-center gap-3 px-5 py-4 rounded-2xl font-black uppercase text-xs tracking-widest transition-all ${step === 1 ? 'text-slate-300' : 'text-slate-600 hover:bg-slate-200'}`}>
            <ChevronLeft size={24} /> Back
          </button>
          <div className="flex gap-4">
            {[1, 2, 3, 4, 5, 6, 7].map(i => (
              <div key={i} className={`h-1.5 rounded-full transition-all duration-700 ${i === step ? 'bg-emerald-600 w-16 shadow-lg shadow-emerald-500/20' : i < step ? 'bg-emerald-300 w-3' : 'bg-slate-200 w-3'}`} />
            ))}
          </div>
          <button onClick={nextStep} disabled={step === 7} className={`flex items-center gap-3 px-5 py-4 rounded-2xl font-black uppercase text-xs tracking-widest transition-all ${step === 7 ? 'text-slate-300 opacity-0' : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-[0_15px_30px_rgba(16,185,129,0.3)] hover:scale-105 active:scale-95'}`}>
            Next <ChevronRight size={24} />
          </button>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────
// TAB 2: PROYEKSI & SIMULATOR
// ─────────────────────────────────────────
const ProyeksiDashboard: React.FC = () => {
  const [simulator, setSimulator] = useState({
    projects: 5,
    value: 25000000,
    material_pct: 45,
    tenaga_pct: 25,
    ops: 14000000
  });

  const omzet = simulator.projects * simulator.value;
  const hpp = (omzet * (simulator.material_pct + simulator.tenaga_pct)) / 100;
  const profitKotor = omzet - hpp;
  const profitBersih = profitKotor - simulator.ops;

  const dataProyeksi = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => {
      const months = ['Des 24', 'Jan 25', 'Feb 25', 'Mar 25', 'Apr 25', 'Mei 25'];
      const baseOmzet = omzet * (1 + (Math.random() * 0.4 - 0.2));
      return {
        bulan: months[i],
        omzet: baseOmzet,
        profit: baseOmzet * 0.25,
        min: baseOmzet * 0.8,
        max: baseOmzet * 1.2
      };
    });
  }, [omzet]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Simulator Card */}
        <div className="bg-white rounded-[40px] shadow-2xl shadow-slate-200/50 border border-slate-200 p-5 group transition-all">
           <div className="flex items-center justify-between mb-6">
              <div className="space-y-1">
                <h3 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-3 uppercase tracking-tighter">
                  <Zap className="text-emerald-500" /> Scenario Simulator
                </h3>
                <p className="text-slate-400 text-xs font-bold uppercase tracking-widest ml-8">Simulasi dampak keputusan terhadap profit</p>
              </div>
              <Badge variant="info">Moderat</Badge>
           </div>
           
           <div className="space-y-5">
              <div className="space-y-3">
                 <div className="flex justify-between text-xs font-black text-slate-500 uppercase tracking-widest">
                    <span>Jumlah Project / Bulan</span>
                    <span className="text-emerald-600 font-black">{simulator.projects} Unit</span>
                 </div>
                 <input type="range" min="1" max="20" className="w-full accent-emerald-600 h-2 bg-slate-100 rounded-lg cursor-pointer" value={simulator.projects} onChange={e => setSimulator(s => ({ ...s, projects: Number(e.target.value) }))} />
              </div>
              <div className="space-y-3">
                 <div className="flex justify-between text-xs font-black text-slate-500 uppercase tracking-widest">
                    <span>Avg Value / Project</span>
                    <span className="text-emerald-600 font-black">{formatRupiahCompact(simulator.value)}</span>
                 </div>
                 <input type="range" min="5000000" max="100000000" step="1000000" className="w-full accent-emerald-600 h-2 bg-slate-100 rounded-lg cursor-pointer" value={simulator.value} onChange={e => setSimulator(s => ({ ...s, value: Number(e.target.value) }))} />
              </div>
              <div className="space-y-3">
                 <div className="flex justify-between text-xs font-black text-slate-500 uppercase tracking-widest">
                    <span>Biaya Produksi (HPP)</span>
                    <span className="text-red-500 font-black">{simulator.material_pct + simulator.tenaga_pct}%</span>
                 </div>
                 <input type="range" min="30" max="90" className="w-full accent-red-500 h-2 bg-slate-100 rounded-lg cursor-pointer" value={simulator.material_pct + simulator.tenaga_pct} onChange={e => setSimulator(s => ({ ...s, material_pct: Number(e.target.value) - 25 }))} />
              </div>
           </div>

           <div className="mt-12 bg-slate-900 rounded-[36px] p-4 md:p-5 text-white space-y-4 shadow-[0_30px_60px_-15px_rgba(15,23,42,0.4)]">
              <p className="text-[10px] uppercase font-black text-emerald-400 tracking-[0.3em] ml-1">Live Projection Output</p>
              <div className="grid grid-cols-2 gap-5">
                <div><p className="text-[10px] text-slate-500 mb-1 font-black uppercase">Revenue / Bln</p><p className="text-lg md:text-xl font-black">{formatRupiahCompact(omzet)}</p></div>
                <div><p className="text-[10px] text-slate-500 mb-1 font-black uppercase">Gross Profit</p><p className="text-lg md:text-xl font-black">{formatRupiahCompact(profitKotor)}</p></div>
                <div className="col-span-2 border-t border-white/10 pt-6">
                  <p className="text-[10px] text-emerald-500 mb-1 font-black uppercase tracking-widest">Net Monthly Profit (Est)</p>
                  <p className="text-5xl font-black text-emerald-400 tracking-tighter">{formatRupiahCompact(profitBersih)}</p>
                  <p className="text-[11px] text-slate-500 mt-4 uppercase font-black tracking-widest">ROI: {((profitBersih * 12) / 500000000 * 100).toFixed(1)}% / Tahun</p>
                </div>
              </div>
           </div>
        </div>

        {/* Chart Card */}
        <div className="bg-white rounded-[40px] shadow-2xl shadow-slate-200/50 border border-slate-200 p-5 flex flex-col scroll-reveal">
           <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-3 uppercase tracking-tighter">
                <BarChart2 className="text-blue-600" /> Revenue Forecast
              </h3>
              <button className="p-3 bg-slate-50 rounded-2xl hover:bg-slate-100 transition-all text-slate-400"><MousePointer2 size={18} /></button>
           </div>
           <div className="flex-1 min-h-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                 <AreaChart data={dataProyeksi} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
                    <defs>
                      <linearGradient id="colorOmzet" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.4}/>
                        <stop offset="95%" stopColor="#3B82F6" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="bulan" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94a3b8', fontWeight: 800 }} />
                    <YAxis axisLine={false} tickLine={false} tickFormatter={v => `${v/1000000}jt`} tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 800 }} />
                    <Tooltip 
                      cursor={{ fill: '#f8fafc' }}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      formatter={(v: any) => [formatRupiah(Number(v))]} 
                      contentStyle={{ borderRadius: '24px', border: 'none', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }} 
                    />
                    <Area type="monotone" dataKey="omzet" stroke="#3B82F6" strokeWidth={5} fillOpacity={1} fill="url(#colorOmzet)" />
                    <Line type="monotone" dataKey="profit" stroke="#10B981" strokeWidth={4} dot={{ r: 6, fill: '#10B981', stroke: '#fff', strokeWidth: 3 }} />
                 </AreaChart>
              </ResponsiveContainer>
           </div>
           <div className="bg-blue-50 border border-blue-100 rounded-2xl p-6 mt-4 flex items-start gap-4">
              <ShieldAlert className="text-blue-600 shrink-0 mt-0.5" size={24} />
              <div className="space-y-1">
                <p className="text-xs font-black text-blue-900 uppercase">Strategic Insight</p>
                <p className="text-xs text-blue-800 font-medium leading-relaxed italic">
                  "Analisa historis menunjukkan tren kenaikan omzet 12% di akhir kuartal. Pastikan suplai material aman untuk 3 bulan ke depan."
                </p>
              </div>
           </div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────
// TAB 3: EVALUASI BISNIS
// ─────────────────────────────────────────
const EvaluasiBisnis: React.FC = () => {
  const dataHealth = [
    { subject: 'Profit', A: 70, fullMark: 100 },
    { subject: 'Cash', A: 85, fullMark: 100 },
    { subject: 'Growth', A: 55, fullMark: 100 },
    { subject: 'Efficiency', A: 60, fullMark: 100 },
    { subject: 'Equity', A: 80, fullMark: 100 },
    { subject: 'Liability', A: 90, fullMark: 100 },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Scorecard */}
        <div className="bg-white rounded-[44px] shadow-2xl shadow-slate-200/50 border border-slate-200 p-5 flex flex-col items-center">
           <h3 className="text-xl font-black text-slate-800 mb-6 flex items-center gap-3 uppercase tracking-tighter">
             <Activity className="text-red-500" /> Business Health
           </h3>
           <div className="relative mb-6 flex items-center justify-center">
              <div className="w-48 h-48 rounded-full border-[12px] border-slate-50 flex items-center justify-center">
                 <div className="text-center">
                    <p className="text-6xl font-black text-slate-900 leading-none">7.2</p>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-2">Score / 10</p>
                 </div>
              </div>
              <svg className="absolute w-52 h-52 rotate-[-90deg]">
                <circle cx="104" cy="104" r="92" fill="none" stroke="#10B981" strokeWidth="12" strokeDasharray="578" strokeDashoffset="162" strokeLinecap="round" className="opacity-20" />
              </svg>
           </div>
           
           <div className="w-full h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                 <RadarChart cx="50%" cy="50%" outerRadius="80%" data={dataHealth}>
                    <PolarGrid stroke="#f1f5f9" />
                    <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fontWeight: 900, fill: '#64748b' }} />
                    <Radar name="Status" dataKey="A" stroke="#10B981" strokeWidth={3} fill="#10B981" fillOpacity={0.3} />
                 </RadarChart>
              </ResponsiveContainer>
           </div>
        </div>

        {/* Realization */}
        <div className="xl:col-span-2 bg-white rounded-[44px] shadow-2xl shadow-slate-200/50 border border-slate-200 p-5 scroll-reveal">
           <div className="flex items-center justify-between mb-14">
              <h3 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-3 uppercase tracking-tighter">
                <Target className="text-emerald-500" /> Plan vs Realization
              </h3>
              <Badge variant="success">YTD 2024</Badge>
           </div>
           <div className="space-y-12">
              <div className="space-y-4">
                 <div className="flex justify-between items-end">
                    <div><p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">Total Revenue</p><p className="text-lg md:text-xl font-black text-slate-900">85.3% <span className="text-xs text-slate-300 ml-1">Tercapai</span></p></div>
                    <p className="text-xs font-black text-slate-400 uppercase">Target: 600 Jt</p>
                 </div>
                 <div className="h-4 bg-slate-50 rounded-full overflow-hidden border border-slate-100 p-1">
                    <div className="h-full bg-emerald-500 rounded-full shadow-lg shadow-emerald-500/20 transition-all duration-1000" style={{ width: '85.3%' }} />
                 </div>
              </div>
              <div className="space-y-4">
                 <div className="flex justify-between items-end">
                    <div><p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">Net Profit</p><p className="text-lg md:text-xl font-black text-slate-900">90.0% <span className="text-xs text-slate-300 ml-1">Tercapai</span></p></div>
                    <p className="text-xs font-black text-slate-400 uppercase">Target: 120 Jt</p>
                 </div>
                 <div className="h-4 bg-slate-50 rounded-full overflow-hidden border border-slate-100 p-1">
                    <div className="h-full bg-emerald-500 rounded-full shadow-lg shadow-emerald-500/20 transition-all duration-1000" style={{ width: '90%' }} />
                 </div>
              </div>
              <div className="space-y-4">
                 <div className="flex justify-between items-end">
                    <div><p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">Cost Efficiency</p><p className="text-lg md:text-xl font-black text-red-500">67.0% <span className="text-xs text-slate-300 ml-1">Warning</span></p></div>
                    <p className="text-xs font-black text-slate-400 uppercase">Limit: 60%</p>
                 </div>
                 <div className="h-4 bg-slate-50 rounded-full overflow-hidden border border-slate-100 p-1">
                    <div className="h-full bg-red-500 rounded-full shadow-lg shadow-red-500/20 transition-all duration-1000" style={{ width: '67%' }} />
                 </div>
              </div>
           </div>
           
           <div className="mt-16 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 md:p-5 rounded-[36px] bg-emerald-50 border border-emerald-100 group hover:scale-[1.02] transition-all">
                 <div className="flex items-center gap-3 mb-2">
                    <CheckCircle2 size={18} className="text-emerald-600" />
                    <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Liquiditas Aman</p>
                 </div>
                 <p className="text-sm font-bold text-emerald-900 leading-relaxed italic">"Cadangan kas bisnis Anda mencukupi untuk operasional selama 2.3 bulan kedepan."</p>
              </div>
              <div className="p-4 md:p-5 rounded-[36px] bg-slate-900 border border-slate-800 group hover:scale-[1.02] transition-all">
                 <div className="flex items-center gap-3 mb-2">
                    <Info size={18} className="text-blue-400" />
                    <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Potensi Scale-up</p>
                 </div>
                 <p className="text-sm font-bold text-slate-300 leading-relaxed italic">"Efisiensi profit yang stabil di 22% menunjukkan bisnis siap untuk ekspansi SDM."</p>
              </div>
           </div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────
// TAB 4: REKOMENDASI CERDAS (AI INSIGHTS)
// ─────────────────────────────────────────
const RekomendasiCerdas: React.FC = () => {
  const recommendations = [
    { 
      id: 1, 
      tipe: 'urgent', 
      title: 'HPP Melebihi Target', 
      desc: 'Biaya produksi kamu 67% dari omzet, padahal target kamu 60%. Selisih 7% ini setara Rp 35.840.000 yang hilang.', 
      action: 'Negosiasi supplier material & review produktivitas tenaga kerja.' 
    },
    { 
      id: 2, 
      tipe: 'warning', 
      title: 'Piutang Mengendap Lama', 
      desc: 'Ada 3 piutang total Rp 45.000.000 yang sudah lebih dari 30 hari belum terbayar.', 
      action: 'Segera hubungi Klien B (Project Kantor) yang menunggak 45 hari.' 
    },
    { 
      id: 3, 
      tipe: 'success', 
      title: 'Efisiensi Operasional Membaik', 
      desc: 'Biaya operasional kamu 6% lebih hemat dari anggaran. Pertahankan kebiasaan ini!', 
      action: 'Lanjutkan pengawasan ketat pada pos biaya utilitas.' 
    },
    { 
      id: 4, 
      tipe: 'info', 
      title: 'Bisnis Siap Scale Up', 
      desc: 'Dengan profit margin 22% dan kas sehat, bisnis kamu menunjukkan sinyal pertumbuhan yang kuat.', 
      action: 'Pertimbangkan untuk menambah 1 tim lapangan di kuartal depan.' 
    },
  ];

  return (
    <div className="space-y-4 animate-in fade-in duration-1000">
      <div className="bg-white rounded-[44px] shadow-2xl shadow-slate-200/50 border border-slate-200 overflow-hidden">
        <div className="p-5 md:p-6 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-3 uppercase tracking-tighter leading-none">
                <Lightbulb className="text-amber-500" /> Strategic Recommendations
              </h3>
              <p className="text-sm text-slate-400 font-medium mt-3">Smart insights generated from your current financial data patterns.</p>
            </div>
            <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center shadow-lg text-slate-300"><Activity size={24} /></div>
          </div>
        </div>
        <div className="p-5 md:p-6 space-y-4">
          {recommendations.map(r => (
            <div key={r.id} className={`p-4 md:p-5 rounded-[40px] border-2 flex items-start gap-4 group transition-all hover:translate-x-2
              ${r.tipe === 'urgent' ? 'border-red-100 bg-red-50/20' : 
                r.tipe === 'warning' ? 'border-amber-100 bg-amber-50/20' : 
                r.tipe === 'success' ? 'border-emerald-100 bg-emerald-50/20' : 
                'border-blue-100 bg-blue-50/20'}`}>
              <div className={`w-14 h-14 rounded-[22px] flex items-center justify-center flex-shrink-0 shadow-lg transition-transform group-hover:scale-110
                ${r.tipe === 'urgent' ? 'bg-red-500 text-white' : 
                  r.tipe === 'warning' ? 'bg-amber-500 text-white' : 
                  r.tipe === 'success' ? 'bg-emerald-500 text-white' : 
                  'bg-blue-500 text-white'}`}>
                {r.tipe === 'urgent' ? <ShieldAlert size={28} /> : 
                 r.tipe === 'warning' ? <Clock size={28} /> : 
                 r.tipe === 'success' ? <Trophy size={28} /> : 
                 <Lightbulb size={28} />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-2">
                  <h4 className="font-black text-slate-900 uppercase tracking-tight text-lg">{r.title}</h4>
                  <Badge variant={r.tipe === 'urgent' ? 'danger' : r.tipe === 'warning' ? 'warning' : r.tipe === 'success' ? 'success' : 'info'}>
                    {r.tipe.toUpperCase()}
                  </Badge>
                </div>
                <p className="text-base text-slate-600 mb-6 font-medium leading-relaxed">{r.desc}</p>
                <div className="p-5 bg-white/80 rounded-[28px] border border-white flex items-center justify-between shadow-sm group-hover:shadow-md transition-all">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600"><CheckCircle2 size={16} /></div>
                    <span className="text-xs font-black text-slate-700 uppercase tracking-wider">Action: {r.action}</span>
                  </div>
                  <button className="hidden sm:flex items-center gap-1.5 text-[10px] font-black uppercase text-blue-600 hover:text-blue-800 transition-colors">
                    Explore Analysis <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────
// MAIN ANALISA USAHA PAGE (PERFECTED)
// ─────────────────────────────────────────
const AnalisaUsaha: React.FC = () => {
  const { activePage } = useApp();
  const [activeTab, setActiveTab] = useState('business-plan');

  const tabs = [
    { id: 'business-plan', label: 'Business Plan', icon: ClipboardList },
    { id: 'proyeksi', label: 'Proyeksi', icon: TrendingUp },
    { id: 'evaluasi', label: 'Evaluasi', icon: Search },
    { id: 'rekomendasi', label: 'Rekomendasi', icon: Lightbulb },
    { id: 'benchmark', label: 'Benchmark', icon: BarChart2 },
    { id: 'arsip', label: 'Arsip Analisa', icon: Archive },
  ];

  const cn_util = (...classes: any[]) => classes.filter(Boolean).join(' ');

  return (
    <div className="space-y-4 pb-10">
      <div className="flex items-center justify-between flex-wrap gap-4 px-1 text-left">
        <div className="space-y-1">
          <h1 className="text-3xl font-black text-slate-900 uppercase tracking-tighter leading-none">Analisa Usaha</h1>
          <p className="text-slate-400 font-medium text-sm">Strategic Intelligence & Future Planning Center</p>
        </div>
        <div className="flex gap-3">
           <button className="flex items-center gap-3 px-6 py-4 border border-slate-200 text-slate-600 rounded-[22px] font-black text-xs uppercase tracking-widest hover:bg-white hover:shadow-lg transition-all">
             <Share2 size={16} /> Share Insights
           </button>
           <button
             onClick={() => window.dispatchEvent(new Event(OPEN_AGENT_EVENT))}
             className="flex items-center gap-3 px-6 py-4 bg-emerald-600 text-white rounded-[22px] font-black text-xs uppercase tracking-widest shadow-xl shadow-emerald-600/20 hover:bg-emerald-700 active:scale-95 transition-all"
           >
             <Zap size={18} /> Analisa dengan AI
           </button>
        </div>
      </div>

      {/* Navigation Tabs (Minimalist High-End) */}
      <div className="flex items-center gap-1.5 bg-slate-200/50 rounded-[28px] p-2 overflow-x-auto no-scrollbar scroll-smooth">
        {tabs.map(t => {
          const Icon = t.icon;
          const active = activePage === t.id || activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={cn_util(
                "flex items-center gap-3 px-5 py-3.5 rounded-[22px] text-xs font-black transition-all whitespace-nowrap uppercase tracking-widest",
                active ? "bg-white text-slate-900 shadow-xl shadow-slate-200" : "text-slate-500 hover:text-slate-700 hover:bg-white/50"
              )}
            >
              <Icon size={18} className={cn_util(active ? "text-emerald-500" : "text-slate-400")} /> {t.label}
            </button>
          );
        })}
      </div>

      <div className="min-h-[700px] animate-in fade-in duration-500">
        {activeTab === 'business-plan' && <BusinessPlan />}
        {activeTab === 'proyeksi' && <ProyeksiDashboard />}
        {activeTab === 'evaluasi' && <EvaluasiBisnis />}
        {activeTab === 'rekomendasi' && <RekomendasiCerdas />}
        
        {['benchmark', 'arsip'].includes(activeTab) && (
          <div className="bg-white rounded-[44px] p-24 text-center border border-slate-100 shadow-sm scroll-reveal">
             <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <BarChart2 className="text-slate-300" size={48} />
             </div>
             <h3 className="text-lg md:text-xl font-black text-slate-300 uppercase tracking-[0.2em]">Module Incoming</h3>
             <p className="text-slate-400 mt-4 max-w-md mx-auto font-medium">Tab {activeTab.toUpperCase()} sedang dalam tahap sinkronisasi data industri untuk memberikan benchmark yang lebih akurat.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default AnalisaUsaha;
