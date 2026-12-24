import { describe, expect, it } from 'vitest';
import { getModuleHistory, type ReadinessHistoryChangelogEntry } from './readinessHistory';

describe('getModuleHistory', () => {
  it('menggabungkan changelog modul dan agentHistory, dedup date+agent+summary, terbaru di atas', () => {
    const changelog: ReadinessHistoryChangelogEntry[] = [
      {
        date: '2026-12-20',
        moduleCode: '03',
        agent: 'Agent A',
        summary: 'Perubahan 20',
        scoreAfter: 60,
      },
      {
        date: '2026-12-21',
        moduleCode: '03',
        agent: 'Agent B',
        summary: 'Perubahan 21',
        scoreAfter: 64,
      },
      {
        date: '2026-12-22',
        moduleCode: '01',
        agent: 'Agent Lain',
        summary: 'Modul lain',
        scoreAfter: 80,
      },
    ];
    const module = {
      code: '03',
      agentHistory: [
        {
          date: '2026-12-20',
          agent: 'Agent A',
          summary: 'Perubahan 20',
          scoreAfter: 60,
        },
        {
          date: '2026-12-18',
          agent: 'Agent C',
          summary: 'Perubahan 18',
          scoreAfter: 50,
        },
      ],
    };

    const history = getModuleHistory(changelog, module);

    expect(history.map((entry) => entry.date)).toEqual([
      '2026-12-21',
      '2026-12-20',
      '2026-12-18',
    ]);
    expect(history).toHaveLength(3);
    expect(history.filter((entry) => entry.summary === 'Perubahan 20')).toHaveLength(1);
    expect(history.some((entry) => entry.summary === 'Modul lain')).toBe(false);
  });

  it('menangani changelog/agentHistory kosong atau tidak terdefinisi', () => {
    expect(getModuleHistory(undefined, { code: '03' })).toEqual([]);
    expect(getModuleHistory([], { code: '03', agentHistory: [] })).toEqual([]);
  });

  it('mempertahankan scoreAfter hanya bila tersedia', () => {
    const history = getModuleHistory(
      [
        {
          date: '2026-12-20',
          moduleCode: '01',
          agent: 'Agent A',
          summary: 'Tanpa skor',
        },
      ],
      { code: '01' },
    );

    expect(history).toEqual([
      {
        date: '2026-12-20',
        agent: 'Agent A',
        summary: 'Tanpa skor',
      },
    ]);
    expect('scoreAfter' in history[0]).toBe(false);
  });
});
