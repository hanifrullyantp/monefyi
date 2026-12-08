import { create } from 'zustand';

export interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
}

export interface UndoToastState {
  message: string;
  actionId: string;
}

/** Guard saat ada halaman dengan perubahan belum disimpan */
export interface NavigationGuard {
  promptLeave: () => Promise<boolean>;
}

export interface AiChatQuoteDraft {
  text: string;
  scopeLabel?: string;
  scopeId?: string;
}

interface UiState {
  toast: ToastState | null;
  undoToast: UndoToastState | null;
  navigationGuard: NavigationGuard | null;
  aiChatPrefill: string | undefined;
  aiChatQuote: AiChatQuoteDraft | null;
  showToast: (message: string, type?: ToastState['type']) => void;
  clearToast: () => void;
  showUndoToast: (message: string, actionId: string) => void;
  clearUndoToast: () => void;
  setNavigationGuard: (guard: NavigationGuard | null) => void;
  openAiChatPopup: (opts?: { prefill?: string; quote?: AiChatQuoteDraft | null }) => void;
  clearAiChatDraft: () => void;
}

export const useUiStore = create<UiState>(set => ({
  toast: null,
  undoToast: null,
  navigationGuard: null,
  aiChatPrefill: undefined,
  aiChatQuote: null,
  showToast: (message, type = 'info') => set({ toast: { message, type } }),
  clearToast: () => set({ toast: null }),
  showUndoToast: (message, actionId) => set({ undoToast: { message, actionId } }),
  clearUndoToast: () => set({ undoToast: null }),
  setNavigationGuard: guard => set({ navigationGuard: guard }),
  openAiChatPopup: opts =>
    set({
      aiChatPrefill: opts?.prefill?.trim() ? opts.prefill.trim() : undefined,
      aiChatQuote: opts?.quote ?? null,
    }),
  clearAiChatDraft: () => set({ aiChatPrefill: undefined, aiChatQuote: null }),
}));

export function showToast(message: string, type: ToastState['type'] = 'info') {
  useUiStore.getState().showToast(message, type);
}
