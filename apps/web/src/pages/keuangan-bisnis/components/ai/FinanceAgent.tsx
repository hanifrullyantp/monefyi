import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Bot, Send, X, Sparkles, AlertTriangle, CheckCircle2,
  Loader2, ArrowUpRight, ShieldCheck, Trash2, Wand2
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  runAgent, buildInsights, type AgentSnapshot, type AgentReply, type AgentCommand
} from '../../lib/financeAgent';
import { formatRupiah } from '../../utils/format';
import { cn } from '../../utils/cn';

interface Message {
  id: string;
  role: 'agent' | 'user';
  reply?: AgentReply;
  text?: string;
  pending?: AgentCommand;
  done?: boolean;
  cancelled?: boolean;
}

const uid = () => Math.random().toString(36).slice(2);

const toneClass = {
  success: 'text-emerald-600',
  danger: 'text-red-600',
  warning: 'text-amber-600',
  info: 'text-slate-500',
} as const;

export const OPEN_AGENT_EVENT = 'froyek:open-agent';

export const FinanceAgent: React.FC = () => {
  const app = useApp();
  const {
    kasAkun, categories, project, posBiaya,
    addKasTransaksi, addPosBiaya, realisasiPosBiaya, addPiutang, addHutangDagang,
    totalKasBisnis, totalKasProject, totalPiutang, totalStok, totalProperti,
    totalPraBayar, totalHutangDagang, totalHutangPajak, totalHutangLainnya,
    totalModalInvestor, totalLabaDitahan, setActivePage, addToast, labaBerjalan, dataSource, businessName,
  } = app;

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const openHandler = () => setOpen(true);
    window.addEventListener(OPEN_AGENT_EVENT, openHandler);
    return () => window.removeEventListener(OPEN_AGENT_EVENT, openHandler);
  }, []);

  // ── Snapshot of live app data (agent's single source of truth) ──
  const snapshot = useMemo<AgentSnapshot>(() => {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const monthKeys = Array.from(new Set(posBiaya.map(p => p.bulan))).sort();
    const activeMonth = dataSource === 'database' ? currentMonth : (monthKeys[monthKeys.length - 1] ?? currentMonth);
    const budget = posBiaya.filter(p => p.bulan === activeMonth);
    const omzet = project.filter(p => p.status !== 'hold').reduce((s, p) => s + p.nilai_kontrak, 0);
    const hpp = project.reduce((s, p) => s + p.hpp_realisasi, 0);
    const ops = budget.reduce((s, p) => s + p.realisasi, 0);
    const totalKas = totalKasBisnis + totalKasProject;
    const totalAset = totalKas + totalPiutang + totalStok + totalProperti + totalPraBayar;
    const totalKewajiban = totalHutangDagang + totalHutangPajak + totalHutangLainnya;

    return {
      businessName,
      today: new Date().toISOString().slice(0, 10),
      kas: kasAkun.filter(k => k.is_active).map(k => ({ id: k.id, nama: k.nama_akun, jenis: k.jenis, saldo: k.saldo })),
      totalKas, kasBisnis: totalKasBisnis, kasProject: totalKasProject,
      piutang: app.piutang.map(p => ({ id: p.id, nama: p.nama_peminjam, jumlah: p.jumlah, jatuhTempo: p.tanggal_jatuh_tempo, status: p.status })),
      hutang: [
        ...app.hutangDagang.map(h => ({ id: h.id, nama: h.nama_kreditur, jumlah: h.jumlah, jatuhTempo: h.jatuh_tempo, status: h.status === 'lunas' ? 'lunas' : 'belum_lunas' })),
        ...app.hutangLainnya.filter(h => h.status === 'aktif').map(h => ({ id: h.id, nama: h.nama_pemberi_pinjaman, jumlah: h.sisa_hutang, jatuhTempo: h.jatuh_tempo, status: 'belum_lunas' })),
      ],
      stok: app.stok.map(s => ({ id: s.id, nama: s.nama_bahan, jumlah: s.jumlah, satuan: s.satuan, minimum: s.stok_minimum, nilai: s.total_nilai })),
      propertiNilai: totalProperti,
      budget: budget.map(p => ({ id: p.id, nama: p.nama, anggaran: p.anggaran, realisasi: p.realisasi })),
      projectAktif: project.map(p => ({ id: p.id, nama: p.nama, status: p.status, kontrak: p.nilai_kontrak, hpp: p.hpp_realisasi })),
      projects: project.map(p => ({ id: p.id, nama: p.nama })),
      labaBersih: dataSource === 'database' ? labaBerjalan : omzet - hpp - ops,
      omzet, hpp, opsBulanIni: ops,
      totalAset, totalKewajiban,
      totalModal: totalModalInvestor + totalLabaDitahan,
      modalInvestor: totalModalInvestor,
      labaDitahan: totalLabaDitahan,
      pajakBelum: totalHutangPajak,
      categories: categories.map(c => ({ id: c.id, nama: c.nama, jenis: c.jenis })),
    };
  }, [app.piutang, app.hutangDagang, app.hutangLainnya, app.stok, kasAkun, project, posBiaya,
      categories, totalKasBisnis, totalKasProject, totalPiutang, totalStok, totalProperti, totalPraBayar,
      totalHutangDagang, totalHutangPajak, totalHutangLainnya, totalModalInvestor, totalLabaDitahan,
      dataSource, labaBerjalan, businessName]);

  const insights = useMemo(() => buildInsights(snapshot), [snapshot]);
  const critical = insights.filter(i => i.tone === 'danger').length;

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([{
        id: uid(), role: 'agent',
        reply: {
          text: 'Selamat datang. Saya memantau data keuangan Anda secara real-time dan siap mengeksekusi perintah dengan konfirmasi.',
          insights,
          suggestions: ['ringkasan', 'analisa keuangan', 'catat pengeluaran 500rb listrik dari kas utama', 'budget'],
        },
      }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  function push(m: Omit<Message, 'id'>) {
    setMessages(prev => [...prev, { ...m, id: uid() }]);
  }

  function send(text: string) {
    const value = text.trim();
    if (!value) return;
    push({ role: 'user', text: value });
    setInput('');
    setThinking(true);
    setTimeout(() => {
      const reply = runAgent(value, snapshot);
      // navigation shortcut
      if (reply.command && (reply.command.payload as any).navigate) {
        setActivePage((reply.command.payload as any).navigate);
        setThinking(false);
        push({ role: 'agent', reply: { text: reply.text }, done: true });
        return;
      }
      setThinking(false);
      push({ role: 'agent', reply, pending: reply.command, done: !reply.command });
    }, 420);
  }

  async function execute(msgId: string) {
    const msg = messages.find(m => m.id === msgId);
    if (!msg?.pending) return;
    const { type, payload } = msg.pending;
    try {
      let ok = true;
      if (type === 'create_transaction') {
        if (!payload.kasId) throw new Error('Akun kas tidak ditemukan. Sebutkan nama kas.');
        ok = await addKasTransaksi({
          kas_id: payload.kasId,
          jenis: payload.jenis,
          jumlah: payload.amount,
          kategori: payload.kategori,
          kategori_id: payload.kategoriId,
          deskripsi: payload.deskripsi,
          tanggal: payload.tanggal,
        });
      }
      if (type === 'create_budget') {
        ok = await addPosBiaya({ nama: payload.nama, icon: '💼', anggaran: payload.anggaran, realisasi: 0, bulan: payload.bulan });
      }
      if (type === 'realize_budget') {
        if (!payload.kasId) throw new Error('Akun kas tidak ditemukan.');
        ok = await realisasiPosBiaya(payload.posId, payload.amount, payload.kasId, payload.tanggal, payload.catatan);
      }
      if (type === 'create_receivable') {
        ok = await addPiutang({
          nama_peminjam: payload.nama, jenis: 'instansi', jumlah: payload.amount,
          tanggal_pinjam: payload.tanggal, tanggal_jatuh_tempo: payload.jatuhTempo,
          status: 'belum_lunas', catatan: 'Dibuat oleh Froyek Agent',
        });
      }
      if (type === 'create_payable') {
        ok = await addHutangDagang({
          nama_kreditur: payload.nama, jumlah: payload.amount, tanggal_hutang: payload.tanggal,
          jatuh_tempo: payload.jatuhTempo, status: 'belum_lunas', catatan: 'Dibuat oleh Froyek Agent',
        });
      }
      if (ok) {
        setMessages(prev => prev.map(m => m.id === msgId ? { ...m, pending: undefined, done: true } : m));
        if (type === 'create_transaction') {
          addToast('success', `Agent mencatat ${payload.jenis === 'masuk' ? 'pemasukan' : 'pengeluaran'} ${formatRupiah(payload.amount)}`);
        }
      }
    } catch (err: any) {
      addToast('error', err?.message ?? 'Agent gagal menjalankan aksi');
    }
  }

  function cancel(msgId: string) {
    setMessages(prev => prev.map(m => m.id === msgId ? { ...m, pending: undefined, cancelled: true, done: true } : m));
  }

  function reset() {
    setMessages([]);
    setOpen(false);
  }

  return (
    <>
      {/* Floating launcher */}
      <button
        onClick={() => setOpen(o => !o)}
        className={cn(
          'fixed z-[80] flex items-center gap-2 rounded-full shadow-2xl transition-all no-print',
          'bottom-20 md:bottom-5 right-3 md:right-5 px-3.5 py-2.5',
          open ? 'bg-slate-900 text-white' : 'bg-emerald-600 text-white hover:bg-emerald-700'
        )}
        title="Froyek AI Finance Agent"
      >
        <span className="relative">
          <Bot size={18} />
          {critical > 0 && !open && (
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white" />
          )}
        </span>
        <span className="text-[10px] font-black uppercase tracking-widest hidden sm:inline">Froyek AI</span>
        {critical > 0 && !open && (
          <span className="bg-red-500 text-white text-[9px] font-black rounded-full px-1.5 py-0.5">{critical}</span>
        )}
      </button>

      {/* Panel */}
      {open && (
        <div className="fixed z-[85] no-print right-0 left-0 bottom-0 md:left-auto md:right-5 md:bottom-20 md:w-[380px] px-2 md:px-0">
          <div className="bg-white rounded-t-2xl md:rounded-2xl border border-slate-200 shadow-2xl flex flex-col h-[72vh] md:h-[540px] overflow-hidden">
            {/* Header */}
            <div className="bg-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-500 flex items-center justify-center">
                  <Sparkles size={14} />
                </div>
                <div>
                  <p className="text-[11px] font-black leading-none">Froyek AI Agent</p>
                  <p className="text-[9px] text-emerald-300 mt-0.5 flex items-center gap-1">
                    <span className="w-1 h-1 rounded-full bg-emerald-400 animate-pulse" /> {snapshot.kas.length} akun · {snapshot.projects.length} proyek · live
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={reset} title="Reset percakapan" className="p-1.5 rounded-md hover:bg-white/10 text-slate-400"><Trash2 size={13} /></button>
                <button onClick={() => setOpen(false)} className="p-1.5 rounded-md hover:bg-white/10 text-slate-300"><X size={14} /></button>
              </div>
            </div>

            {/* Proactive strip */}
            <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/60 flex items-center gap-2">
              <ShieldCheck size={12} className={critical ? 'text-red-500' : 'text-emerald-500'} />
              <p className="text-[10px] font-semibold text-slate-600 truncate">
                {critical > 0 ? `${critical} isu keuangan perlu perhatian` : 'Tidak ada anomali data keuangan'}
              </p>
              <button onClick={() => send('analisa keuangan')} className="ml-auto text-[9px] font-black uppercase tracking-wider text-emerald-700 hover:underline shrink-0">Audit</button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50/30">
              {messages.map(m => (
                <div key={m.id} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[92%] rounded-xl px-3 py-2 text-[11px] leading-relaxed',
                    m.role === 'user' ? 'bg-emerald-600 text-white rounded-br-sm' : 'bg-white border border-slate-200 text-slate-700 rounded-bl-sm shadow-sm')}>
                    {m.role === 'user' ? m.text : (
                      <>
                        <p className="font-medium whitespace-pre-line">{m.reply?.text}</p>

                        {m.reply?.lines && m.reply.lines.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {m.reply.lines.map((l, i) => (
                              <div key={i} className="flex items-start justify-between gap-2 py-1 border-t border-slate-100 first:border-0">
                                <div className="min-w-0">
                                  <p className="text-[10px] text-slate-500 truncate">{l.label}</p>
                                  {l.hint && <p className="text-[9px] text-slate-400">{l.hint}</p>}
                                </div>
                                <p className={cn('text-[10.5px] font-black text-right shrink-0', toneClass[l.tone ?? 'info'])}>{l.value}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {m.reply?.insights && m.reply.insights.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {m.reply.insights.map((ins, i) => (
                              <div key={i} className={cn('flex items-start gap-1.5 rounded-lg px-2 py-1.5',
                                ins.tone === 'danger' ? 'bg-red-50' : ins.tone === 'warning' ? 'bg-amber-50' :
                                ins.tone === 'success' ? 'bg-emerald-50' : 'bg-slate-50')}>
                                {ins.tone === 'success'
                                  ? <CheckCircle2 size={11} className="text-emerald-500 mt-0.5 shrink-0" />
                                  : <AlertTriangle size={11} className={cn('mt-0.5 shrink-0', ins.tone === 'danger' ? 'text-red-500' : ins.tone === 'warning' ? 'text-amber-500' : 'text-slate-400')} />}
                                <p className="text-[10px] leading-relaxed text-slate-600">{ins.text}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {m.reply?.suggestions && !m.pending && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {m.reply.suggestions.map(sg => (
                              <button key={sg} onClick={() => send(sg)}
                                className="text-[9px] font-bold px-1.5 py-1 rounded-md bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 transition-colors">
                                {sg}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Confirmation */}
                        {m.pending && (
                          <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2">
                            <p className="text-[9px] font-black uppercase tracking-wider text-emerald-700 mb-1">Butuh konfirmasi</p>
                            <p className="text-[10.5px] font-semibold text-emerald-900">{m.pending.summary}</p>
                            <p className="text-[9px] text-emerald-700/80 mt-0.5">Data akan ditulis ke aplikasi dan langsung memperbarui neraca.</p>
                            <div className="flex gap-1.5 mt-2">
                              <button onClick={() => execute(m.id)} className="flex-1 py-1.5 rounded-md bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wide hover:bg-emerald-700">Jalankan</button>
                              <button onClick={() => cancel(m.id)} className="px-2.5 py-1.5 rounded-md bg-white border border-slate-200 text-slate-500 text-[10px] font-bold">Batal</button>
                            </div>
                          </div>
                        )}

                        {m.done && m.role === 'agent' && !m.reply?.suggestions && (
                          <div className="mt-1.5 flex items-center gap-1 text-[9px] text-emerald-600 font-bold">
                            <CheckCircle2 size={10} /> Tersimpan & data diperbarui
                          </div>
                        )}
                        {m.cancelled && (
                          <p className="mt-1 text-[9px] text-slate-400 italic">Dibatalkan.</p>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
              {thinking && (
                <div className="flex justify-start">
                  <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center gap-2 text-[10px] text-slate-400">
                    <Loader2 size={11} className="animate-spin" /> Menganalisa data keuangan…
                  </div>
                </div>
              )}
            </div>

            {/* Composer */}
            <div className="p-2.5 border-t border-slate-100 bg-white shrink-0">
              <form onSubmit={e => { e.preventDefault(); send(input); }} className="flex items-end gap-1.5">
                <div className="flex-1 relative">
                  <input
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    placeholder="Tanya, analisa, atau catat: 'keluar 250rb bensin dari kas utama'"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-2 py-2 text-[11px] outline-none focus:ring-2 focus:ring-emerald-500/20 focus:bg-white"
                  />
                </div>
                <button type="submit" disabled={!input.trim()}
                  className="p-2 rounded-lg bg-emerald-600 text-white disabled:opacity-40 hover:bg-emerald-700 transition-colors">
                  <Send size={13} />
                </button>
              </form>
              <div className="flex items-center justify-between mt-1.5">
                <p className="text-[8.5px] text-slate-400 flex items-center gap-1">
                  <Wand2 size={9} /> Agent menulis hanya setelah konfirmasi Anda
                </p>
                <button onClick={() => send('bantuan')} className="text-[8.5px] font-bold text-slate-400 hover:text-emerald-600 flex items-center gap-0.5">
                  Perintah <ArrowUpRight size={9} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
