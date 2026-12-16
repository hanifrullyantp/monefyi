import { parseIndonesianAmount } from '@agent-core/intent/amount';
import type { IntentStep } from '@agent-core/intent/schema';
import type { ResolvedStepEntities } from './entityResolver';

export interface CanonicalBuildResult {
  canonical: string | null;
  missingSlot?: 'proyek' | 'nominal' | 'judul' | 'item' | 'estimator';
  missingQuestion?: string;
}

export function formatCanonicalIdr(amount: number): string {
  const val = Math.round(Number(amount) || 0);
  return `Rp ${Math.abs(val).toLocaleString('id-ID')}`;
}

export function frameStepToCanonical(
  step: IntentStep,
  resolved: ResolvedStepEntities,
): CanonicalBuildResult {
  const amount = resolved.nominalText ? parseIndonesianAmount(resolved.nominalText) : null;
  const projName = resolved.project?.name ?? null;
  const estTitle = resolved.estimation?.title ?? resolved.titleText ?? null;

  switch (step.intent) {
    case 'catat_biaya': {
      if (!amount || amount <= 0) {
        return {
          canonical: null,
          missingSlot: 'nominal',
          missingQuestion: 'Berapa nominal pengeluaran/biaya yang ingin dicatat?',
        };
      }
      const itemLabel = resolved.itemText || resolved.titleText || 'pengeluaran';
      const amtStr = formatCanonicalIdr(amount);
      return {
        canonical: projName
          ? `catat biaya ${itemLabel} ${amtStr} di ${projName}`
          : `catat biaya ${itemLabel} ${amtStr}`,
      };
    }

    case 'catat_pemasukan': {
      if (!amount || amount <= 0) {
        return {
          canonical: null,
          missingSlot: 'nominal',
          missingQuestion: 'Berapa nominal pemasukan DP / termin yang diterima?',
        };
      }
      if (!projName) {
        return {
          canonical: null,
          missingSlot: 'proyek',
          missingQuestion: 'Untuk proyek mana DP / termin ini masuk?',
        };
      }
      const hint = `${resolved.itemText ?? ''} ${resolved.titleText ?? ''} ${step.span}`.toLowerCase();
      const kind = /\bpelunasan\b/.test(hint)
        ? 'pelunasan'
        : /\btermin\b/.test(hint)
          ? 'termin'
          : /\bretensi\b/.test(hint)
            ? 'retensi'
            : 'DP masuk';
      return {
        canonical: `catat ${kind} ${formatCanonicalIdr(amount)} untuk proyek ${projName}`,
      };
    }

    case 'buat_tugas': {
      const baseTitle = resolved.titleText || resolved.itemText || '';
      if (!baseTitle) {
        return {
          canonical: null,
          missingSlot: 'judul',
          missingQuestion: 'Tugas atau pengingat apa yang ingin dibuat?',
        };
      }
      const withDate =
        resolved.dateText && !baseTitle.toLowerCase().includes(resolved.dateText.toLowerCase())
          ? `${baseTitle} ${resolved.dateText}`
          : baseTitle;
      return {
        canonical: projName ? `buatkan tugas ${withDate} di ${projName}` : `buatkan tugas ${withDate}`,
      };
    }

    case 'tanya_data': {
      switch (step.target) {
        case 'hutang':
          return {
            canonical: resolved.partyName ? `cek hutang ke ${resolved.partyName}` : 'cek semua hutang',
          };
        case 'stok':
          return {
            canonical: resolved.stockItemName
              ? `cek stok ${resolved.stockItemName}`
              : 'cek stok gudang',
          };
        case 'piutang':
          return {
            canonical: resolved.partyName
              ? `tampilkan piutang ${resolved.partyName}`
              : 'tampilkan daftar piutang',
          };
        case 'rap':
          if (!projName) {
            return {
              canonical: null,
              missingSlot: 'proyek',
              missingQuestion: 'Item RAP dari proyek mana yang ingin dilihat?',
            };
          }
          return { canonical: `bacakan daftar item RAP proyek ${projName}` };
        case 'estimator':
          if (estTitle) {
            return { canonical: `bacakan isi item dan total harga jual dari ${estTitle}` };
          }
          return { canonical: 'ada estimasi apa aja dan total penawaran + profitnya brp?' };
        case 'realisasi':
          return {
            canonical: projName
              ? `daftar realisasi biaya ${projName}`
              : 'daftar realisasi biaya terbaru',
          };
        case 'absensi':
        case 'kasbon':
        case 'sdm':
          return { canonical: 'cek absensi dan kasbon tim' };
        case 'kas':
          return { canonical: 'daftar akun kas' };
        case 'proyek':
        default:
          return {
            canonical: projName ? `status proyek ${projName}` : 'daftar proyek aktif',
          };
      }
    }

    case 'analisa': {
      if (step.target === 'proyek' && projName) {
        return { canonical: `status proyek ${projName}` };
      }
      if (step.target === 'kas') {
        return { canonical: 'analisa keuangan bisnis' };
      }
      return { canonical: null };
    }

    case 'tambah_item': {
      if (step.target === 'rap' || (!step.target && projName && !resolved.estimation)) {
        if (!projName) {
          return {
            canonical: null,
            missingSlot: 'proyek',
            missingQuestion: 'Item RAP ini mau ditambahkan ke proyek mana?',
          };
        }
        if (!resolved.itemText || !amount || amount <= 0) {
          return { canonical: null };
        }
        const qtyStr = resolved.qty ?? 1;
        const unitStr = resolved.unit || 'ls';
        return {
          canonical: `tambahkan ke rap ${projName}: ${resolved.itemText} ${qtyStr} ${unitStr} @ ${formatCanonicalIdr(amount)}`,
        };
      }
      if (step.target === 'estimator' && estTitle && resolved.itemText && amount && amount > 0) {
        return {
          canonical: `masukkan ke estimator ${estTitle}\n${resolved.itemText}: ${formatCanonicalIdr(amount)}`,
        };
      }
      return { canonical: null };
    }

    case 'hapus_item': {
      if (step.scope === 'semua') return { canonical: null };
      if (!resolved.itemText) {
        return {
          canonical: null,
          missingSlot: 'item',
          missingQuestion: 'Item mana yang ingin dihapus?',
        };
      }
      if (step.target === 'estimator' && estTitle) {
        return { canonical: `hapus item ${resolved.itemText} dari estimator ${estTitle}` };
      }
      if (!projName) {
        return {
          canonical: null,
          missingSlot: 'proyek',
          missingQuestion: `Item "${resolved.itemText}" pada proyek mana yang ingin dihapus dari RAP?`,
        };
      }
      return { canonical: `hapus item RAP ${resolved.itemText} di ${projName}` };
    }

    case 'ubah_item': {
      if (step.target === 'proyek' && projName && resolved.qty !== null) {
        return { canonical: `update progres proyek ${projName} menjadi ${Math.round(resolved.qty)}%` };
      }
      if (step.target === 'rap' && projName && resolved.itemText && amount && amount > 0) {
        return {
          canonical: `ubah harga ${resolved.itemText} menjadi ${formatCanonicalIdr(amount)} di rap ${projName}`,
        };
      }
      if (step.target === 'estimator' && estTitle && resolved.itemText && amount && amount > 0) {
        return {
          canonical: `ubah harga ${resolved.itemText} menjadi ${formatCanonicalIdr(amount)} di estimator ${estTitle}`,
        };
      }
      return { canonical: null };
    }

    case 'panduan':
    case 'sapaan':
    case 'revisi_draf':
    case 'batal':
    case 'catat_hutang':
    case 'bayar_hutang':
    case 'buat_dokumen':
    case 'navigasi':
    case 'di_luar_cakupan':
    case 'terlarang':
    case 'tidak_jelas':
    default:
      return { canonical: null };
  }
}
