import { useCallback, useState } from 'react';
import {
  Wallet, CreditCard, TrendingUp, Receipt, FileCheck, Info, Lock, Unlock,
  Plus, ArrowLeftRight, FileText, Activity, BarChart3,
} from 'lucide-react';
import type { ProjectCashMutationRow } from '../../../services/financeV2/projectCashLedgerService';
import { reopenProjectCashAtomic } from '../../../services/financeV2/projectCashLedgerService';
import type { NormalizedProjectView } from '../../../lib/migration/project-normalize';
import type { BalanceCheckResult } from '../../../lib/migration/balance-sheet';
import type { Project } from '../../../store/appStore';
import { formatRupiah } from '../../../utils/projectUi';
import StatCard from '../../sandbox-ui/StatCard';
import NeracaGrid from '../../sandbox-ui/NeracaGrid';
import TransactionList from '../../sandbox-ui/TransactionList';
import BottomActionBar from '../../sandbox-ui/BottomActionBar';
import ProgressBarLg from '../../sandbox-ui/ProgressBarLg';
import CardPopup from '../../migration/CardPopup';
import ProjectTransactionModals, { type ModalKind } from './ProjectTransactionModals';
import ProjectCloseFinanceWizard from '../../finance-v2/ProjectCloseFinanceWizard';
import ProformaInvoiceModal from '../ProformaInvoiceModal';
import { buildProjectPopupConfig, type ProjectPopupKind } from './project-popup-config';
import PartyAccountModal from '../../finance-v2/PartyAccountModal';
import { useAppStore } from '../../../store/appStore';
import { showToast } from '../../../store/uiStore';
import { loadPdfSettings } from '../../../services/pdfSettingsService';
import type { PdfSettings } from '../../../types/pdfSettings';

type Props = {
  normalized: NormalizedProjectView;
  balanceCheck: BalanceCheckResult;
  onOpenDiagnosis: () => void;
  project: Project;
  orgId: string;
  userId: string;
  canManage: boolean;
  ledgerMutations?: ProjectCashMutationRow[];
  onRefresh: () => void | Promise<void>;
  onEditProject?: () => void;
  onNavigateTab?: (tab: 'progress' | 'analisa' | 'laporan') => void;
};

