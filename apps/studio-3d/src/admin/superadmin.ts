import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export type AdminRole = 'superadmin' | 'admin' | 'support' | 'user';

export interface TierModels {
  T1: string;
  T2: string;
  T3: string;
}

export interface AdminSettings {
  models: TierModels;
  fallback: TierModels;
  temperature: number;
  maxTokens: number;
  killSwitch: boolean;
  maintenance: boolean;
  announcement: string;
  renderEndpoint: string;
  renderModel: string;
}

export interface AuditEntry {
  at: string;
  actor: string;
  key: string;
  before: string;
  after: string;
}

export interface StoredAdmin {
  settings: AdminSettings;
  keyCipher: string | null;
  audit: AuditEntry[];
}

const DEFAULT_MODELS: TierModels = {
  T1: 'google/gemini-2.5-flash',
  T2: 'google/gemini-2.5-flash',
  T3: 'google/gemini-2.5-pro',
};

export function defaultAdminSettings(): AdminSettings {
  return {
    models: { ...DEFAULT_MODELS },
    fallback: { ...DEFAULT_MODELS },
    temperature: 0.2,
    maxTokens: 800,
    killSwitch: false,
    maintenance: false,
    announcement: '',
    renderEndpoint: '',
    renderModel: '',
  };
}

export function emptyStoredAdmin(): StoredAdmin {
  return { settings: defaultAdminSettings(), keyCipher: null, audit: [] };
}

export function parseStoredAdmin(raw: unknown): StoredAdmin {
  const base = emptyStoredAdmin();
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Partial<StoredAdmin>;
  const settings = body.settings && typeof body.settings === 'object' ? body.settings : base.settings;
  const models = settings.models && typeof settings.models === 'object' ? settings.models : base.settings.models;
  const fallback = settings.fallback && typeof settings.fallback === 'object' ? settings.fallback : base.settings.fallback;
  return {
    settings: {
      models: {
        T1: typeof models.T1 === 'string' && models.T1.trim() ? models.T1 : base.settings.models.T1,
        T2: typeof models.T2 === 'string' && models.T2.trim() ? models.T2 : base.settings.models.T2,
        T3: typeof models.T3 === 'string' && models.T3.trim() ? models.T3 : base.settings.models.T3,
      },
      fallback: {
        T1: typeof fallback.T1 === 'string' && fallback.T1.trim() ? fallback.T1 : base.settings.fallback.T1,
        T2: typeof fallback.T2 === 'string' && fallback.T2.trim() ? fallback.T2 : base.settings.fallback.T2,
        T3: typeof fallback.T3 === 'string' && fallback.T3.trim() ? fallback.T3 : base.settings.fallback.T3,
      },
      temperature: typeof settings.temperature === 'number' ? settings.temperature : base.settings.temperature,
      maxTokens: typeof settings.maxTokens === 'number' ? settings.maxTokens : base.settings.maxTokens,
      killSwitch: Boolean(settings.killSwitch),
      maintenance: Boolean(settings.maintenance),
      announcement: typeof settings.announcement === 'string' ? settings.announcement : '',
      renderEndpoint: typeof settings.renderEndpoint === 'string' ? settings.renderEndpoint : '',
      renderModel: typeof settings.renderModel === 'string' ? settings.renderModel : '',
    },
    keyCipher: typeof body.keyCipher === 'string' ? body.keyCipher : null,
    audit: Array.isArray(body.audit) ? body.audit.filter((entry) => entry && typeof entry.key === 'string').slice(-200) : [],
  };
}

export function canOpenSuperadmin(role: AdminRole): boolean {
  return role === 'superadmin';
}

export function roleFromClaims(claims: { role?: unknown } | null): AdminRole {
  const role = claims?.role;
  if (role === 'superadmin' || role === 'admin' || role === 'support' || role === 'user') return role;
  return 'user';
}

export function maskSecret(value: string): string {
  const clean = value.trim();
  if (!clean) return '';
  const tail = clean.slice(-4);
  return `****${tail}`;
}

