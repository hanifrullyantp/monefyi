import { Bell, Eye } from 'lucide-react';
import { PlannerLogo } from '../MonefyiLogo';

type Props = {
  title?: string;
  isEstimator?: boolean;
  onOpenMenu: () => void;
  onOpenNotif: () => void;
  unreadCount?: number;
  userName?: string;
  isOnline?: boolean;
  isSuperAdmin?: boolean;
  uiViewMode?: 'auto' | 'owner' | 'worker';
  onOpenPreviewMode?: () => void;
};

export default function AppHeader({
  title = 'froyek',
  isEstimator = false,
  onOpenMenu,
  onOpenNotif,
  unreadCount = 0,
  userName = 'User',
  isOnline = true,
  isSuperAdmin = false,
  uiViewMode = 'auto',
  onOpenPreviewMode,
}: Props) {
  const initial = userName.charAt(0).toLowerCase() || 'u';

  return (
    <header className="flex-shrink-0 h-14 flex items-center justify-between px-2 sm:px-4 bg-white border-b border-[#E5EAE8] z-20">
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Menu"
          className="w-11 h-11 border-0 bg-transparent flex items-center justify-center p-0 text-slate-700 active:scale-95 transition-transform"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>

        {isEstimator ? (
          <div className="w-[30px] h-[30px] rounded-[9px] text-white font-extrabold text-base flex items-center justify-center shrink-0 bg-[#157F5F]">
            E
          </div>
        ) : (
          <PlannerLogo className="w-[30px] h-[30px] object-contain shrink-0" />
        )}

        <div className="ml-1.5 leading-[1.15] min-w-0">
          <div className="font-extrabold text-base tracking-[-0.02em] text-[#162B23] truncate">
            {isEstimator ? 'Estimator' : title}
          </div>
          <div
            className={`text-[10px] font-bold ${
              isOnline ? 'text-[#157F5F]' : 'text-[#8A99A6]'
            }`}
          >
            {isOnline ? '● Online · tersinkron' : '○ Offline'}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        {onOpenPreviewMode && (
          <button
            type="button"
            onClick={onOpenPreviewMode}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF7F1] hover:bg-[#DCF3E9] text-[#0D6B50] border border-[#A7D7C6] text-[11px] font-bold active:scale-95 transition-all"
            title="Klik untuk ubah Mode Admin / Pratinjau (Auto/Owner/Worker)"
          >
            <Eye className="w-3.5 h-3.5 text-[#157F5F] shrink-0" />
            <span className="capitalize">{uiViewMode === 'worker' ? 'Worker' : uiViewMode === 'owner' ? 'Owner' : 'Auto'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenNotif}
          aria-label={unreadCount > 0 ? `Notifikasi, ${unreadCount} baru` : 'Notifikasi'}
          className="relative w-11 h-11 border-0 bg-transparent flex items-center justify-center p-0 text-slate-700 active:scale-95 transition-transform"
        >
          <Bell className="w-[22px] height-[22px]" aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-[#E11D48] text-white text-[10px] font-extrabold flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Menu akun: pratinjau, admin, pengaturan"
          className="w-11 h-11 border-0 bg-transparent flex items-center justify-center p-0 active:scale-95 transition-transform"
        >
          <span className="w-[34px] h-[34px] rounded-full bg-[#E7ECE2] text-[#425B46] border-2 border-white ring-1 ring-[#DBE3D9] font-bold text-sm flex items-center justify-center capitalize">
            {initial}
          </span>
        </button>
      </div>
    </header>
  );
}

