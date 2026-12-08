import React from 'react';
import {
  LayoutDashboard, Search, Wallet, Package, ArrowLeftRight, Building2,
  Users, BarChart3, Settings, ReceiptText, CreditCard, FileCode2, Layers
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { cn } from '../../utils/cn';

const items = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analisa', label: 'Analisa', icon: Search },
  { id: 'transaksi', label: 'Transaksi', icon: CreditCard },
  { id: 'kas', label: 'Kas', icon: Wallet },
  { id: 'aset', label: 'Aset', icon: Package },
  { id: 'piutang-hutang', label: 'Piutang', icon: ArrowLeftRight },
  { id: 'operasional', label: 'Budgeting', icon: Building2 },
  { id: 'tax-center', label: 'Pajak', icon: ReceiptText },
  { id: 'investor', label: 'Investor', icon: Users },
  { id: 'laporan', label: 'Laporan', icon: BarChart3 },
  { id: 'lanjutan', label: 'Lanjutan', icon: Layers },
  { id: 'docs', label: 'Docs', icon: FileCode2 },
  { id: 'pengaturan', label: 'Atur', icon: Settings },
];

/** Secondary navigation rendered inside the page content (not in the app topbar). */
export const PageTabs: React.FC = () => {
  const { activePage, setActivePage } = useApp();

  return (
    <div className="mb-3">
      <div className="bg-white border border-slate-200 rounded-xl p-1 flex items-center gap-0.5 overflow-x-auto no-scrollbar shadow-sm">
        {items.map(item => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActivePage(item.id)}
              title={item.label}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] md:text-[11px] font-bold whitespace-nowrap transition-all',
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
              )}
            >
              <Icon size={13} strokeWidth={active ? 2.6 : 2.2} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