export function totpCode(secret: string, nowMs: number, stepSec = 30): string {
  const counter = Math.floor(nowMs / 1000 / stepSec);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', secret).update(buf).digest();
  const offset = digest[digest.length - 1] & 0xf;
  const binary = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(binary).padStart(6, '0');
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function otpMatches(secret: string, code: string, nowMs: number): boolean {
  const given = code.trim();
  if (!/^\d{6}$/.test(given)) return false;
  return sameText(given, totpCode(secret, nowMs)) || sameText(given, totpCode(secret, nowMs - 30_000));
}

export function checkSuperadminLogin(input: {
  username: string;
  password: string;
  otp: string;
  expectUser: string;
  expectPassword: string;
  otpSecret: string | null;
  nowMs: number;
}): { ok: true } | { ok: false; error: string } {
  if (!input.expectPassword || input.username !== input.expectUser || !sameText(input.password, input.expectPassword)) {
    return { ok: false, error: 'Nama atau kata sandi salah.' };
  }
  if (input.otpSecret && !otpMatches(input.otpSecret, input.otp, input.nowMs)) {
    return { ok: false, error: 'Kode 2FA salah.' };
  }
  return { ok: true };
}

function cipherKey(secret: string): Buffer {
  return scryptSync(secret, 'intero-superadmin', 32);
}

export function encryptSecret(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cipherKey(secret), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${data.toString('base64url')}`;
}

export function decryptSecret(blob: string, secret: string): string | null {
  const [ivText, tagText, dataText] = blob.split('.');
  if (!ivText || !tagText || !dataText) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', cipherKey(secret), Buffer.from(ivText, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(dataText, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function clipModel(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const clean = value.trim().slice(0, 120);
  return clean || fallback;
}

function clipNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function patchStored(current: StoredAdmin, patch: unknown, actor: string, at: string, cipherSecret: string): StoredAdmin {
  const body = patch && typeof patch === 'object' ? patch as Record<string, unknown> : {};
  const next: StoredAdmin = {
    settings: {
      ...current.settings,
      models: { ...current.settings.models },
      fallback: { ...current.settings.fallback },
    },
    keyCipher: current.keyCipher,
    audit: current.audit.slice(-199),
  };
  const note = (key: string, before: string, after: string) => {
    if (before === after) return;
    next.audit.push({ at, actor, key, before, after });
  };
  const models = body.models && typeof body.models === 'object' ? body.models as Record<string, unknown> : null;
  if (models) {
    (['T1', 'T2', 'T3'] as const).forEach((tier) => {
      if (!(tier in models)) return;
      const after = clipModel(models[tier], next.settings.models[tier]);
      note(`models.${tier}`, next.settings.models[tier], after);
      next.settings.models[tier] = after;
    });
  }
  const fallback = body.fallback && typeof body.fallback === 'object' ? body.fallback as Record<string, unknown> : null;
  if (fallback) {
    (['T1', 'T2', 'T3'] as const).forEach((tier) => {
      if (!(tier in fallback)) return;
      const after = clipModel(fallback[tier], next.settings.fallback[tier]);
      note(`fallback.${tier}`, next.settings.fallback[tier], after);
      next.settings.fallback[tier] = after;
    });
  }
  if ('temperature' in body) {
    const after = clipNumber(body.temperature, next.settings.temperature, 0, 1);
    note('temperature', String(next.settings.temperature), String(after));
    next.settings.temperature = after;
  }
  if ('maxTokens' in body) {
    const after = Math.round(clipNumber(body.maxTokens, next.settings.maxTokens, 100, 4000));
    note('maxTokens', String(next.settings.maxTokens), String(after));
    next.settings.maxTokens = after;
  }
  if ('killSwitch' in body) {
    const after = Boolean(body.killSwitch);
    note('killSwitch', String(next.settings.killSwitch), String(after));
    next.settings.killSwitch = after;
  }
  if ('maintenance' in body) {
    const after = Boolean(body.maintenance);
    note('maintenance', String(next.settings.maintenance), String(after));
    next.settings.maintenance = after;
  }
  if ('announcement' in body) {
    const after = typeof body.announcement === 'string' ? body.announcement.trim().slice(0, 280) : next.settings.announcement;
    note('announcement', next.settings.announcement, after);
    next.settings.announcement = after;
  }
  if ('renderEndpoint' in body) {
    const after = typeof body.renderEndpoint === 'string' ? body.renderEndpoint.trim().slice(0, 300) : '';
    note('renderEndpoint', next.settings.renderEndpoint, after);
    next.settings.renderEndpoint = after;
  }
  if ('renderModel' in body) {
    const after = typeof body.renderModel === 'string' ? body.renderModel.trim().slice(0, 120) : '';
    note('renderModel', next.settings.renderModel, after);
    next.settings.renderModel = after;
  }
  if ('apiKey' in body) {
    const raw = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const before = current.keyCipher ? 'tersimpan' : 'kosong';
    if (!raw) {
      note('apiKey', before, 'kosong');
      next.keyCipher = null;
    } else {
      note('apiKey', before, maskSecret(raw));
      next.keyCipher = encryptSecret(raw, cipherSecret);
    }
  }
  return next;
}

export function publicAdminView(stored: StoredAdmin, cipherSecret: string): {
  settings: AdminSettings;
  apiKeyMask: string;
  audit: AuditEntry[];
} {
  const plain = stored.keyCipher ? decryptSecret(stored.keyCipher, cipherSecret) : null;
  return {
    settings: stored.settings,
    apiKeyMask: plain ? maskSecret(plain) : '',
    audit: stored.audit.slice(-50),
  };
}

export function resolveGateway(stored: StoredAdmin, env: {
  OPENROUTER_API_KEY?: string;
  cipherSecret: string;
}): { apiKey: string | null; models: TierModels; killed: boolean; temperature: number; maxTokens: number } {
  const override = stored.keyCipher ? decryptSecret(stored.keyCipher, env.cipherSecret) : null;
  return {
    apiKey: override || env.OPENROUTER_API_KEY || null,
    models: { ...stored.settings.models },
    killed: stored.settings.killSwitch,
    temperature: stored.settings.temperature,
    maxTokens: stored.settings.maxTokens,
  };
}

export interface AdminHttpResult {
  status: number;
  body: Record<string, unknown>;
}

export function handleAdminHttp(input: {
  method: string;
  role: AdminRole;
  actor: string;
  body?: unknown;
  stored: StoredAdmin;
  cipherSecret: string;
  now: string;
}): AdminHttpResult & { stored: StoredAdmin } {
  if (!canOpenSuperadmin(input.role)) {
    return { status: 403, body: { error: 'Hanya superadmin yang boleh membuka halaman ini.' }, stored: input.stored };
  }
  if (input.method === 'GET') {
    return { status: 200, body: publicAdminView(input.stored, input.cipherSecret), stored: input.stored };
  }
  if (input.method === 'PUT') {
    const stored = patchStored(input.stored, input.body, input.actor, input.now, input.cipherSecret);
    return { status: 200, body: publicAdminView(stored, input.cipherSecret), stored };
  }
  return { status: 405, body: { error: 'Metode tidak didukung.' }, stored: input.stored };
}