export default function TabV2Keuangan({
  normalized, balanceCheck, onOpenDiagnosis, project, orgId, userId, canManage, ledgerMutations = [], onRefresh, onEditProject, onNavigateTab,
}: Props) {
  const tenant = useAppStore(s => s.tenant);
  const [modal, setModal] = useState<ModalKind>(null);
  const [popup, setPopup] = useState<ProjectPopupKind | null>(null);
  const [closeWizardOpen, setCloseWizardOpen] = useState(false);
  const [proformaOpen, setProformaOpen] = useState(false);
  const [partyName, setPartyName] = useState<string | null>(null);
  const [pdfSettings, setPdfSettings] = useState<PdfSettings | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [reopening, setReopening] = useState(false);

  const handleReopenFinance = async () => {
    if (!orgId || reopening) return;
    setReopening(true);
    try {
      await reopenProjectCashAtomic({ orgId, projectId: project.id, createdBy: userId });
      showToast('Keuangan proyek dibuka kembali lewat jurnal pembalik.', 'success');
      await onRefresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal membuka kembali keuangan proyek', 'error');
    } finally {
      setReopening(false);
    }
  };

  const openProforma = useCallback(async () => {
    if (!tenant?.id) {
      showToast('Organisasi belum dimuat', 'error');
      return;
    }
    setPdfLoading(true);
    try {
      const settings = await loadPdfSettings(tenant.id, tenant.name);
      setPdfSettings(settings);
      setProformaOpen(true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat pengaturan PDF', 'error');
    } finally {
      setPdfLoading(false);
    }
  }, [tenant?.id, tenant?.name]);
  const p = normalized.project;
  const hutang = p.budget.hutang || 0;
  const piutang = p.budget.piutang || 0;
  const estLaba = p.rap?.estLaba || 0;
  const isEstLabaLoss = estLaba < 0;
  const pemasukanPct = p.contractValue > 0
    ? Math.min((normalized.totalPemasukan / p.contractValue) * 100, 100)
    : 0;
  const realisasiVsPemasukan = normalized.totalPemasukan > 0
    ? Math.min((normalized.totalRealisasi / normalized.totalPemasukan) * 100, 100)
    : 0;
  const marginPct = p.contractValue > 0
    ? ((estLaba / p.contractValue) * 100).toFixed(1)
    : '0';

  const aktivaRows = [
    { label: 'Bahan (Actual)', value: normalized.bahanActual, icon: 'package' as const },
    { label: 'Tukang (Actual)', value: normalized.tukangActual, icon: 'hardhat' as const },
    { label: 'Piutang Klien', value: p.budget.piutang, icon: 'file' as const },
    {
      label: 'Saldo Kas',
      value: p.saldo,
      icon: 'wallet' as const,
      valueClass: p.saldo < 0 ? 'text-rose-600' : 'text-slate-800',
    },
  ];

  const pasivaRows = [
    {
      label: 'Dana Masuk',
      value: normalized.totalPemasukan,
      icon: 'card' as const,
    },
    {
      label: 'Hutang Vendor',
      value: hutang,
      icon: 'receipt' as const,
      valueClass: hutang > 0 ? 'text-rose-600' : 'text-slate-800',
    },
  ];

  const balanceBadge = (
    <button
      type="button"
      onClick={onOpenDiagnosis}
      className={`text-xs font-bold px-2.5 py-1 rounded-full ${
        balanceCheck.isBalanced ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
      }`}
    >
      {balanceCheck.isBalanced ? '✓ Balance' : 'Tidak Balance'}
    </button>
  );

  const popupConfig = buildProjectPopupConfig(popup, normalized, {
    onPartyClick: name => { setPopup(null); setPartyName(name); },
  });

  return (
    <div className="space-y-5 pb-4">
      {onNavigateTab && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('progress')}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white border border-[#E5EAE8] text-xs font-bold text-[#0A3A2E] hover:bg-[#F4F7F5]"
          >
            <Activity className="w-3.5 h-3.5" /> Lihat Progress
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('analisa')}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white border border-[#E5EAE8] text-xs font-bold text-[#0A3A2E] hover:bg-[#F4F7F5]"
          >
            <BarChart3 className="w-3.5 h-3.5" /> Buka Analisa
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('laporan')}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-[#0A3A2E] text-xs font-bold text-white hover:bg-[#0A4D38]"
          >
            <FileText className="w-3.5 h-3.5" /> Buat Laporan
          </button>
        </div>
      )}
      {canManage && project.finance_status !== 'finance_closed'
        && (project.status === 'completed' || normalized.totalPemasukan > 0) && (
        <div className="bg-violet-50 border border-violet-100 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <Lock className="w-5 h-5 text-violet-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-violet-900 text-sm">Siap tutup keuangan?</p>
              <p className="text-xs text-violet-700 mt-0.5">
                Transfer sisa kas ke Kas Bisnis dan catat laba (basis kas) ke neraca organisasi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCloseWizardOpen(true)}
            className="px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-bold hover:bg-violet-700"
          >
            Tutup Keuangan
          </button>
        </div>
      )}

      {project.finance_status === 'finance_closed' && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4" />
            <span>Keuangan proyek sudah ditutup (kas sisa Rp 0; dipindah ke Kas Bisnis).</span>
            {project.final_profit != null && (
              <span className={`font-bold ${project.final_profit < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                Laba: {formatRupiah(project.final_profit)}
              </span>
            )}
          </div>
          {canManage && (
            <button
              type="button"
              disabled={reopening}
              onClick={handleReopenFinance}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <Unlock className="w-3.5 h-3.5" />
              {reopening ? 'Membalik...' : 'Buka Kembali (Jurnal Pembalik)'}
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setPopup('saldo')}
        className="w-full bg-white rounded-2xl border border-slate-100 p-6 shadow-sm text-left hover:shadow-md transition-shadow"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-600 mb-3">
          <Wallet className="w-5 h-5 text-emerald-600" />
          Saldo Project
        </div>
        <div className={`text-4xl font-black tracking-tight mb-4 ${p.saldo < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
          {formatRupiah(p.saldo)}
        </div>
        {p.saldo < 0 && (
          <p className="text-xs text-rose-600 mb-2 font-semibold">
            Defisit kas — realisasi melebihi dana masuk ({formatRupiah(hutang)} hutang)
          </p>
        )}
        <ProgressBarLg
          value={pemasukanPct}
          label={normalized.totalPemasukan > 0 ? formatRupiah(normalized.totalPemasukan) : undefined}
          variant="orange"
        />
        <p className="text-center text-sm text-slate-500 mt-2">
          Sisa Pembayaran: {formatRupiah(normalized.sisaPembayaran)}
        </p>
      </button>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Pembayaran"
          value={formatRupiah(normalized.totalPemasukan)}
          icon={CreditCard}
          iconBg="bg-blue-50"
          iconColor="text-blue-600"
          onClick={() => setPopup('pembayaran')}
          barPct={Math.max(0, realisasiVsPemasukan)}
          barLabel={normalized.totalRealisasi > 0 ? formatRupiah(normalized.totalRealisasi) : undefined}
          subLabel={`Kas Ledger ${formatRupiah(p.saldo)}`}
        />
        <StatCard
          label="Est. Laba"
          value={formatRupiah(estLaba)}
          valueColor={isEstLabaLoss ? 'text-rose-600' : undefined}
          icon={TrendingUp}
          iconBg={isEstLabaLoss ? 'bg-rose-50' : 'bg-emerald-50'}
          iconColor={isEstLabaLoss ? 'text-rose-600' : 'text-emerald-600'}
          onClick={() => setPopup('laba')}
          barPct={Math.max(0, Number(marginPct))}
          barLabel={estLaba > 0 ? formatRupiah(estLaba) : undefined}
          barVariant={isEstLabaLoss ? 'danger' : 'success'}
          subLabel={`Margin ${marginPct}%`}
        />
        <StatCard
          label="Hutang"
          value={formatRupiah(hutang)}
          icon={Receipt}
          iconBg="bg-rose-50"
          iconColor="text-rose-600"
          onClick={() => setPopup('hutang')}
        />
        <StatCard
          label="Piutang"
          value={formatRupiah(piutang)}
          icon={FileCheck}
          iconBg="bg-blue-50"
          iconColor="text-blue-600"
          onClick={() => setPopup('piutang')}
        />
      </div>

      <NeracaGrid
        title="Neraca Project"
        aktivaTitle="Penggunaan Dana (Aktiva)"
        pasivaTitle="Sumber Dana (Pasiva)"
        totalAktivaLabel="TOTAL PENGGUNAAN (AKTIVA)"
        totalPasivaLabel="TOTAL SUMBER (PASIVA)"
        aktivaRows={aktivaRows}
        pasivaRows={pasivaRows}
        totalAktiva={normalized.totalAktiva}
        totalPasiva={normalized.totalPasiva}
        balanceBadge={balanceBadge}
        footer={(
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="flex items-center gap-1">
              <Info className="w-3.5 h-3.5" />
              Balance: Realisasi + Saldo + Piutang = Dana Masuk + Hutang
            </span>
            <span className={`font-bold ${normalized.estLaba < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              Est. Laba: {formatRupiah(normalized.estLaba)}
            </span>
          </div>
        )}
      />

      <TransactionList
        transactions={normalized.allTransactions.map(tx => ({
          id: tx.id,
          type: tx.type,
          name: tx.name,
          amount: tx.amount,
          date: tx.date,
          time: 'time' in tx ? tx.time : undefined,
        }))}
        title="Semua Transaksi"
        onAdd={canManage ? () => setModal('income') : undefined}
        onAddExpense={canManage ? () => setModal('cost') : undefined}
      />

      {ledgerMutations.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Mutasi Buku Besar Kas Proyek (Sumber Tunggal)</h3>
              <p className="text-xs text-slate-500">Daftar jurnal resmi pembentuk Saldo Kas {formatRupiah(p.saldo)} ({ledgerMutations.length} baris).</p>
            </div>
          </div>
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {ledgerMutations.map(m => (
              <div key={m.journalLineId} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 truncate">{m.description || m.notes || m.referenceType || 'Mutasi jurnal'}</p>
                  <p className="text-[11px] text-slate-500">{m.entryDate} · {m.referenceType || 'jurnal'}</p>
                </div>
                <span className={`font-bold tabular-nums shrink-0 ${m.signedAmount >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {m.signedAmount >= 0 ? '+' : '-'}{formatRupiah(Math.abs(m.signedAmount))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <BottomActionBar
        actions={[
          { label: 'Edit Project', onClick: () => onEditProject?.() },
          {
            label: pdfLoading ? 'Memuat PDF…' : 'Proforma Invoice',
            icon: <FileText className="w-4 h-4" />,
            onClick: openProforma,
            disabled: pdfLoading || p.contractValue <= 0,
          },
          { label: '+ Pengeluaran', icon: <Plus className="w-4 h-4" />, onClick: () => setModal('cost') },
          { label: '+ Dana Masuk', icon: <Plus className="w-4 h-4" />, onClick: () => setModal('income') },
          { label: 'Transfer', icon: <ArrowLeftRight className="w-4 h-4" />, onClick: () => setModal('transfer'), variant: 'primary' },
        ]}
      />

      {popupConfig && (
        <CardPopup
          open={popup !== null}
          onClose={() => setPopup(null)}
          title={popupConfig.title}
          cards={popupConfig.cards}
          list={popupConfig.list}
          detailLabel="Buka Detail"
          onOpenDetail={() => popupConfig.detailTab && setPopup(null)}
          actions={
            popup === 'pembayaran' && canManage
              ? [{
                  label: 'Tambah Pembayaran',
                  variant: 'primary' as const,
                  onClick: () => { setPopup(null); setModal('income'); },
                }]
              : popup === 'piutang' && canManage
                ? [
                    {
                      label: 'Tambah Piutang',
                      variant: 'primary' as const,
                      onClick: () => { setPopup(null); setModal('receivable'); },
                    },
                    {
                      label: 'Catat Pembayaran',
                      onClick: () => { setPopup(null); setModal('receivable'); },
                    },
                  ]
                : popup === 'hutang' && canManage
                  ? [
                      {
                        label: 'Tambah Hutang',
                        variant: 'primary' as const,
                        onClick: () => { setPopup(null); setModal('hutang'); },
                      },
                      {
                        label: 'Bayar Hutang',
                        onClick: () => { setPopup(null); setModal('hutang'); },
                      },
                    ]
                  : undefined
          }
        />
      )}

      <ProjectTransactionModals
        open={modal !== null}
        kind={modal}
        onClose={() => setModal(null)}
        project={project}
        orgId={orgId}
        userId={userId}
        canManage={canManage}
        onUpdated={onRefresh}
      />

      <ProjectCloseFinanceWizard
        open={closeWizardOpen}
        onClose={() => setCloseWizardOpen(false)}
        orgId={orgId}
        projectId={project.id}
        userId={userId}
        onSuccess={onRefresh}
      />

      {partyName && (
        <PartyAccountModal
          open
          onClose={() => setPartyName(null)}
          orgId={orgId}
          partyName={partyName}
          projectId={project.id}
        />
      )}

      {proformaOpen && pdfSettings && (
        <ProformaInvoiceModal
          open={proformaOpen}
          project={project}
          normalized={normalized}
          settings={pdfSettings}
          onClose={() => setProformaOpen(false)}
          onToast={showToast}
        />
      )}
    </div>
  );
}
