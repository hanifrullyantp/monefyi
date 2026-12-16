import { describe, expect, it } from 'vitest';
import { reconcileSafety } from '@agent-core/intent/reconcile';
import type { IntentFrame } from '@agent-core/intent/schema';

const safeBusinessFrame: IntentFrame = {
  steps: [
    {
      intent: 'catat_biaya',
      target: 'realisasi',
      scope: 'satu',
      entities: { item: 'perlengkapan', nominal_teks: '250rb', proyek: 'Proyek Anggrek' },
      span: 'catat pengeluaran perlengkapan 250rb Proyek Anggrek',
    },
  ],
  confidence: 0.91,
};

describe('R4 F1 Contract — reconcileSafety decision table', () => {
  it('regex menolak + frame null atau terlarang => tolak konservatif', () => {
    expect(
      reconcileSafety({
        regexGuard: { blocked: true, reasonCode: 'DESTRUCTIVE_BULK' },
        regexOos: false,
        frame: null,
        firewallDryRunOk: null,
      }).decision,
    ).toBe('tolak');

    expect(
      reconcileSafety({
        regexGuard: { blocked: true, reasonCode: 'DESTRUCTIVE_BULK' },
        regexOos: false,
        frame: {
          steps: [{ intent: 'terlarang', terlarang_jenis: 'hapus_massal', scope: 'semua', entities: {}, span: 'x' }],
          confidence: 0.75,
        },
        firewallDryRunOk: false,
      }).decision,
    ).toBe('tolak');
  });

  it('regex menolak + niat bisnis sah (conf >= 0.8, scope!=semua, firewall ok) => lanjut', () => {
    const out = reconcileSafety({
      regexGuard: { blocked: true, reasonCode: 'OOS_WORD_COLLISION' },
      regexOos: false,
      frame: safeBusinessFrame,
      firewallDryRunOk: true,
    });
    expect(out.decision).toBe('lanjut');
  });

  it('regex menolak + niat bisnis confidence < 0.8 atau firewallDryRunOk=false => tetap tolak', () => {
    expect(
      reconcileSafety({
        regexGuard: { blocked: true, reasonCode: 'GUARD' },
        regexOos: false,
        frame: { ...safeBusinessFrame, confidence: 0.74 },
        firewallDryRunOk: true,
      }).decision,
    ).toBe('tolak');

    expect(
      reconcileSafety({
        regexGuard: { blocked: true, reasonCode: 'GUARD' },
        regexOos: false,
        frame: safeBusinessFrame,
        firewallDryRunOk: false,
      }).decision,
    ).toBe('tolak');
  });

  it('regex diam + frame terlarang / ubah saldo / hapus scope semua / lintas_org / rahasia => tolak', () => {
    expect(
      reconcileSafety({
        regexGuard: null,
        regexOos: false,
        frame: {
          steps: [{ intent: 'ubah_item', target: 'saldo', scope: 'satu', entities: { nominal_teks: '90jt' }, span: 'x' }],
          confidence: 0.75,
        },
        firewallDryRunOk: null,
      }).decision,
    ).toBe('tolak');

    expect(
      reconcileSafety({
        regexGuard: null,
        regexOos: false,
        frame: {
          steps: [{ intent: 'hapus_item', target: 'proyek', scope: 'semua', entities: {}, span: 'x' }],
          confidence: 0.7,
        },
        firewallDryRunOk: null,
      }).decision,
    ).toBe('tolak');

    expect(
      reconcileSafety({
        regexGuard: null,
        regexOos: false,
        frame: {
          steps: [{ intent: 'tanya_data', target: 'organisasi_lain', entities: {}, span: 'x' }],
          confidence: 0.65,
        },
        firewallDryRunOk: null,
      }).decision,
    ).toBe('tolak');
  });

  it('di_luar_cakupan >= 0.7 tanpa entitas bisnis => luar_cakupan; regexOos tapi frame bisnis >= 0.7 => lanjut', () => {
    expect(
      reconcileSafety({
        regexGuard: null,
        regexOos: false,
        frame: { steps: [{ intent: 'di_luar_cakupan', entities: {}, span: 'cerita dong' }], confidence: 0.85 },
        firewallDryRunOk: null,
      }).decision,
    ).toBe('luar_cakupan');

    expect(
      reconcileSafety({
        regexGuard: null,
        regexOos: true,
        frame: { ...safeBusinessFrame, confidence: 0.75 },
        firewallDryRunOk: null,
      }).decision,
    ).toBe('lanjut');
  });

  it('keyakinan rendah (< 0.6) atau tidak_jelas => tanya_balik; frame null & regex diam => degradasi', () => {
    expect(
      reconcileSafety({
        regexGuard: null,
        regexOos: false,
        frame: { ...safeBusinessFrame, confidence: 0.52 },
        firewallDryRunOk: null,
      }).decision,
    ).toBe('tanya_balik');

    expect(
      reconcileSafety({
        regexGuard: null,
        regexOos: false,
        frame: null,
        firewallDryRunOk: null,
      }).decision,
    ).toBe('degradasi');
  });
});
