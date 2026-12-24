import { describe, expect, it } from 'vitest';
import { ARCH_TOOL_CATALOG, TOOL_GROUPS, catalogHasNoEmptyActions, toolEntryChangesState } from '../src/lib/toolCatalog';

describe('unified tool catalog', () => {
  it('has six ordered groups and every entry has a state action', () => {
    expect(TOOL_GROUPS.map((group) => group.label)).toEqual(['Pilih', 'Bangun', 'Ubah', 'Warna & Material', 'Ukur', 'Lihat']);
    expect(catalogHasNoEmptyActions()).toBe(true);
    expect(ARCH_TOOL_CATALOG.every((entry) => toolEntryChangesState(entry))).toBe(true);
    expect(ARCH_TOOL_CATALOG.every((entry) => entry.hint.length > 10)).toBe(true);
  });
});
