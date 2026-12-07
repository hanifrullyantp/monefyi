import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Receipt, ShieldCheck, X } from 'lucide-react';
import type { ProjectItem } from '../../lib/dashboard/futuristicAdapter';
import { formatHonestIdr } from '../../lib/dashboard/honestNumberFormat';

export interface QuickExpenseSubmission {
  id: string;
  itemName: string;
  amountRp: number;
  projectId: string | null;
  projectName: string;
  createdAtIso: string;
}

interface QuickExpenseModalProps {
  open: boolean;
  projects: ProjectItem[];
  onClose: () => void;
  onSubmitExpense: (entry: QuickExpenseSubmission) => void;
  onOpenFinanceModule?: () => void;
}

const SOFT_LARGE_EXPENSE_RP = 50_000_000;

export function QuickExpenseModal({
  open,
  projects,
  onClose,
  onSubmitExpense,
  onOpenFinanceModule,
}: QuickExpenseModalProps) {
  const [itemName, setItemName] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [projectId, setProjectId] = useState<string>(projects[0]?.id ?? 'umum');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const numericAmount = useMemo(() => {
    const digits = amountInput.replace(/[^0-9]/g, '');
    return digits ? Number(digits) : 0;
  }, [amountInput]);

  const selectedProjectName = useMemo(() => {
    if (!projectId || projectId === 'umum') return 'Kantor / Umum (Non-proyek)';
    return projects.find((p) => p.id === projectId)?.name ?? 'Proyek dipilih';
  }, [projectId, projects]);

  const softWarnings = useMemo(() => {
    const warns: string[] = [];
    if (numericAmount > SOFT_LARGE_EXPENSE_RP) {
      warns.push(
        `Nominal ${formatHonestIdr(numericAmount, { exact: true })} cukup besar (di atas Rp 50 jt). Pastikan nol tidak berlebih.`,
      );
    }
    if (projectId === 'umum' && projects.length > 0) {
      warns.push(
        'Belanja dicatat sebagai biaya umum kantor. Jika ini bahan proyek tertentu, pilih nama proyeknya di atas.',
      );
    }
    return warns;
  }, [numericAmount, projectId, projects.length]);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = itemName.trim();
    if (!cleanName) {
      setErrorMsg('Tuliskan nama barang atau belanjaan terlebih dahulu.');
      return;
    }
    if (numericAmount <= 0) {
      setErrorMsg('Masukkan jumlah rupiah lebih dari Rp 0.');
      return;
    }
    setErrorMsg(null);
    onSubmitExpense({
      id: `quick-exp-${Date.now()}`,
      itemName: cleanName,
      amountRp: numericAmount,
      projectId: projectId === 'umum' ? null : projectId,
      projectName: selectedProjectName,
      createdAtIso: new Date().toISOString(),
    });
    setItemName('');
    setAmountInput('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-expense-title"
      data-testid="quick-expense-modal"
    >
      <div className="panel w-full max-w-lg rounded-2xl border border-line bg-panel p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald/35 bg-emerald/15 text-emerald">
              <Receipt size={20} />
            </span>
            <div>
              <h2 id="quick-expense-title" className="text-[18px] font-bold text-bone">
                Catat Belanja Cepat
              </h2>
              <p className="text-[14px] text-mist">
                1 layar selesai · Bisa dibatalkan kapan saja
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela catat belanja"
            className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-[var(--lift)] text-mist hover:text-bone"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="quick-expense-item"
              className="block text-[14px] font-semibold text-bone"
            >
              Belanja apa?
            </label>
            <input
              id="quick-expense-item"
              data-testid="quick-expense-item-input"
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Contoh: Engsel pintu 20 pcs / Semen 5 sak"
              className="w-full rounded-xl border border-line bg-[var(--field)] px-3.5 py-2.5 text-[15px] text-bone placeholder:text-muted outline-none focus:border-emerald"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="quick-expense-amount"
              className="block text-[14px] font-semibold text-bone"
            >
              Berapa rupiah?
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-mist">
                Rp
              </span>
              <input
                id="quick-expense-amount"
                data-testid="quick-expense-amount-input"
                type="text"
                inputMode="numeric"
                value={
                  numericAmount > 0 ? numericAmount.toLocaleString('id-ID') : amountInput
                }
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="50.000"
                className="w-full rounded-xl border border-line bg-[var(--field)] pl-11 pr-3.5 py-2.5 text-[15px] font-semibold text-bone placeholder:text-muted outline-none focus:border-emerald tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="quick-expense-project"
              className="block text-[14px] font-semibold text-bone"
            >
              Untuk proyek mana?
            </label>
            <select
              id="quick-expense-project"
              data-testid="quick-expense-project-select"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-xl border border-line bg-[var(--field)] px-3.5 py-2.5 text-[15px] text-bone outline-none focus:border-emerald"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.isActive ? 'Sedang berjalan' : p.rawStatus || 'Arsip'})
                </option>
              ))}
              <option value="umum">Kantor / Umum (Tidak terkait proyek)</option>
            </select>
          </div>

          {softWarnings.length > 0 && (
            <div className="rounded-xl border border-amber/35 bg-amber/[0.08] p-3 space-y-1">
              {softWarnings.map((w, idx) => (
                <p key={idx} className="flex items-start gap-2 text-[14px] text-amber">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose/40 bg-rose/10 px-3.5 py-2.5 text-[14px] font-medium text-rose"
            >
              {errorMsg}
            </div>
          )}

          {/* Pratinjau keamanan */}
          <div className="rounded-xl border border-emerald/30 bg-emerald/[0.06] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-emerald">
                <ShieldCheck size={16} /> Yang akan terjadi
              </span>
              <span className="rounded-full border border-emerald/40 bg-emerald/15 px-2.5 py-0.5 text-[12px] font-semibold text-emerald">
                Aman
              </span>
            </div>
            <p className="text-[14px] leading-relaxed text-bone">
              Menyimpan catatan belanja{' '}
              <strong>{itemName.trim() || '(isi nama barang)'}</strong> senilai{' '}
              <strong>{formatHonestIdr(numericAmount, { exact: true })}</strong> untuk{' '}
              <strong>{selectedProjectName}</strong>. Tidak mengirim pesan ke siapa pun
              dan bisa dibatalkan lewat riwayat aktivitas.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {onOpenFinanceModule && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFinanceModule();
                }}
                className="text-[14px] font-medium text-sky hover:underline"
              >
                Butuh unggah foto nota? Buka Keuangan
              </button>
            )}
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-line bg-[var(--lift)] px-4 py-2.5 text-[14px] font-semibold text-mist hover:text-bone"
              >
                Batal
              </button>
              <button
                type="submit"
                data-testid="quick-expense-submit-btn"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald px-4 py-2.5 text-[14px] font-semibold text-on-accent hover:bg-[#34d399]"
              >
                <CheckCircle2 size={16} />
                Simpan Catatan Belanja
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
