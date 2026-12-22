export interface ReadinessHistoryEntry {
  date: string;
  agent: string;
  summary: string;
  scoreAfter?: number;
}

export interface ReadinessHistoryChangelogEntry extends ReadinessHistoryEntry {
  moduleCode: string;
}

export interface ReadinessHistoryModuleLike {
  code: string;
  agentHistory?: ReadinessHistoryEntry[];
}

function historyKey(entry: ReadinessHistoryEntry): string {
  return `${entry.date}\u0000${entry.agent}\u0000${entry.summary}`;
}

export function getModuleHistory(
  changelog: ReadonlyArray<ReadinessHistoryChangelogEntry> | null | undefined,
  module: ReadinessHistoryModuleLike,
): ReadinessHistoryEntry[] {
  const combined: ReadinessHistoryEntry[] = [
    ...(changelog ?? []).filter((entry) => entry.moduleCode === module.code),
    ...(module.agentHistory ?? []),
  ];

  const seen = new Set<string>();
  const unique: ReadinessHistoryEntry[] = [];
  for (const entry of combined) {
    const key = historyKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({
      date: entry.date,
      agent: entry.agent,
      summary: entry.summary,
      ...(typeof entry.scoreAfter === 'number' ? { scoreAfter: entry.scoreAfter } : {}),
    });
  }

  return unique.sort((a, b) => b.date.localeCompare(a.date));
}
