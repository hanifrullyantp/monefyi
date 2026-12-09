import { useState, useEffect } from 'react';
import { FolderOpen, Wallet, Users, ClipboardList, Lock } from 'lucide-react';
import { useTimeMachineStore } from '../../store/timeMachineStore';
import { formatRupiah } from '../../utils/projectUi';

type TimeMachineSection = 'proyek' | 'keuangan' | 'sdm' | 'daftar';

function resolveInitialSection(activeTab: string, pathname: string): TimeMachineSection {
  if (pathname.includes('finance') || activeTab === 'finance') return 'keuangan';
  if (activeTab === 'hr' || activeTab === 'attendance' || activeTab === 'payroll') return 'sdm';
  if (activeTab === 'todos') return 'daftar';
  return 'proyek';
}

export default function TimeMachineReadOnlyView({
  activeTab,
  pathname,
}: {
  activeTab: string;
  pathname: string;
}) {
  const { tables, displayTimestampLabel, setShowDiffModal } = useTimeMachineStore();
  const [section, setSection] = useState<TimeMachineSection>(() =>
    resolveInitialSection(activeTab, pathname),
  );

  useEffect(() => {
    setSection(resolveInitialSection(activeTab, pathname));
  }, [activeTab, pathname]);

  const projects = tables.planner_projects ?? [];
  const journals = tables.planner_journal_entries ?? [];
  const realizations = tables.planner_cost_realizations ?? [];
  const incomes = tables.planner_project_incomes ?? [];
  const receivables = tables.planner_receivables ?? [];
  const payables = tables.planner_payables ?? [];
  const members = tables.planner_org_members ?? [];
  const attendance = tables.planner_attendance_records ?? [];
  const payroll = tables.planner_payroll_entries ?? [];
  const todos = tables.planner_todos ?? [];
  const workItems = tables.planner_work_items ?? [];
  const estimations = tables.planner_estimations ?? [];

  const totalBudget = projects.reduce((s, p) => s + Number(p.total_budget || 0), 0);
  const totalSpent = projects.reduce((s, p) => s + Number(p.total_spent || 0), 0);
  const totalInflow = incomes.reduce((s, x) => s + Number(x.amount || 0), 0);
  const totalOutflow = realizations.reduce((s, x) => s + Number(x.total_amount || 0), 0);

  const disabledReason = 'Nonaktif di mode lihat saja — tidak ada perubahan yang disimpan ke produksi';

  const sections: Array<{ id: TimeMachineSection; label: string; icon: typeof FolderOpen }> = [
    { id: 'proyek', label: 'Proyek', icon: FolderOpen },
    { id: 'keuangan', label: 'Keuangan', icon: Wallet },
    { id: 'sdm', label: 'SDM', icon: Users },
    { id: 'daftar', label: 'Daftar & Penawaran', icon: ClipboardList },
  ];

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-5 text-[#0F172A]">
      <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#0F172A]">
            Data per {displayTimestampLabel}
          </h1>
          <p className="text-xs text-[#5B6B7A]">
            Seluruh angka berasal langsung dari snapshot terverifikasi. Semua tombol ubah/hapus dinonaktifkan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled
            title={disabledReason}
            aria-disabled="true"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed"
          >
            <Lock className="w-3.5 h-3.5" />
            Tambah / Ubah Data (Nonaktif)
          </button>
          <button
            type="button"
            onClick={() => setShowDiffModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
          >
            Bandingkan dengan sekarang
          </button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSection(s.id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-bold border transition-colors ${
              section === s.id
                ? 'bg-[#059669] text-white border-[#059669]'
                : 'bg-white text-[#5B6B7A] border-[#E5EAE8] hover:bg-slate-50'
            }`}
          >
            <s.icon className="w-4 h-4" />
            {s.label}
          </button>
        ))}
      </div>

      {section === 'proyek' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Jumlah Proyek</div>
              <div className="text-2xl font-bold">{projects.length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Total Anggaran Proyek</div>
              <div className="text-2xl font-bold">{formatRupiah(totalBudget)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Total Terpakai</div>
              <div className="text-2xl font-bold">{formatRupiah(totalSpent)}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5EAE8] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5EAE8] flex items-center justify-between">
              <h2 className="font-bold text-sm">Daftar Proyek ({projects.length})</h2>
              <button
                type="button"
                disabled
                title={disabledReason}
                className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed"
              >
                + Proyek Baru (Nonaktif)
              </button>
            </div>
            {projects.length === 0 ? (
              <p className="p-4 text-sm text-[#5B6B7A]">Belum ada data proyek pada waktu ini.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F4F7F5] text-[#5B6B7A] text-xs uppercase text-left">
                    <tr>
                      <th className="p-3">Nama Proyek</th>
                      <th className="p-3">Klien</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Anggaran</th>
                      <th className="p-3 text-right">Terpakai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {projects.map((p, idx) => (
                      <tr key={String(p.id || idx)}>
                        <td className="p-3 font-medium">{String(p.name || '-')}</td>
                        <td className="p-3 text-slate-600">{String(p.client_name || '-')}</td>
                        <td className="p-3">{String(p.status || '-')}</td>
                        <td className="p-3 text-right">{formatRupiah(Number(p.total_budget || 0))}</td>
                        <td className="p-3 text-right">{formatRupiah(Number(p.total_spent || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'keuangan' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Jurnal Tercatat</div>
              <div className="text-2xl font-bold">{journals.length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Pemasukan Proyek</div>
              <div className="text-2xl font-bold text-emerald-700">{formatRupiah(totalInflow)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Realisasi Biaya</div>
              <div className="text-2xl font-bold text-rose-700">{formatRupiah(totalOutflow)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Piutang / Hutang</div>
              <div className="text-xl font-bold">
                {receivables.length} / {payables.length}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5EAE8] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5EAE8] flex items-center justify-between">
              <h2 className="font-bold text-sm">Transaksi & Jurnal ({journals.length})</h2>
              <button
                type="button"
                disabled
                title={disabledReason}
                className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed"
              >
                + Catat Transaksi (Nonaktif)
              </button>
            </div>
            {journals.length === 0 ? (
              <p className="p-4 text-sm text-[#5B6B7A]">Belum ada transaksi pada waktu ini.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F4F7F5] text-[#5B6B7A] text-xs uppercase text-left">
                    <tr>
                      <th className="p-3">Tanggal</th>
                      <th className="p-3">Keterangan</th>
                      <th className="p-3 text-right">Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {journals.slice(0, 50).map((j, idx) => (
                      <tr key={String(j.id || idx)}>
                        <td className="p-3 text-slate-600">{String(j.entry_date || '-')}</td>
                        <td className="p-3 font-medium">{String(j.description || '-')}</td>
                        <td className="p-3 text-right font-semibold">{formatRupiah(Number(j.total_amount || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'sdm' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Anggota Tim</div>
              <div className="text-2xl font-bold">{members.length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Catatan Kehadiran</div>
              <div className="text-2xl font-bold">{attendance.length}</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4">
              <div className="text-xs text-[#5B6B7A]">Catatan Penggajian</div>
              <div className="text-2xl font-bold">{payroll.length}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E5EAE8] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5EAE8] flex items-center justify-between">
              <h2 className="font-bold text-sm">Anggota Organisasi ({members.length})</h2>
              <button
                type="button"
                disabled
                title={disabledReason}
                className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed"
              >
                + Undang Anggota (Nonaktif)
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F4F7F5] text-[#5B6B7A] text-xs uppercase text-left">
                  <tr>
                    <th className="p-3">Jabatan</th>
                    <th className="p-3">Peran</th>
                    <th className="p-3">Rekening</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m, idx) => (
                    <tr key={String(m.id || idx)}>
                      <td className="p-3 font-medium">{String(m.position || '-')}</td>
                      <td className="p-3">{String(m.role || '-')}</td>
                      <td className="p-3 text-slate-500">{String(m.bank_account || '[DIREDAKSI]')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {section === 'daftar' && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 space-y-2">
            <h2 className="font-bold text-sm">Tugas & Item Pekerjaan ({todos.length + workItems.length})</h2>
            {todos.length === 0 && workItems.length === 0 ? (
              <p className="text-sm text-[#5B6B7A]">Belum ada daftar tugas pada waktu ini.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {todos.slice(0, 20).map((t, i) => (
                  <li key={String(t.id || i)} className="flex justify-between border-b border-slate-100 pb-1">
                    <span>{String(t.title || '-')}</span>
                    <span className="text-xs text-slate-500">{String(t.status || '-')}</span>
                  </li>
                ))}
                {workItems.slice(0, 20).map((w, i) => (
                  <li key={String(w.id || i)} className="flex justify-between border-b border-slate-100 pb-1">
                    <span>{String(w.name || '-')}</span>
                    <span className="text-xs text-slate-500">{String(w.status || '-')}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-4 space-y-2">
            <h2 className="font-bold text-sm">Penawaran / Estimasi ({estimations.length})</h2>
            {estimations.length === 0 ? (
              <p className="text-sm text-[#5B6B7A]">Belum ada penawaran pada waktu ini.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {estimations.slice(0, 20).map((e, i) => (
                  <li key={String(e.id || i)} className="flex justify-between border-b border-slate-100 pb-1">
                    <span>{String(e.title || e.code || '-')}</span>
                    <span className="font-semibold">{formatRupiah(Number(e.total_selling_price || 0))}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
