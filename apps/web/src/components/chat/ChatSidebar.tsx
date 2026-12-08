import React, { useMemo, useState } from 'react';
import {
  Archive,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { PersistentChatSession } from '../../lib/chat/chatBlocks';
import { groupSessionsByRecency } from '../../services/chatWorkspaceService';

interface ChatSidebarProps {
  sessions: PersistentChatSession[];
  activeSessionId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectSession: (sessionId: string) => void;
  onNewChat: () => void;
  onRenameSession: (sessionId: string, newTitle: string) => void;
  onTogglePin: (sessionId: string) => void;
  onArchiveSession: (sessionId: string, archived: boolean) => void;
  onSoftDeleteSession: (sessionId: string) => void;
  onRestoreSession: (sessionId: string) => void;
  onOpenSettings: () => void;
  onCloseMobile?: () => void;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({
  sessions,
  activeSessionId,
  searchQuery,
  onSearchChange,
  onSelectSession,
  onNewChat,
  onRenameSession,
  onTogglePin,
  onArchiveSession,
  onSoftDeleteSession,
  onRestoreSession,
  onOpenSettings,
  onCloseMobile,
}) => {
  const [menuSessionId, setMenuSessionId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [showTrash, setShowTrash] = useState(false);

  const visibleSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (showTrash) return Boolean(s.deletedAt) || s.archived;
      if (s.deletedAt || s.archived) return false;
      if (!q) return true;
      return s.title.toLowerCase().includes(q) || (s.rollingSummary || '').toLowerCase().includes(q);
    });
  }, [sessions, searchQuery, showTrash]);

  const groups = useMemo(() => {
    if (showTrash) return [{ label: 'Arsip & Terhapus (30 hari)', items: visibleSessions }];
    return groupSessionsByRecency(visibleSessions);
  }, [visibleSessions, showTrash]);

  const trashCount = useMemo(
    () => sessions.filter((s) => Boolean(s.deletedAt) || s.archived).length,
    [sessions]
  );

  return (
    <aside
      aria-label="Daftar percakapan AI"
      className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950"
    >
      <div className="flex items-center justify-between gap-2 p-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile?.();
          }}
          className="flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 shadow-sm hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          <span>Chat baru</span>
        </button>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup daftar chat"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 lg:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="px-3 pb-2">
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Cari percakapan…"
            aria-label="Cari percakapan"
            className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-1">
        {groups.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {showTrash ? 'Belum ada chat di arsip atau tempat sampah.' : 'Belum ada percakapan tersimpan.'}
          </div>
        ) : (
          groups.map((grp) => (
            <div key={grp.label} className="mb-3">
              <div className="px-2 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {grp.label}
              </div>
              <ul className="space-y-0.5">
                {grp.items.map((sess) => {
                  const isActive = sess.id === activeSessionId;
                  const isRenaming = renamingId === sess.id;
                  return (
                    <li key={sess.id} className="group relative">
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renameDraft.trim()) onRenameSession(sess.id, renameDraft.trim());
                            setRenamingId(null);
                          }}
                          className="flex items-center gap-1 px-1 py-1"
                        >
                          <input
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => {
                              if (renameDraft.trim()) onRenameSession(sess.id, renameDraft.trim());
                              setRenamingId(null);
                            }}
                            className="w-full rounded border border-blue-400 bg-white px-2 py-1 text-xs text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white"
                          />
                        </form>
                      ) : (
                        <div
                          className={`flex items-center rounded-lg px-2 py-1.5 text-xs transition ${
                            isActive
                              ? 'bg-blue-50 font-semibold text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                              : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSession(sess.id);
                              onCloseMobile?.();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-inherit"
                          >
                            {sess.pinned && <Pin className="h-3 w-3 shrink-0 text-blue-600" />}
                            <span className="truncate">{sess.title || 'Chat baru'}</span>
                          </button>

                          {showTrash ? (
                            <button
                              type="button"
                              onClick={() => onRestoreSession(sess.id)}
                              title="Pulihkan percakapan"
                              className="ml-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:text-blue-300"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Pulihkan
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Opsi untuk ${sess.title}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setMenuSessionId(menuSessionId === sess.id ? null : sess.id);
                              }}
                              className="ml-1 rounded p-1 text-slate-400 opacity-80 hover:bg-slate-200 hover:text-slate-700 group-hover:opacity-100 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                            >
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}

                      {menuSessionId === sess.id && !showTrash && (
                        <div className="absolute right-1 top-8 z-30 w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() => {
                              setMenuSessionId(null);
                              setRenamingId(sess.id);
                              setRenameDraft(sess.title);
                            }}
                            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Ganti nama
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuSessionId(null);
                              onTogglePin(sess.id);
                            }}
                            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pin className="h-3.5 w-3.5" /> {sess.pinned ? 'Lepas sematan' : 'Sematkan'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuSessionId(null);
                              onArchiveSession(sess.id, !sess.archived);
                            }}
                            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Archive className="h-3.5 w-3.5" /> Arsipkan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuSessionId(null);
                              onSoftDeleteSession(sess.id);
                            }}
                            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Hapus (30 hari)
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      <div className="space-y-1 border-t border-slate-200 p-2.5 dark:border-slate-800">
        {trashCount > 0 && (
          <button
            type="button"
            onClick={() => setShowTrash(!showTrash)}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <span>{showTrash ? 'Kembali ke chat aktif' : 'Arsip & terhapus'}</span>
            <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-slate-800">
              {trashCount}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Settings className="h-4 w-4 text-slate-500" />
          <span>Pengaturan AI</span>
        </button>
      </div>
    </aside>
  );
};
