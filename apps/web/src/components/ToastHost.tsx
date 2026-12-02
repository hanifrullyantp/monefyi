import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, AlertCircle, Info } from 'lucide-react';
import { useUiStore } from '../store/uiStore';

export default function ToastHost() {
  const { toast, clearToast } = useUiStore();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(clearToast, 3500);
    return () => clearTimeout(t);
  }, [toast, clearToast]);

  const Icon = toast?.type === 'success' ? CheckCircle : toast?.type === 'error' ? AlertCircle : Info;
  const badgeTone =
    toast?.type === 'success'
      ? 'bg-[#ECFDF5] text-[#157F5F]'
      : toast?.type === 'error'
        ? 'bg-[#FEF2F2] text-[#EF4444]'
        : 'bg-[#EFF6FF] text-[#1D4ED8]';

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className="fixed bottom-24 lg:bottom-8 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 px-4 py-3 rounded-[14px] border border-[#E5EAE8] bg-white text-[#0F172A] text-[13px] font-semibold shadow-[0_16px_48px_-12px_rgba(15,23,42,.28)] max-w-sm"
        >
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${badgeTone}`}>
            <Icon className="w-3.5 h-3.5" />
          </span>
          <span>{toast.message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
