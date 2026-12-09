import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Banknote, Loader2, Plus } from 'lucide-react';
import {
  createPayable,
  loadPayablesByProject,
  recordPayablePayment,
  deletePayable,
} from '../../services/financeV2/payableService';
import { loadKasAccounts } from '../../services/financeV2/kasService';
import { loadCounterparties, type CounterpartyOption } from '../../services/financeV2/counterpartyService';
import CounterpartySelect from '../finance-v2/CounterpartySelect';
import { formatRupiah, parseMoneyInput } from '../../utils/projectUi';
import { showToast } from '../../store/uiStore';
import type { Payable, PayableCategory } from '../../types/financeV2';
import { PAYABLE_STATUS_LABEL } from '../../types/financeV2';

const statusClass: Record<string, string> = {
  open: 'bg-slate-100 text-slate-700',
  partial: 'bg-amber-100 text-amber-800',
  paid: 'bg-emerald-100 text-emerald-800',
  overdue: 'bg-rose-100 text-rose-800',
};

type Props = {
  projectId: string;
  projectName: string;
  orgId: string;
  userId: string;
  canManage: boolean;
  onUpdated?: () => void | Promise<void>;
};

/**
 * Hutang proyek — baca/tulis planner_payables (creditor_project_id).
 */
export default function ProjectPayablePanel({
  projectId, projectName, orgId, userId, canManage, onUpdated,
}: Props) {
  const [rows, setRows] = useState<Payable[]>([]);
  const [kasAccounts, setKasAccounts] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [payId, setPayId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payKasId, setPayKasId] = useState('');
  const [counterparties, setCounterparties] = useState<CounterpartyOption[]>([]);
  const [selectedParty, setSelectedParty] = useState<CounterpartyOption | null>(null);
  const [category, setCategory] = useState<PayableCategory>('dagang');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');

  const totalOutstanding = rows.reduce((s, r) => s + (r.amount - r.paid_amount), 0);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [pays, kas, parties] = await Promise.all([
        loadPayablesByProject(orgId, projectId),
        loadKasAccounts(orgId),
        loadCounterparties(orgId).catch(() => []),
      ]);
      setRows(pays);
      setKasAccounts(kas.map(k => ({ id: k.id, name: k.name })));
      setCounterparties(parties);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat hutang', 'error');
    } finally {
      setLoading(false);
    }
  }, [orgId, projectId]);

  useEffect(() => { void reload(); }, [reload]);

  const notifyUpdated = async () => {
    await onUpdated?.();
    await reload();
  };

  const handleCreate = async () => {
    const num = parseMoneyInput(amount);
    if (!selectedParty || !Number.isFinite(num) || num <= 0) {
      showToast('Pilih subjek dari dropdown dan isi nominal hutang', 'error');
      return;
    }
    try {
      await createPayable({
        orgId,
        creditorType: selectedParty.kind,
        creditorName: selectedParty.displayName,
        creditorProjectId: projectId,
        partyId: selectedParty.id,
        partyKind: selectedParty.kind,
        category,
        amount: num,
        dueDate: dueDate || undefined,
        createdBy: userId,
      });
      showToast('Hutang proyek dicatat', 'success');
      setFormOpen(false);
      setSelectedParty(null);
      setAmount('');
      setDueDate('');
      await notifyUpdated();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal mencatat hutang', 'error');
    }
  };

  const handlePay = async (pay: Payable) => {
    const num = parseMoneyInput(payAmount);
    if (!Number.isFinite(num) || num <= 0) {
      showToast('Nominal tidak valid', 'error');
      return;
    }
    try {
      await recordPayablePayment({
        orgId,
        payableId: pay.id,
        amount: num,
        kasAccountId: payKasId || undefined,
        createdBy: userId,
      });
      showToast('Pembayaran hutang dicatat', 'success');
      setPayId(null);
      setPayAmount('');
      await notifyUpdated();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal mencatat pembayaran', 'error');
    }
  };

  const handleDelete = async (pay: Payable) => {
    if (!window.confirm(`Hapus hutang ${pay.creditor_name}?`)) return;
    try {
      await deletePayable(pay.id);
      showToast('Hutang dihapus', 'success');
      await notifyUpdated();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal menghapus', 'error');
    }
  };

  if (loading && !rows.length) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-rose-600" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
        <div className="text-xs font-bold text-rose-700 uppercase mb-1">Total Hutang Proyek</div>
        <div className="text-2xl font-black text-rose-900">{formatRupiah(totalOutstanding)}</div>
        <div className="text-xs text-rose-600 mt-1">
          Kewajiban ke vendor / pihak lain untuk proyek {projectName}
        </div>
      </div>

      {canManage && (
        <button
          type="button"
          onClick={() => setFormOpen(v => !v)}
          className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold"
        >
          <Plus className="w-3.5 h-3.5" /> Catat Hutang
        </button>
      )}

      {formOpen && canManage && (
        <div className="bg-white border rounded-xl p-4 space-y-3">
          <h4 className="font-bold text-sm text-slate-800">Hutang Baru</h4>
          <CounterpartySelect
            orgId={orgId}
            options={counterparties}
            value={selectedParty?.id || ''}
            onChange={setSelectedParty}
            onExternalCreated={(created) => setCounterparties(prev => [...prev, created])}
            label="Subjek Kreditur"
          />
          <div className="grid sm:grid-cols-2 gap-2">
            <select
              value={category}
              onChange={e => setCategory(e.target.value as PayableCategory)}
              className="border rounded-lg px-3 py-2 text-sm"
            >
              <option value="dagang">Hutang Dagang</option>
              <option value="pajak">Hutang Pajak</option>
              <option value="lain">Hutang Lain</option>
            </select>
            <input
              type="text"
              inputMode="numeric"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="Nominal hutang * (contoh: 6.680.000)"
              className="border rounded-lg px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="flex-1 py-2 border rounded-lg text-sm">Batal</button>
            <button type="button" onClick={handleCreate} className="flex-1 py-2 bg-rose-600 text-white rounded-lg text-sm font-bold">Simpan</button>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 text-center py-6">Belum ada hutang untuk proyek ini.</p>
      ) : (
        <div className="space-y-2">
          {rows.map(pay => {
            const outstanding = pay.amount - pay.paid_amount;
            return (
              <div key={pay.id} className="bg-white border rounded-xl p-4">
                <div className="flex justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-900">{pay.creditor_name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {pay.category || 'dagang'}
                      {pay.due_date && ` · Jatuh tempo ${pay.due_date}`}
                    </div>
                    <span className={`inline-block mt-2 px-2 py-0.5 rounded-full text-[10px] font-bold ${statusClass[pay.status]}`}>
                      {PAYABLE_STATUS_LABEL[pay.status]}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-black text-slate-900">{formatRupiah(pay.amount)}</div>
                    <div className="text-xs text-slate-500">Sisa: {formatRupiah(outstanding)}</div>
                  </div>
                </div>

                {outstanding > 0 && canManage && (
                  payId === pay.id ? (
                    <div className="mt-3 flex flex-wrap gap-2 items-end border-t border-slate-50 pt-3">
                      <div className="flex-1 min-w-[8rem]">
                        <label className="text-[10px] text-slate-500 block mb-0.5">Nominal bayar</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={payAmount}
                          onChange={e => setPayAmount(e.target.value)}
                          placeholder="6.680.000"
                          className="w-full border rounded-lg px-3 py-2 text-sm"
                        />
                      </div>
                      <select
                        value={payKasId}
                        onChange={e => setPayKasId(e.target.value)}
                        className="border rounded-lg px-3 py-2 text-sm"
                      >
                        <option value="">Kas default</option>
                        {kasAccounts.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
                      </select>
                      <button type="button" onClick={() => handlePay(pay)} className="px-3 py-2 bg-rose-600 text-white rounded-lg text-sm font-bold">
                        Simpan
                      </button>
                      <button type="button" onClick={() => setPayId(null)} className="px-3 py-2 text-slate-500 text-sm">
                        Batal
                      </button>
                    </div>
                  ) : (
                    <div className="mt-3 flex gap-2 border-t border-slate-50 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setPayId(pay.id);
                          setPayAmount(outstanding.toLocaleString('id-ID'));
                        }}
                        className="flex items-center gap-1 text-xs font-bold text-rose-700 hover:bg-rose-50 px-2 py-1 rounded-lg"
                      >
                        <Banknote className="w-3.5 h-3.5" /> Bayar Hutang
                      </button>
                      {pay.paid_amount === 0 && (
                        <button type="button" onClick={() => handleDelete(pay)} className="text-xs font-bold text-rose-600 hover:bg-rose-50 px-2 py-1 rounded-lg">
                          Hapus
                        </button>
                      )}
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-slate-600 flex items-center gap-1">
        <ArrowUpRight className="w-3 h-3" />
        Hutang tercatat di keuangan bisnis dan terhubung ke proyek ini.
      </p>
    </div>
  );
}
