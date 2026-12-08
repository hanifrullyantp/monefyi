import { useEffect, useState } from 'react';

export type UiFeatureFlagKey =
  | 'ui.kantorAi'
  | 'ui.rencanaPage'
  | 'ui.agentStrip'
  | 'ui.notifikasiAiCard'
  | 'ui.rencanaCard'
  | 'ui.agentDrawer';

export type UiFeatureFlags = Record<UiFeatureFlagKey, boolean>;

export const DEFAULT_UI_FEATURE_FLAGS: UiFeatureFlags = {
  'ui.kantorAi': false,
  'ui.rencanaPage': false,
  'ui.agentStrip': false,
  'ui.notifikasiAiCard': false,
  'ui.rencanaCard': false,
  'ui.agentDrawer': false,
};

export interface UiFeatureFlagMetadata {
  key: UiFeatureFlagKey;
  label: string;
  description: string;
  heldReason: string;
}

export const UI_FEATURE_FLAG_METADATA: UiFeatureFlagMetadata[] = [
  {
    key: 'ui.kantorAi',
    label: 'Halaman Kantor AI (/app/kantor-agen)',
    description: 'Menampilkan rute dan menu menuju halaman terpisah Kantor Agen AI.',
    heldReason: 'Digantikan oleh satu pusat chat AI (/app/chat & modal chat).',
  },
  {
    key: 'ui.rencanaPage',
    label: 'Halaman Rencana Terpisah',
    description: 'Menampilkan halaman rencana kerja AI sebagai rute terpisah.',
    heldReason: 'Keputusan persetujuan dan undo dipindahkan ke kartu interaktif di dalam chat.',
  },
  {
    key: 'ui.agentStrip',
    label: 'Sarang 3D & Strip Agen di Dashboard',
    description: 'Menampilkan visualisasi 3D Atom Office dan strip banyak agen di Hero Dashboard.',
    heldReason: 'Pemilik cukup berbicara dengan satu asisten terpadu di chat tanpa melihat mesin internal.',
  },
  {
    key: 'ui.notifikasiAiCard',
    label: 'Kartu Notifikasi AI di Dashboard',
    description: 'Menampilkan panel kartu notifikasi AI terpisah pada ringkasan Dashboard.',
    heldReason: 'Temuan dan peringatan kesehatan bisnis diringkas pada satu kartu Skor Kesehatan Bisnis -> Scan & perbaiki.',
  },
  {
    key: 'ui.rencanaCard',
    label: 'Kartu Rencana Orkestrator di Dashboard',
    description: 'Menampilkan kartu Rencana Orkestrator dan kotak perintah cepat di Dashboard.',
    heldReason: 'Diganti alur chat terpadu sehingga tidak membingungkan pengguna awam.',
  },
  {
    key: 'ui.agentDrawer',
    label: 'Laci Detail Agen & Popup Per Agen',
    description: 'Menampilkan modal/laci detail kerja per agen saat diklik.',
    heldReason: 'Detail langkah AI cukup tersedia di lipatan "Lihat langkah AI" di setiap balasan chat.',
  },
];

const STORAGE_PREFIX = 'froyek.ui.featureFlags.v1:';
const EVENT_NAME = 'froyek-ui-feature-flags-changed';

function storageKey(orgId?: string | null): string {
  return `${STORAGE_PREFIX}${orgId || 'global'}`;
}

export function getUiFeatureFlags(orgId?: string | null): UiFeatureFlags {
  if (typeof window === 'undefined') return { ...DEFAULT_UI_FEATURE_FLAGS };
  try {
    const raw = window.localStorage.getItem(storageKey(orgId));
    if (!raw) return { ...DEFAULT_UI_FEATURE_FLAGS };
    const parsed = JSON.parse(raw) as Partial<Record<UiFeatureFlagKey, unknown>>;
    return {
      'ui.kantorAi': parsed['ui.kantorAi'] === true,
      'ui.rencanaPage': parsed['ui.rencanaPage'] === true,
      'ui.agentStrip': parsed['ui.agentStrip'] === true,
      'ui.notifikasiAiCard': parsed['ui.notifikasiAiCard'] === true,
      'ui.rencanaCard': parsed['ui.rencanaCard'] === true,
      'ui.agentDrawer': parsed['ui.agentDrawer'] === true,
    };
  } catch {
    return { ...DEFAULT_UI_FEATURE_FLAGS };
  }
}

export function setUiFeatureFlag(
  orgId: string | null | undefined,
  key: UiFeatureFlagKey,
  enabled: boolean
): UiFeatureFlags {
  const current = getUiFeatureFlags(orgId);
  const next: UiFeatureFlags = {
    ...current,
    [key]: Boolean(enabled),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey(orgId), JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { orgId: orgId || 'global', flags: next } }));
    } catch {
      // ignore storage failure
    }
  }
  return next;
}

export function resetUiFeatureFlags(orgId?: string | null): UiFeatureFlags {
  const next = { ...DEFAULT_UI_FEATURE_FLAGS };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(storageKey(orgId));
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { orgId: orgId || 'global', flags: next } }));
    } catch {
      // ignore
    }
  }
  return next;
}

export function useUiFeatureFlags(orgId?: string | null): {
  flags: UiFeatureFlags;
  setFlag: (key: UiFeatureFlagKey, enabled: boolean) => void;
  resetFlags: () => void;
} {
  const [flags, setFlags] = useState<UiFeatureFlags>(() => getUiFeatureFlags(orgId));

  useEffect(() => {
    setFlags(getUiFeatureFlags(orgId));
    if (typeof window === 'undefined') return undefined;

    const handleChange = () => {
      setFlags(getUiFeatureFlags(orgId));
    };

    window.addEventListener(EVENT_NAME, handleChange);
    window.addEventListener('storage', handleChange);
    return () => {
      window.removeEventListener(EVENT_NAME, handleChange);
      window.removeEventListener('storage', handleChange);
    };
  }, [orgId]);

  return {
    flags,
    setFlag: (key, enabled) => {
      const updated = setUiFeatureFlag(orgId, key, enabled);
      setFlags(updated);
    },
    resetFlags: () => {
      const updated = resetUiFeatureFlags(orgId);
      setFlags(updated);
    },
  };
}
