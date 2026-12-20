import { describe, expect, it } from 'vitest';
import ledger from '@froyek-readiness';
import docsBundle from '@froyek-docs-bundle';

describe('froyek-readiness dynamic graph, docs bundle & anti-whitewash cap rules', () => {
  it('validates dynamic modules, stageGroups, and all relation graph endpoints', () => {
    const totalWeight = ledger.modules.reduce((acc, m) => acc + m.weight, 0);
    expect(Math.abs(totalWeight - 1.0)).toBeLessThanOrEqual(1e-6);
    expect(ledger.modules.length).toBeGreaterThanOrEqual(7);

    const ids = new Set(ledger.modules.map((m) => m.id));
    for (const rel of ledger.relations || []) {
      expect(ids.has(rel.from)).toBe(true);
      expect(ids.has(rel.to)).toBe(true);
    }

    const historyMod = ledger.modules.find((m) => m.id === '08-agen-manajer-otonom');
    expect((historyMod?.agentHistory?.length ?? 0)).toBeGreaterThan(0);

    for (const m of ledger.modules) {
      expect(m.docPath).toMatch(/^docs\/readiness\/modules\/\d{2}-.*\.md$/);
      expect(m.doneItems.length).toBeGreaterThan(0);
      expect(m.score).toBeGreaterThanOrEqual(0);
      expect(m.score).toBeLessThanOrEqual(100);
    }
  });

  it('stores the 5 latest changelog entries from 2026-12-20', () => {
    expect(Array.isArray(ledger.changelog)).toBe(true);
    expect(ledger.changelog!.length).toBeGreaterThanOrEqual(5);
    expect(ledger.changelog!.every((c) => c.date === '2026-12-20')).toBe(true);
  });

  it('includes bundled contextual documents readable in Admin UI', () => {
    expect(docsBundle.count).toBeGreaterThan(0);
    expect(docsBundle.availableCount).toBeGreaterThan(0);
    const byPath = new Set(docsBundle.docs.map((d) => d.path));
    for (const m of ledger.modules) {
      expect(byPath.has(m.docPath)).toBe(true);
    }
  });

  it('enforces honest blocker cap: >=2 KRITIS caps at 52, 1 KRITIS caps at 74', () => {
    for (const m of ledger.modules) {
      const crit = m.remainingItems.filter((r) => r.severity === 'KRITIS').length;
      if (crit >= 2) {
        expect(m.score).toBeLessThanOrEqual(52);
        expect(['INDIKATIF_BETA', 'BELUM_LAYAK']).toContain(m.status);
      } else if (crit === 1) {
        expect(m.score).toBeLessThanOrEqual(74);
        expect(['INDIKATIF_BETA', 'SIAP_TERBATAS']).toContain(m.status);
      }
    }

    if (ledger.overall.criticalBlockers >= 3) {
      expect(ledger.overall.score).toBeLessThanOrEqual(74);
      expect(ledger.overall.capReason).toBeTruthy();
    } else if (ledger.overall.criticalBlockers >= 1) {
      expect(ledger.overall.score).toBeLessThanOrEqual(79);
      expect(ledger.overall.capReason).toBeTruthy();
    }
    expect(ledger.overall.rawWeightedScore).toBeGreaterThanOrEqual(ledger.overall.score);
    if (ledger.overall.criticalBlockers > 0) {
      expect(ledger.overall.verdictCode).not.toBe('SIAP_PRODUKSI');
    }
  });
});
