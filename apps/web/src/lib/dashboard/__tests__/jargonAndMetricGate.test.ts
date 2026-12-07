import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatActivityDateTime,
  formatFriendlyUserName,
  humanizeActivityLabel,
} from '../honestNumberFormat';
import { HOMEPAGE_REQUIRED_METRIC_IDS } from '../metricRegistry';

describe('UX P1 gates: humanized copy & homepage <Metric> coverage', () => {
  it('humanizes raw function names and email-like usernames for lay users', () => {
    expect(humanizeActivityLabel('buat_tugas_tindak_lanjut')).toBe('Membuat tugas tindak lanjut');
    expect(humanizeActivityLabel('tagih_piutang')).toBe('Menyiapkan pengingat tagihan pelanggan');
    expect(formatFriendlyUserName('hanif.rullyant.')).toBe('Hanif');
    expect(formatFriendlyUserName('Bu Rina')).toBe('Bu Rina');
    expect(formatActivityDateTime('2026-12-06T16:22:00Z')).toMatch(/\d+.*\./);
  });

  it('renders every HOMEPAGE_REQUIRED_METRIC_IDS and tidiness metrics via <Metric id=...>', () => {
    const heroPath = path.resolve(
      __dirname,
      '../../../components/dashboard/futuristic/HeroSection.tsx',
    );
    const noticePath = path.resolve(
      __dirname,
      '../../../components/dashboard/orchestrator/NotificationAiCard.tsx',
    );
    const combinedSource =
      fs.readFileSync(heroPath, 'utf8') + '\n' + fs.readFileSync(noticePath, 'utf8');

    for (const id of HOMEPAGE_REQUIRED_METRIC_IDS) {
      expect(combinedSource).toContain(`id="${id}"`);
    }
    expect(combinedSource).toContain('id="business_tidiness_score"');
    expect(combinedSource).toContain('id="business_tidiness_impact_rp"');
  });

  it('removes forbidden jargon from HeroSection & SafeDecisionCard', () => {
    const heroPath = path.resolve(
      __dirname,
      '../../../components/dashboard/futuristic/HeroSection.tsx',
    );
    const safeCardPath = path.resolve(
      __dirname,
      '../../../components/dashboard/SafeDecisionCard.tsx',
    );
    const heroSrc = fs.readFileSync(heroPath, 'utf8');
    const safeCardSrc = fs.readFileSync(safeCardPath, 'utf8');

    expect(heroSrc).not.toContain('FROYEK COMMAND OS');
    expect(heroSrc).not.toContain('Akurasi');
    expect(safeCardSrc).not.toContain('Setujui &');
    expect(safeCardSrc).toContain('Tidak mengirim pesan');
  });
});
