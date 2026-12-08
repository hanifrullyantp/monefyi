// src/components/balance-sheet/BalanceScales.tsx
import { Scale } from 'lucide-react';
import { cn } from '../../utils/cn';

interface BalanceScalesProps {
  isBalanced: boolean;
}

export function BalanceScales({ isBalanced }: BalanceScalesProps) {
  return (
    <div className={cn(
      "w-12 h-12 rounded-full flex items-center justify-center",
      "border-2 shadow-lg transition-all duration-500",
      isBalanced
        ? "bg-emerald-500 border-emerald-400 shadow-emerald-200"
        : "bg-red-500 border-red-400 shadow-red-200 animate-bounce"
    )}>
      <Scale size={22} className="text-white" />
    </div>
  );
}

// src/components/balance-sheet/BalanceFooter.tsx
import { CheckCircle, AlertTriangle, ExternalLink } from 'lucide-react';
import { formatRupiah } from '../../utils/format';

interface BalanceFooterProps {
  isBalanced: boolean;
  selisih: number;
  totalAktiva: number;
  totalPasiva: number;
  onTrackIssue: () => void;
}

export function BalanceFooter({ isBalanced, selisih, totalAktiva, totalPasiva, onTrackIssue }: BalanceFooterProps) {
  const formattedAktiva = formatRupiah(totalAktiva);
  const formattedPasiva = formatRupiah(totalPasiva);

  if (isBalanced) {
    return (
      <div className="bg-emerald-50 border-t border-emerald-100 py-4 px-6">
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-2 bg-slate-900 text-white px-5 py-2 rounded-full text-xs font-black shadow-md uppercase tracking-widest">
            <CheckCircle size={14} className="text-emerald-400" />
            Neraca Seimbang
          </div>
          <p className="text-[10px] text-slate-500 mt-1 uppercase font-bold tracking-tighter">
            Total Aktiva (Aset) = Total Pasiva (Kewajiban & Modal)
          </p>
          <p className="text-xs font-black text-emerald-600">
            {formattedAktiva} = {formattedPasiva}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-red-50 border-t border-red-200 py-4 px-6">
      <div className="flex flex-col items-center gap-2">
        <div className="flex items-center gap-2 bg-red-600 text-white px-5 py-2 rounded-full text-xs font-black shadow-md uppercase tracking-widest">
          <AlertTriangle size={14} />
          Neraca Tidak Seimbang
        </div>
        <p className="text-[11px] text-red-600 font-black uppercase tracking-tight">
          Selisih: Rp {Math.abs(selisih).toLocaleString('id-ID')}
          {' '}({selisih > 0 ? 'Aktiva lebih besar' : 'Pasiva lebih besar'})
        </p>
        <p className="text-[10px] text-slate-400 font-bold">
          {formattedAktiva} ≠ {formattedPasiva}
        </p>
        <button onClick={onTrackIssue} className="mt-1 flex items-center gap-1 text-[10px] text-red-600 font-black uppercase hover:underline">
          <ExternalLink size={11} />
          Lacak Penyebab Ketidakseimbangan
        </button>
      </div>
    </div>
  );
}
