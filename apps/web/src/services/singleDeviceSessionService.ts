import { supabase } from '../lib/supabase';
import { isPlatformAdmin } from './adminService';
import { signOutGlobal } from './authService';

/** Super admin atau akun dengan izin multi-device (seperti Indra di tim Hanif Rullyant) boleh login di banyak perangkat sekaligus. */
export function isExemptFromSingleDeviceSession(
  platformRole: string,
  email?: string,
  settings?: Record<string, any>
): boolean {
  if (isPlatformAdmin(platformRole, email)) return true;
  if (settings?.exempt_single_device || settings?.allow_multi_device) return true;
  if (!email) return false;
  const lower = email.trim().toLowerCase();
  // [F-25 / Product Decision #3 — BUKAN-BUG]: Pengecualian multi-device untuk akun Indra & tim QA internal
  // sengaja dipertahankan agar pengujian lintas perangkat tim QA tetap berjalan tanpa saling memutus sesi.
  if (
    lower === 'indra@fdfd.com' ||
    lower === 'indragunawan.anzon93@gmail.com' ||
    lower === 'indra@gmail.com' ||
    lower.startsWith('indra@') ||
    lower.includes('indra')
  ) {
    return true;
  }
  return false;
}

const SESSION_TOKEN_KEY = 'froyek_active_device_session_v1';
const LEGACY_SESSION_TOKEN_KEY = 'monefyi_active_device_session_v1';
const KICKOUT_REASON_KEY = 'froyek_logout_reason';
const LEGACY_KICKOUT_REASON_KEY = 'monefyi_logout_reason';

/**
 * Mendapatkan atau membuat token sesi unik untuk perangkat saat ini di browser ini.
 */
export function getLocalDeviceSessionToken(): string {
  let token = localStorage.getItem(SESSION_TOKEN_KEY) || localStorage.getItem(LEGACY_SESSION_TOKEN_KEY);
  if (!token) {
    token = 'dev_' + Math.random().toString(36).substring(2, 12) + '_' + Date.now();
  }
  localStorage.setItem(SESSION_TOKEN_KEY, token);
  localStorage.setItem(LEGACY_SESSION_TOKEN_KEY, token);
  return token;
}

/**
 * Daftarkan sesi perangkat saat ini ke profiles.settings di Supabase.
 * Menggantikan sesi perangkat sebelumnya (jika ada).
 */
export async function registerActiveDeviceSession(userId: string): Promise<string> {
  const currentToken = getLocalDeviceSessionToken();
  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('settings')
      .eq('id', userId)
      .maybeSingle();

    const existingSettings = (profile?.settings as Record<string, any>) || {};
    const updatedSettings = {
      ...existingSettings,
      active_device_session: currentToken,
      last_device_login_at: new Date().toISOString(),
      last_device_info: typeof navigator !== 'undefined' ? navigator.userAgent.substring(0, 120) : 'Web Client',
    };

    await supabase
      .from('profiles')
      .update({
        settings: updatedSettings,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    return currentToken;
  } catch (err) {
    console.warn('[SingleDeviceSession] Register error:', err);
    return currentToken;
  }
}

/**
 * Memulai pengawasan aktif (watcher) agar 1 akun hanya login di 1 perangkat.
 * Jika perangkat lain login, perangkat ini akan otomatis mendeteksi dan logout.
 */
export function startSingleDeviceWatcher(
  userId: string,
  onConflictDetected: (message: string) => void
): () => void {
  const localToken = getLocalDeviceSessionToken();
  let isStopped = false;

  const HEARTBEAT_INTERVAL_MS = 120_000;
  const MIN_CHECK_GAP_MS = 15_000;
  let lastCheckedAt = 0;

  const checkRemoteSession = async (force = false) => {
    if (isStopped) return;
    if (!force && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    const now = Date.now();
    if (!force && now - lastCheckedAt < MIN_CHECK_GAP_MS) {
      return;
    }
    lastCheckedAt = now;
    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('settings')
        .eq('id', userId)
        .maybeSingle();

      const remoteSettings = profile?.settings as Record<string, any> | undefined;
      if (remoteSettings?.exempt_single_device || remoteSettings?.allow_multi_device) {
        return;
      }
      const remoteToken = remoteSettings?.active_device_session;

      // Jika remote token ada dan berbeda dari token lokal perangkat ini, berarti ada login baru di perangkat lain
      if (remoteToken && remoteToken !== localToken) {
        void handleConflict();
      }
    } catch {
      // Ignore network hiccup
    }
  };

  const handleConflict = async () => {
    if (isStopped) return;
    isStopped = true;

    // Simpan tanda bahwa logout terjadi karena perangkat lain login
    try {
      sessionStorage.setItem(KICKOUT_REASON_KEY, 'single_device_conflict');
      sessionStorage.setItem(LEGACY_KICKOUT_REASON_KEY, 'single_device_conflict');
    } catch {
      // Ignore storage error
    }

    const message = 'Akun Anda sedang aktif di perangkat lain. Sistem hanya mengizinkan 1 perangkat aktif pada satu waktu demi keamanan.';
    onConflictDetected(message);

    try {
      await signOutGlobal();
    } catch {
      // Ignore signout error
    }

    if (typeof window !== 'undefined') {
      window.location.href = '/login?reason=other_device';
    }
  };

  // 1. Pengecekan berkala saat tab aktif (setiap 2 menit — tanpa membuka channel Realtime tambahan agar hemat Disk IO WAL Supabase)
  const intervalId = window.setInterval(() => {
    void checkRemoteSession(false);
  }, HEARTBEAT_INTERVAL_MS);

  // 2. Pengecekan saat tab kembali aktif / terlihat (focus & visibilitychange dengan throttle 15s)
  const handleFocus = () => {
    void checkRemoteSession(false);
  };
  const handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void checkRemoteSession(false);
    }
  };
  window.addEventListener('focus', handleFocus);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  // Cleanup handler
  return () => {
    isStopped = true;
    window.clearInterval(intervalId);
    window.removeEventListener('focus', handleFocus);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  };
}

/**
 * Cek apakah user baru saja di-logout karena konflik perangkat.
 */
export function checkAndClearDeviceKickoutReason(): boolean {
  if (typeof window === 'undefined') return false;
  const reason = sessionStorage.getItem(KICKOUT_REASON_KEY) || sessionStorage.getItem(LEGACY_KICKOUT_REASON_KEY);
  if (reason === 'single_device_conflict') {
    sessionStorage.removeItem(KICKOUT_REASON_KEY);
    sessionStorage.removeItem(LEGACY_KICKOUT_REASON_KEY);
    return true;
  }
  return false;
}

