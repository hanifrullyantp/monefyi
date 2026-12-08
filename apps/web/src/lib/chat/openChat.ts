import type { ChatEntityRef } from './chatBlocks';
import type { PageContextDescriptor } from './pageContextRegistry';
import { useAppStore } from '../../store/appStore';
import { useChatWorkspaceStore } from '../../store/chatWorkspaceStore';

export interface OpenChatOptions {
  konteks?: PageContextDescriptor | { label: string; routeKey?: string; domain?: string; entityType?: ChatEntityRef['tipe']; entityId?: string; entityName?: string } | null;
  promptAwal?: string;
  refs?: ChatEntityRef[];
  autoStartScan?: boolean;
  continueCurrentSession?: boolean;
  fullPage?: boolean;
  navigateFn?: (path: string) => void;
}

/**
 * Satu fungsi tunggal di seluruh aplikasi untuk membuka Chat AI ("Bahas ini", "Perbaiki", "Tanya AI", Scan).
 * - Mengisi draf tanpa mengirim otomatis (kecuali `autoStartScan: true`).
 * - Default membuka/menyiapkan sesi baru berkonteks kecuali `continueCurrentSession: true`.
 */
export function openChat(options: OpenChatOptions = {}): void {
  const app = useAppStore.getState();
  const orgId = app.isDemoMode ? 'demo' : (app.tenant?.id || app.user?.tenant_id || 'demo');
  const userId = app.user?.id || 'owner';
  useChatWorkspaceStore.getState().hydrateSync(orgId, userId);
  const ws = useChatWorkspaceStore.getState();

  const ctx = options.konteks
    ? {
        routeKey: options.konteks.routeKey ?? 'home',
        label: options.konteks.label,
        domain: options.konteks.domain ?? 'umum',
        entityType: options.konteks.entityType,
        entityId: options.konteks.entityId,
        entityName: options.konteks.entityName,
      }
    : null;

  if (!options.continueCurrentSession) {
    const activeSess = ws.sessions.find((s) => s.id === ws.activeSessionId && !s.deletedAt && !s.archived);
    const activeMsgs = activeSess ? ws.messagesBySession[activeSess.id] ?? [] : [];
    const sameContext =
      activeSess &&
      ((!ctx && !activeSess.initialContext) ||
        (ctx &&
          activeSess.initialContext?.label === ctx.label &&
          activeSess.initialContext?.entityId === ctx.entityId));

    // Jika sesi aktif sekarang masih kosong, pakai ulang; jika sudah ada isi & konteks berbeda/baru, buat sesi baru berkonteks
    if (!activeSess || activeMsgs.length > 0 || !sameContext) {
      ws.createSession({
        initialContext: ctx,
        activate: true,
      });
    }
  }

  ws.setPendingPrefill({
    prompt: options.promptAwal?.trim() ?? '',
    contextLabel: ctx?.label,
    refs: options.refs ?? [],
    autoStartScan: Boolean(options.autoStartScan),
    initialContext: ctx,
    createdAt: Date.now(),
  });

  if (options.fullPage && options.navigateFn) {
    const sid = useChatWorkspaceStore.getState().activeSessionId;
    app.setCommandModalOpen(false);
    options.navigateFn(sid ? `/app/chat/${sid}` : '/app/chat');
    return;
  }

  app.setCommandModalOpen(true);
}
