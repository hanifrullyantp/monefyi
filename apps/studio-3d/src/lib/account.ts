import { isFroyekStudioMode, scopedStudioStorageKey } from './froyekBrand';

export interface SessionUser { id: string; email: string; name: string }
export interface Session { token: string; user: SessionUser }

const sessionKey = () => scopedStudioStorageKey('session');
const loggedInKey = () => scopedStudioStorageKey('isLoggedIn');
const userKey = () => scopedStudioStorageKey('user');
const activeKey = () => scopedStudioStorageKey('active_project');
const localCloudKey = () => scopedStudioStorageKey('local_cloud');

function read(store: Storage | undefined): Session | null {
  if (!store) return null;
  try {
    const raw = store.getItem(sessionKey()) ?? (!isFroyekStudioMode() ? store.getItem('intero_session') : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed?.token || !parsed.user?.id || !parsed.user.email) return null;
    return parsed;
  } catch { return null; }
}

export function getSession(): Session | null {
  // Di mode Froyek 3D Studio, autentikasi dikelola host Monefyi/Froyek (Supabase).
  // Sesi `kitchen_users` milik Intero dinonaktifkan penuh agar tidak terjadi auto-login lintas domain atau double-login.
  if (isFroyekStudioMode()) return null;
  if (typeof localStorage === 'undefined') return null;
  return read(localStorage) || (typeof sessionStorage !== 'undefined' ? read(sessionStorage) : null);
}

export function setSession(token: string, user: SessionUser, remember = true) {
  if (isFroyekStudioMode()) return;
  const payload = JSON.stringify({ token, user });
  const sk = sessionKey();
  localStorage.removeItem(sk);
  sessionStorage.removeItem(sk);
  (remember ? localStorage : sessionStorage).setItem(sk, payload);
  localStorage.setItem(loggedInKey(), 'true');
  localStorage.setItem(userKey(), JSON.stringify({ name: user.name, email: user.email, loginAt: new Date().toISOString() }));
  window.dispatchEvent(new Event('intero:session'));
}

export function clearSession() {
  try {
    const sk = sessionKey();
    localStorage.removeItem(sk);
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(sk);
    localStorage.removeItem(loggedInKey());
    localStorage.removeItem(userKey());
    if (!isFroyekStudioMode()) {
      localStorage.removeItem('intero_session');
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('intero_session');
      localStorage.removeItem('intero_isLoggedIn');
      localStorage.removeItem('intero_user');
    }
  } catch { /* storage blocked */ }
  clearActiveProject();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('intero:session'));
}

export interface ActiveProject { cloudId: string | null; localId: string | null }

export function getActiveProject(): ActiveProject {
  try {
    const raw = JSON.parse(localStorage.getItem(activeKey()) || 'null') as ActiveProject | null;
    return { cloudId: isFroyekStudioMode() ? null : (raw?.cloudId || null), localId: raw?.localId || null };
  } catch { return { cloudId: null, localId: null }; }
}

export function setActiveProject(next: Partial<ActiveProject>) {
  try {
    const cur = getActiveProject();
    const cloudId = isFroyekStudioMode() ? null : (next.cloudId === undefined ? cur.cloudId : next.cloudId);
    const localId = next.localId === undefined ? cur.localId : next.localId;
    localStorage.setItem(activeKey(), JSON.stringify({ cloudId, localId }));
  } catch { /* storage blocked */ }
}

export function clearActiveProject() {
  try { localStorage.removeItem(activeKey()); } catch { /* ignore */ }
}

export function rememberLocalCloud(localId: string, cloudId: string | null) {
  if (isFroyekStudioMode()) return;
  try {
    const key = localCloudKey();
    const map = JSON.parse(localStorage.getItem(key) || '{}') as Record<string, string>;
    if (cloudId) map[localId] = cloudId;
    else delete map[localId];
    localStorage.setItem(key, JSON.stringify(map));
  } catch { /* browser menolak storage */ }
}

export function cloudIdForLocal(localId: string): string | null {
  if (isFroyekStudioMode()) return null;
  try {
    const map = JSON.parse(localStorage.getItem(localCloudKey()) || '{}') as Record<string, string>;
    return map[localId] || null;
  } catch { return null; }
}
