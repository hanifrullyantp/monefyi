import { motion } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Ya',
  cancelLabel = 'Batal',
  danger,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0F172A]/40 backdrop-blur-[2px]" onClick={onCancel}>
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="bg-white rounded-[20px] border border-[#E5EAE8] p-6 max-w-sm w-full shadow-[0_16px_48px_-12px_rgba(15,23,42,.28)]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 mb-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${danger ? 'bg-[#FEF2F2] text-[#EF4444]' : 'bg-[#FFFBEB] text-[#F59E0B]'}`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h3 className="font-extrabold text-[#162B23]">{title}</h3>
        </div>
        <p className="text-sm text-[#5B6B7A] mb-6">{message}</p>
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 min-h-[44px] py-2.5 border border-[#E5EAE8] bg-white hover:bg-[#FAFCFB] rounded-xl text-sm font-semibold text-[#0F172A]">
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 min-h-[44px] py-2.5 rounded-xl text-sm font-bold text-white ${danger ? 'bg-[#EF4444] hover:bg-[#DC2626]' : 'bg-[#157F5F] hover:bg-[#11694F]'}`}
          >
            {confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
