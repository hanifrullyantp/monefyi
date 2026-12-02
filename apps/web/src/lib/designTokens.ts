/**
 * Froyek Design Tokens — Canonical RAB Architectural Studio System
 * Sumber kebenaran visual (selaras dengan modul-rab-arena):
 * - Font: Inter (400, 500, 600, 700, 800) + font-feature-settings cv02..cv11
 * - Canvas: #F4F7F5, Kartu putih #FFFFFF, Border #E5EAE8 (hover #C9D9CC)
 * - Radius: kartu studio 18px, list/mini 14px, tombol/input 12px, segmented track 10px, chip 999px
 * - Teks: heading studio #162B23, utama #0F172A, sekunder #5B6B7A, label #8A99A6
 * - Aksen utama: Architectural Emerald #157F5F (hover #11694F, deep #064E3B)
 */

export const DESIGN_TOKENS = {
  colors: {
    bgPage: '#F4F7F5',
    cardBg: '#FFFFFF',
    subtleSurface: '#F8FAF9',
    softTrack: '#E9EEEA',
    border: '#E5EAE8',
    line: '#E5EAE8',
    lineHover: '#C9D9CC',
    studioInk: '#162B23',
    textPrimary: '#0F172A',
    textSecondary: '#5B6B7A',
    textMuted: '#8A99A6',

    // Produk & aksen semantik (RAB Architectural Studio)
    planner: '#157F5F',
    estimator: '#157F5F',
    accentDeep: '#064E3B',
    accentSoft: '#EAF7F1',
    accentBorder: '#A7D7C6',
    finance: '#1D4ED8',
    purple: '#7C3AED',
    amber: '#F59E0B',
    danger: '#EF4444',
    success: '#10B981',
  },

  gradients: {
    greenHero: 'linear-gradient(115deg, #064B36 0%, #075D43 56%, #1C7453 100%)',
    blueHero: 'linear-gradient(115deg, #1E3A8A 0%, #1D4ED8 60%, #2563EB 100%)',
    purpleHero: 'linear-gradient(115deg, #4C1D95 0%, #6D28D9 60%, #7C3AED 100%)',
    orangeHero: 'linear-gradient(115deg, #9A3412 0%, #B45309 55%, #D97706 100%)',
    tealHero: 'linear-gradient(115deg, #115E59 0%, #0F766E 55%, #157F5F 100%)',
  },

  shadows: {
    soft: '0 1px 2px rgba(15, 23, 42, 0.03), 0 8px 24px -16px rgba(15, 23, 42, 0.18)',
    green: '0 10px 24px -14px rgba(6, 78, 59, 0.55)',
    blue: '0 10px 24px -14px rgba(29, 78, 216, 0.45)',
    purple: '0 10px 24px -14px rgba(109, 40, 217, 0.45)',
    orange: '0 10px 24px -14px rgba(180, 83, 9, 0.45)',
    teal: '0 10px 24px -14px rgba(15, 118, 110, 0.45)',
  },

  health: {
    onTrack: {
      color: '#10B981',
      bg: '#ECFDF5',
      border: '#BBF7D0',
      text: '#047857',
      label: 'On track',
    },
    atRisk: {
      color: '#F59E0B',
      bg: '#FFFBEB',
      border: '#FDE68A',
      text: '#B45309',
      label: 'At risk',
    },
    behind: {
      color: '#EF4444',
      bg: '#FEF2F2',
      border: '#FECACA',
      text: '#B91C1C',
      label: 'Behind',
    },
  },

  radius: {
    studioCard: '18px',
    listCard: '14px',
    dashboardCard: '18px',
    button: '12px',
    chip: '999px',
  },
} as const;

