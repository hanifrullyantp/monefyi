import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAppStore } from '../../store/appStore';
import { useUiStore } from '../../store/uiStore';
import { showWorkerShell } from '../../utils/platformUi';
import CommandModal from '../CommandModal';
import { FroyekChatWorkspace } from '../chat/FroyekChatWorkspace';

export default function FroyekAiChatModal() {
  const navigate = useNavigate();
  const { user, platformRole, uiViewMode, setCommandModalOpen } = useAppStore();
  const { clearAiChatDraft } = useUiStore();
  const isWorker = showWorkerShell(user?.role, platformRole, user?.email, uiViewMode);

  const [quickMode, setQuickMode] = useState(() => isWorker);

  const handleClose = useCallback(() => {
    clearAiChatDraft();
    setCommandModalOpen(false);
  }, [clearAiChatDraft, setCommandModalOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose]);

  if (quickMode) {
    return (
      <CommandModal
        forceQuickMode
        onSwitchToChat={() => setQuickMode(false)}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Chat AI Froyek"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={handleClose}
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
      />

      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.16 }}
        className="relative z-10 flex h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:h-[85dvh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="min-h-0 flex-1">
          <FroyekChatWorkspace
            mode="modal"
            onNavigateRoute={(route) => {
              handleClose();
              navigate(route);
            }}
            onOpenQuickInput={() => setQuickMode(true)}
            onCloseModal={handleClose}
          />
        </div>
      </motion.div>
    </div>
  );
}
