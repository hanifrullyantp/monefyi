import { toRupiah } from './journal';

export interface CashAccountLike {
  id: string;
  name: string;
  type: string;
  current_balance: number;
  is_active?: boolean;
  project_id?: string | null;
}

export interface ProjectStatusLike {
  id: string;
  name?: string;
  status?: string | null;
  deleted_at?: string | null;
}

export interface CashJournalLineLike {
  accountId: string;
  entryDate: string;
  debit: number;
  credit: number;
}

export interface WalletCashItem {
  accountId: string;
  name: string;
  projectId: string | null;
  projectName: string | null;
  projectStatus: 'business' | 'active' | 'archived';
  balance: number;
}

export interface CashGroupSummary {
  kasBisnis: number;
  kasProyek: number;
  totalKas: number;
  wallets: WalletCashItem[];
}

export interface BusinessCashPositionResult {
  asOf: string | null;
  /** Akun operasional bisnis (non-proyek) + proyek berstatus aktif/berjalan/hold. */
  active: CashGroupSummary;
  /** Akun kas proyek berstatus selesai/completed/archived/dihapus (historis). */
  archived: CashGroupSummary;
  /** Total kumulatif seluruh akun kas aktif (kecuali bila difilter status di UI). */
  all: CashGroupSummary;
  negativeWallets: WalletCashItem[];
  hasNegativeActiveCash: boolean;
  hasNegativeAnyCash: boolean;
}

export function isProjectActiveStatus(
  status?: string | null,
  deletedAt?: string | null,
): boolean {
  if (deletedAt) return false;
  if (!status) return true;
  const s = status.toLowerCase();
  return s === 'active' || s === 'berjalan' || s === 'in_progress' || s === 'hold';
}

function summarizeWallets(wallets: WalletCashItem[]): CashGroupSummary {
  let kasBisnis = 0;
  let kasProyek = 0;
  for (const w of wallets) {
    if (w.projectId) kasProyek = toRupiah(kasProyek + w.balance);
    else kasBisnis = toRupiah(kasBisnis + w.balance);
  }
  return {
    kasBisnis,
    kasProyek,
    totalKas: toRupiah(kasBisnis + kasProyek),
    wallets: [...wallets].sort((a, b) => b.balance - a.balance),
  };
}

/**
 * Satu sumber kebenaran posisi kas bisnis untuk Hero, Kartu 1, Neraca, dan Simulasi Dividen.
 * Memisahkan kas proyek Aktif Sekarang vs Selesai/Arsip serta mendukung cut-off `asOf`.
 */
export function getBusinessCashPosition(input: {
  accounts: CashAccountLike[];
  projects?: ProjectStatusLike[];
  journalLines?: CashJournalLineLike[];
  asOf?: string | null;
}): BusinessCashPositionResult {
  const projectMap = new Map<string, ProjectStatusLike>();
  for (const p of input.projects ?? []) {
    projectMap.set(p.id, p);
  }

  let replayByAccount: Map<string, number> | null = null;
  if (input.journalLines && input.asOf) {
    replayByAccount = new Map<string, number>();
    for (const line of input.journalLines) {
      if (line.entryDate && line.entryDate.slice(0, 10) > input.asOf) continue;
      const prev = replayByAccount.get(line.accountId) ?? 0;
      replayByAccount.set(line.accountId, toRupiah(prev + toRupiah(line.debit) - toRupiah(line.credit)));
    }
  }

  const activeWallets: WalletCashItem[] = [];
  const archivedWallets: WalletCashItem[] = [];
  const allWallets: WalletCashItem[] = [];

  for (const acc of input.accounts) {
    if (acc.type !== 'kas') continue;
    if (acc.is_active === false) continue;

    const balance = replayByAccount
      ? toRupiah(replayByAccount.get(acc.id) ?? 0)
      : toRupiah(acc.current_balance);

    if (!acc.project_id) {
      const item: WalletCashItem = {
        accountId: acc.id,
        name: acc.name,
        projectId: null,
        projectName: null,
        projectStatus: 'business',
        balance,
      };
      activeWallets.push(item);
      allWallets.push(item);
      continue;
    }

    const proj = projectMap.get(acc.project_id);
    const activeProj = proj
      ? isProjectActiveStatus(proj.status, proj.deleted_at)
      : true;

    const item: WalletCashItem = {
      accountId: acc.id,
      name: acc.name,
      projectId: acc.project_id,
      projectName: proj?.name ?? null,
      projectStatus: activeProj ? 'active' : 'archived',
      balance,
    };

    allWallets.push(item);
    if (activeProj) {
      activeWallets.push(item);
    } else {
      archivedWallets.push(item);
    }
  }

  const active = summarizeWallets(activeWallets);
  const archived = summarizeWallets(archivedWallets);
  const all = summarizeWallets(allWallets);
  const negativeWallets = all.wallets.filter((w) => w.balance < 0);

  return {
    asOf: input.asOf ?? null,
    active,
    archived,
    all,
    negativeWallets,
    hasNegativeActiveCash: active.totalKas < 0 || active.wallets.some((w) => w.balance < 0),
    hasNegativeAnyCash: all.totalKas < 0 || negativeWallets.length > 0,
  };
}

