import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatActivityDateTime,
  formatFriendlyUserName,
  humanizeActivityLabel,
} from '../honestNumberFormat';
import {
  HOMEPAGE_REQUIRED_METRIC_IDS,
  METRIC_REGISTRY,
} from '../metricRegistry';

describe('UX gates: humanized copy, SafeDecisionCard & LogPanel dedup wiring', () => {
  it('humanizes raw function names and email-like usernames for lay users', () => {
    expect(humanizeActivityLabel('buat_tugas_tindak_lanjut')).toBe('Membuat tugas tindak lanjut');
    expect(humanizeActivityLabel('tagih_piutang')).toBe('Menyiapkan pengingat tagihan pelanggan');
    expect(formatFriendlyUserName('hanif.rullyant.')).toBe('Hanif');
    expect(formatFriendlyUserName('Bu Rina')).toBe('Bu Rina');
    expect(formatActivityDateTime('2026-12-06T16:22:00Z')).toMatch(/\d+.*\./);
  });

  it('keeps METRIC_REGISTRY complete for all homepage required metrics', () => {
    for (const id of HOMEPAGE_REQUIRED_METRIC_IDS) {
      const def = METRIC_REGISTRY[id];
      expect(def).toBeDefined();
      expect(def.formulaPlain.length).toBeGreaterThan(10);
    }
    expect(METRIC_REGISTRY.business_tidiness_score).toBeDefined();
    expect(METRIC_REGISTRY.business_tidiness_impact_rp).toBeDefined();
  });

  it('enforces SafeDecisionCard 3-second layout & LogPanel deduplication in Dashboard UI', () => {
    const safeCardPath = path.resolve(
      __dirname,
      '../../../components/dashboard/SafeDecisionCard.tsx',
    );
    const workspacePath = path.resolve(
      __dirname,
      '../../../components/dashboard/futuristic/Workspace.tsx',
    );
    const safeCardSrc = fs.readFileSync(safeCardPath, 'utf8');
    const workspaceSrc = fs.readFileSync(workspacePath, 'utf8');

    expect(safeCardSrc).not.toContain('Setujui &');
    expect(safeCardSrc).not.toContain('Kenapa ini butuh izin Anda?');
    expect(safeCardSrc).toContain('Tidak mengirim pesan');
    expect(safeCardSrc).toContain('Yang akan dilakukan');
    expect(workspaceSrc).toContain('buildDeduplicatedActivityRows');
  });
});
