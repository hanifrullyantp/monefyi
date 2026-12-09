import React from 'react';
import {
  LayoutDashboard, Search, Wallet, Package, ArrowLeftRight, Building2,
  Users, BarChart3, ReceiptText, CreditCard, Layers,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { cn } from '../../utils/cn';

const items = [
  { id: 'dashboard', label: 'Keuangan Bisnis', icon: LayoutDashboard },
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
];

/** Navigasi tab internal Keuangan Bisnis (segaris & ringkas di desktop, horizontal scroll di mobile). */
export const PageTabs: React.FC = () => {
  const { activePage, setActivePage } = useApp();

  return (
    <div className="mb-3">
      <div className="bg-white border border-slate-200 rounded-xl p-1 flex items-center gap-1 overflow-x-auto lg:flex-wrap no-scrollbar shadow-2xs">
        {items.map(item => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              title={item.label}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer',
                active
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/80',
              )}
            >
              <Icon size={13} strokeWidth={active ? 2.4 : 2} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
