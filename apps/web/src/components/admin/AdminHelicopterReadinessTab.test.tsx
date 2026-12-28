import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./AdminHelicopterReadinessTab.tsx', import.meta.url), 'utf8');

describe('AdminHelicopterReadinessTab', () => {
  it('defaults to dev-os while preserving explicit initialTab', () => {
    expect(source).toMatch(/initialTab = 'track_b'/);
    expect(source).toMatch(/useState<WorkspaceTab>\(initialTab\)/);
  });
});
