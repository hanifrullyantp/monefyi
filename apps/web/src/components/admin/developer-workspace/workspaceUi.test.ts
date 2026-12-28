import { describe, expect, it } from 'vitest';
import { WORKSPACE_TABS } from './workspaceUi';

describe('workspaceUi', () => {
  it('puts froyek dev-os first in the workspace tabs', () => {
    expect(WORKSPACE_TABS[0]).toEqual({
      id: 'track_b',
      label: 'froyek // dev-os',
      shortLabel: 'dev-os',
    });
  });
});
