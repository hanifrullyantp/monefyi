import { useEffect, useRef, useState } from 'react';
import { Eye } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

export default function PreviewModeMenu() {
  const { uiViewMode, setUiViewMode } = useAppStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`p-2 rounded-xl transition-colors ${open ? 'bg-[#EAF7F1] text-[#157F5F]' : 'hover:bg-[#F4F7F5] text-[#5B6B7A]'}`}
        aria-label="Preview mode"
        title="Preview mode"
      >
        <Eye className="w-5 h-5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-44 py-1 bg-white rounded-[14px] shadow-[0_16px_48px_-12px_rgba(15,23,42,.22)] border border-[#E5EAE8] z-50">
          <div className="px-3 py-1.5 text-[10px] font-extrabold text-[#71847A] uppercase tracking-[0.1em]">Preview mode</div>
          {([
            { id: 'auto' as const, label: 'Auto' },
            { id: 'owner' as const, label: 'Owner' },
            { id: 'worker' as const, label: 'Worker' },
          ]).map(m => (
            <button
              key={m.id}
              type="button"
              onClick={() => { setUiViewMode(m.id); setOpen(false); }}
              className={`w-full text-left px-3 py-2 text-sm hover:bg-[#F8FAF9] ${uiViewMode === m.id ? 'font-bold text-[#157F5F] bg-[#EAF7F1]' : 'text-[#0F172A]'}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
