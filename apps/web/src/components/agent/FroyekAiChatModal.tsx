import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useEntitlement } from '../../hooks/useEntitlement';
import { isAdminFullAccess, isEstimatorOnlyPlan } from '../../lib/entitlement';
import { useAppStore } from '../../store/appStore';
import { useUiStore } from '../../store/uiStore';
import { showWorkerShell } from '../../utils/platformUi';
import CommandModal from '../CommandModal';
import { FroyekChatWorkspace } from '../chat/FroyekChatWorkspace';
import { FroyekQuickChatBar } from '../chat/FroyekQuickChatBar';

export default function FroyekAiChatModal() {
  const { user, platformRole, uiViewMode, setCommandModalOpen } = useAppStore();
  const { clearAiChatDraft } = useUiStore();
  const entitlement = useEntitlement();
  const adminFullAccess = isAdminFullAccess(platformRole, user?.email);
  const estimatorOnly = !adminFullAccess && isEstimatorOnlyPlan(entitlement);
  const isWorker = showWorkerShell(user?.role, platformRole, user?.email, uiViewMode);

  const [quickMode, setQuickMode] = useState(false);
  const [expandedWorkspace, setExpandedWorkspace] = useState(false);
  // Setiap klik tombol Froyek di navbar otomatis mulai sesi dialog baru (null) sampai user memilih Riwayat
  const [popupSessionId, setPopupSessionId] = useState<string | null>(null);

  const handleClose = useCallback(() => {
    clearAiChatDraft();
    setCommandModalOpen(false);
  }, [clearAiChatDraft, setCommandModalOpen]);

  useEffect(() => {
    if (estimatorOnly) {
      handleClose();
    }
  }, [estimatorOnly, handleClose]);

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

  if (estimatorOnly) {
    return null;
  }

  if (quickMode) {
    return (
      <CommandModal
        forceQuickMode
        onSwitchToChat={() => setQuickMode(false)}
      />
    );
  }

  if (expandedWorkspace) {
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
          className="relative z-10 flex h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:h-[85dvh] sm:rounded-2xl"
          style={{ colorScheme: 'light' }}
        >
          <div className="min-h-0 flex-1">
            <FroyekChatWorkspace
              mode="modal"
              routeSessionId={popupSessionId}
              startFreshWhenNoRouteSession
              onRequestCloseModal={handleClose}
            />
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center px-3 pt-16 pb-24 sm:items-center sm:p-4 sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Chat AI Froyek"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={handleClose}
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1.5px]"
      />

      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.14 }}
        className="relative z-10 w-full max-w-2xl overflow-visible"
        style={{ colorScheme: 'light' }}
      >
        <FroyekQuickChatBar
          popupSessionId={popupSessionId}
          onPopupSessionChange={setPopupSessionId}
          onClose={handleClose}
          onExpandFullWorkspace={() => setExpandedWorkspace(true)}
          onOpenQuickInput={() => setQuickMode(true)}
        />
      </motion.div>
    </div>
  );
}
