import { useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { useShellStore } from '../../store/shellStore';
import FinanceSandboxTabs from '../../components/finance-v2/FinanceSandboxTabs';

export default function FinanceV2Layout() {
  const { tenant, setCommandModalOpen } = useAppStore();
  const navigate = useNavigate();
  const { setShellMeta, clearShellMeta } = useShellStore();

  useEffect(() => {
    setShellMeta({ breadcrumb: [{ label: 'Keuangan Bisnis' }] });
    return () => clearShellMeta();
  }, [setShellMeta, clearShellMeta]);

  return (
    <div className="p-3.5 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-3.5 sm:space-y-5 pb-28 md:pb-20">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold text-[#71847A] tracking-[0.14em] uppercase mb-1">
            <span className="h-[2px] w-4 rounded-full bg-[#68A485]" aria-hidden="true" />
            FROYEK · KEUANGAN BISNIS
          </div>
          <h1 className="text-[22px] md:text-[28px] font-extrabold text-[#162B23] tracking-[-0.035em] leading-[1.15] truncate">
            Keuangan Bisnis
          </h1>
          <p className="text-xs font-medium text-[#5B6B7A] mt-0.5 truncate">
            {tenant?.name || 'Neraca & arus kas organisasi'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCommandModalOpen(true);
            navigate('/app/finance-v2/kasbank');
          }}
          className="shrink-0 min-h-[44px] px-4 rounded-xl bg-[#157F5F] hover:bg-[#11694F] text-white text-xs sm:text-[13px] font-semibold shadow-[0_1px_2px_rgba(6,78,59,0.2)] transition-all active:scale-95 flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Transaksi Baru</span>
        </button>
      </div>

      {/* Mobile Tab Navigation */}
      <div className="md:hidden">
        <FinanceSandboxTabs />
      </div>

      {/* Main Card Wrapper */}
      <div className="bg-transparent md:bg-white md:rounded-[18px] md:border md:border-[#E5EAE8] md:soft-shadow overflow-hidden">
        {/* Desktop Tab Navigation */}
        <div className="hidden md:block px-5 pt-4">
          <FinanceSandboxTabs />
        </div>
        <div className="py-1 md:p-6">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
