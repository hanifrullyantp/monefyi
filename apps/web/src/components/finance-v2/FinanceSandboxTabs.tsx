import { NavLink, useLocation } from 'react-router-dom';
import { SANDBOX_FINANCE_TABS } from '../../types/sandboxFinance';

export default function FinanceSandboxTabs() {
  const location = useLocation();
  const base = '/app/finance-v2';

  return (
    <>
      {/* Mobile Segmented Tab Bar (RAB Studio style) */}
      <nav
        aria-label="Tab Keuangan"
        className="md:hidden flex gap-1 overflow-x-auto p-[3px] rounded-[10px] bg-[#E9EEEA] no-scrollbar"
      >
        {SANDBOX_FINANCE_TABS.map(tab => {
          const to = tab.path ? `${base}/${tab.path}` : base;
          const isActive = tab.path
            ? location.pathname === to || location.pathname.startsWith(`${to}/`)
            : location.pathname === base || location.pathname === `${base}/`;
          return (
            <NavLink
              key={tab.slug}
              to={to}
              end={!tab.path}
              className={`shrink-0 min-h-[36px] px-3.5 rounded-[7px] font-semibold text-xs flex items-center justify-center transition-all whitespace-nowrap border ${
                isActive
                  ? 'bg-white text-[#155F43] border-[#DBE4DC] shadow-[0_1px_4px_rgba(29,64,52,0.07)]'
                  : 'border-transparent text-[#64756B] hover:text-[#162B23]'
              }`}
            >
              {tab.label}
            </NavLink>
          );
        })}
      </nav>

      {/* Desktop Segmented Tab Bar (Unified with RAB Studio) */}
      <nav
        aria-label="Tab Keuangan Desktop"
        className="hidden md:inline-flex flex-wrap gap-0.5 p-[3px] rounded-[10px] bg-[#E9EEEA]"
      >
        {SANDBOX_FINANCE_TABS.map(tab => {
          const to = tab.path ? `${base}/${tab.path}` : base;
          const isActive = tab.path
            ? location.pathname === to || location.pathname.startsWith(`${to}/`)
            : location.pathname === base || location.pathname === `${base}/`;
          return (
            <NavLink
              key={tab.slug}
              to={to}
              end={!tab.path}
              className={() =>
                `min-h-[36px] px-3.5 rounded-[7px] text-[12px] font-semibold whitespace-nowrap border flex items-center transition-all ${
                  isActive
                    ? 'bg-white text-[#155F43] border-[#DBE4DC] shadow-[0_1px_4px_rgba(29,64,52,0.07)]'
                    : 'border-transparent text-[#64756B] hover:text-[#162B23]'
                }`
              }
            >
              {tab.label}
            </NavLink>
          );
        })}
      </nav>
    </>
  );
}
