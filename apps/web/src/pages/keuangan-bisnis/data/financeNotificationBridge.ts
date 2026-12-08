/**
 * Bridge notifikasi Keuangan Bisnis (BizFinance) ke NotificationPanel utama Froyek (`appStore`).
 *
 * - Memakai ID berprefiks `bizfin:` agar tidak bertabrakan dengan UUID `planner_notifications`.
 * - Status baca disimpan di `localStorage` (`froyek-bizfin-read-notif`) tanpa memanggil RPC UUID.
 */
import { useAppStore, type Notification } from '../../../store/appStore';
import type { GroupedFinanceNotif } from './dbAdapter';

export const BIZFIN_READ_KEY = 'froyek-bizfin-read-notif';
export const BIZFIN_NOTIF_PREFIX = 'bizfin:';
export const BIZFIN_NOTIF_READ_EVENT = 'froyek:bizfin-notif-read';

export function isFinanceNotificationId(id: string): boolean {
  return String(id || '').startsWith(BIZFIN_NOTIF_PREFIX);
}

export function loadReadFinanceNotificationIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(BIZFIN_READ_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function markFinanceNotificationIdsRead(ids: string[]): Set<string> {
  const next = loadReadFinanceNotificationIds();
  let changed = false;
  for (const id of ids) {
    if (isFinanceNotificationId(id) && !next.has(id)) {
      next.add(id);
      changed = true;
    }
  }
  if (typeof window !== 'undefined' && changed) {
    try {
      window.localStorage.setItem(BIZFIN_READ_KEY, JSON.stringify(Array.from(next).slice(-200)));
      window.dispatchEvent(new CustomEvent(BIZFIN_NOTIF_READ_EVENT, { detail: Array.from(next) }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function toAppStoreNotification(item: GroupedFinanceNotif): Notification {
  return {
    id: item.id,
    type: item.tipe === 'urgent' ? 'alert' : item.tipe === 'warning' ? 'recommendation' : 'update',
    title: item.title,
    message: item.pesan,
    read: item.dibaca,
    created_at: `${item.tanggal}T00:00:00.000Z`,
    action_url: item.action_url,
    priority: item.priority,
  };
}

export function syncFinanceNotificationsToAppStore(items: GroupedFinanceNotif[]): void {
  const store = useAppStore.getState();
  const nonFinance = store.notifications.filter(n => !isFinanceNotificationId(n.id));
  const readIds = loadReadFinanceNotificationIds();
  const financeMapped = items.map(item =>
    toAppStoreNotification({
      ...item,
      dibaca: item.dibaca || readIds.has(item.id),
    }),
  );
  store.setNotifications([...financeMapped, ...nonFinance]);
}

