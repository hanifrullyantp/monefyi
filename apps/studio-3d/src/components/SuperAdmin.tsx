import { useEffect, useState } from 'react';

interface TierModels { T1: string; T2: string; T3: string }
interface AuditEntry { at: string; actor: string; key: string; before: string; after: string }
interface AdminPayload {
  settings: {
    models: TierModels;
    fallback: TierModels;
    temperature: number;
    maxTokens: number;
    killSwitch: boolean;
    maintenance: boolean;
    announcement: string;
    renderEndpoint: string;
    renderModel: string;
  };
  apiKeyMask: string;
  audit: AuditEntry[];
}

const empty = (): AdminPayload['settings'] => ({
  models: { T1: '', T2: '', T3: '' },
  fallback: { T1: '', T2: '', T3: '' },
  temperature: 0.2,
  maxTokens: 800,
  killSwitch: false,
  maintenance: false,
  announcement: '',
  renderEndpoint: '',
  renderModel: '',
});

export function SuperAdmin() {
  const [authed, setAuthed] = useState(false);
  const [username, setUsername] = useState('superadmin');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [settings, setSettings] = useState(empty);
  const [apiKey, setApiKey] = useState('');
  const [apiKeyMask, setApiKeyMask] = useState('');
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const applyPayload = (payload: AdminPayload) => {
    setSettings({ ...empty(), ...payload.settings });
    setApiKeyMask(payload.apiKeyMask || '');
    setAudit(payload.audit || []);
    setApiKey('');
  };

  useEffect(() => {
    fetch('/api/3d/admin').then(async (res) => {
      if (!res.ok) return;
      applyPayload(await res.json() as AdminPayload);
      setAuthed(true);
    }).catch(() => {});
  }, []);

  const login = async () => {
    setError('');
    try {
      const res = await fetch('/api/3d/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, otp }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body.error || 'Masuk gagal.'); return; }
      const next = await fetch('/api/3d/admin');
      if (!next.ok) { setError('Sesi tidak diterima.'); return; }
      applyPayload(await next.json() as AdminPayload);
      setAuthed(true);
    } catch {
      setError('Server admin belum bisa dihubungi.');
    }
  };

  const save = async () => {
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/3d/admin', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiKey.trim() ? { ...settings, apiKey: apiKey.trim() } : settings),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body.error || 'Simpan gagal.'); return; }
      applyPayload(body as AdminPayload);
      setNotice('Tersimpan. Permintaan AI berikutnya memakai model ini.');
    } catch {
      setError('Server admin belum bisa dihubungi.');
    }
  };

  const field = (label: string, value: string, onChange: (value: string) => void, type = 'text') => (
    <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
      <span>{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', background: 'var(--bg-panel)', color: 'var(--text-primary)' }} />
    </label>
  );

  return (
    <main style={{ minHeight: '100dvh', background: 'var(--bg-main)', color: 'var(--text-primary)', padding: 24 }}>
      <div style={{ maxWidth: 720, margin: '0 auto', display: 'grid', gap: 16 }}>
        <h1 style={{ fontSize: 22, fontWeight: 650 }}>Super Admin</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>Pengaturan AI editor. Isi proyek dan teks perintah pengguna tidak ditampilkan.</p>
        {error && <p style={{ color: '#B42318' }}>{error}</p>}
        {notice && <p style={{ color: 'var(--brand-primary)' }}>{notice}</p>}
        {!authed ? (
          <form style={{ display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); void login(); }}>
            {field('Nama', username, setUsername)}
            {field('Kata sandi', password, setPassword, 'password')}
            {field('Kode 2FA', otp, setOtp)}
            <button type="submit" style={{ background: 'var(--brand-primary)', color: '#fff', border: 0, borderRadius: 8, padding: '10px 14px' }}>Masuk</button>
          </form>
        ) : (
          <form style={{ display: 'grid', gap: 12 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
            {field('Model T1', settings.models.T1, (T1) => setSettings({ ...settings, models: { ...settings.models, T1 } }))}
            {field('Model T2', settings.models.T2, (T2) => setSettings({ ...settings, models: { ...settings.models, T2 } }))}
            {field('Model T3', settings.models.T3, (T3) => setSettings({ ...settings, models: { ...settings.models, T3 } }))}
            {field('Endpoint render', settings.renderEndpoint, (renderEndpoint) => setSettings({ ...settings, renderEndpoint }))}
            {field('Model render', settings.renderModel, (renderModel) => setSettings({ ...settings, renderModel }))}
            {field('Kunci API baru', apiKey, setApiKey, 'password')}
            <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Kunci tersimpan: {apiKeyMask || 'belum ada, memakai environment'}</p>
            <label style={{ display: 'flex', gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={settings.killSwitch} onChange={(e) => setSettings({ ...settings, killSwitch: e.target.checked })} />
              Matikan AI model
            </label>
            <button type="submit" style={{ background: 'var(--brand-primary)', color: '#fff', border: 0, borderRadius: 8, padding: '10px 14px', justifySelf: 'start' }}>Simpan</button>
            <h2 style={{ fontSize: 16 }}>Catatan perubahan</h2>
            <ul style={{ display: 'grid', gap: 6, fontSize: 13, padding: 0, listStyle: 'none' }}>
              {audit.length === 0 && <li>Belum ada perubahan.</li>}
              {audit.map((entry, index) => (
                <li key={`${entry.at}-${index}`}>{entry.at} · {entry.actor} · {entry.key}: {entry.before} → {entry.after}</li>
              ))}
            </ul>
          </form>
        )}
      </div>
    </main>
  );
}
