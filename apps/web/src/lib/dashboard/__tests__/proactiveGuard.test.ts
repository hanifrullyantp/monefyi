import { describe, expect, it } from 'vitest';
import {
  checkInputSoftWarnings,
  DAILY_PROACTIVE_CAP,
  generateMorningCheckInItems,
} from '../proactiveGuard';

describe('proactiveGuard (B5 Stage 2: daily cap <= 3, snooze, soft validation)', () => {
  it('caps proactive morning questions at DAILY_PROACTIVE_CAP (3)', () => {
    const res = generateMorningCheckInItems({
      orgId: 'org-test',
      todayIso: '2026-12-07',
      projectsMissingRapCount: 2,
      overdueProjectsCount: 1,
      unpaidNeedsReviewCount: 3,
      hasAttendanceToday: false,
      stateOverride: { snoozedDate: null, dismissedIds: [], shownCountToday: 0 },
    });

    expect(res.snoozedToday).toBe(false);
    expect(res.items.length).toBeLessThanOrEqual(DAILY_PROACTIVE_CAP);
    expect(res.items.length).toBe(3);
  });

  it('suppresses all proactive questions when snoozed today', () => {
    const res = generateMorningCheckInItems({
      orgId: 'org-test',
      todayIso: '2026-12-07',
      projectsMissingRapCount: 2,
      overdueProjectsCount: 1,
      unpaidNeedsReviewCount: 3,
      hasAttendanceToday: false,
      stateOverride: { snoozedDate: '2026-12-07', dismissedIds: [], shownCountToday: 0 },
    });

    expect(res.snoozedToday).toBe(true);
    expect(res.items).toHaveLength(0);
  });

  it('returns soft validation warnings without blocking', () => {
    const warnings = checkInputSoftWarnings({ amountRp: 75_000_000, hasProject: false });
    expect(warnings.length).toBe(2);
  });
});
