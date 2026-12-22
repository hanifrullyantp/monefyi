import { beforeEach, describe, expect, it, vi } from 'vitest';

const { loadAliasesMock } = vi.hoisted(() => ({
  loadAliasesMock: vi.fn(),
}));

vi.mock('./commandAliasService', () => ({
  loadAliases: loadAliasesMock,
}));

import { invalidateProjectAliasCache, loadAliasesCached } from './projectAliasCache';

const SAMPLE_ALIASES = [
  { type: 'project' as const, id: 'p-1', name: 'Proyek Contoh', alias: 'contoh' },
];

describe('projectAliasCache', () => {
  beforeEach(() => {
    invalidateProjectAliasCache();
    loadAliasesMock.mockReset();
  });

  it('caches aliases per organisasi dan menghapusnya saat invalidasi eksplisit', async () => {
    loadAliasesMock.mockResolvedValue(SAMPLE_ALIASES);

    await loadAliasesCached('org-1');
    await loadAliasesCached('org-1');
    expect(loadAliasesMock).toHaveBeenCalledTimes(1);

    invalidateProjectAliasCache('org-1');
    await loadAliasesCached('org-1');
    expect(loadAliasesMock).toHaveBeenCalledTimes(2);
  });

  it('membersihkan cache semua organisasi bila orgId tidak diberikan', async () => {
    loadAliasesMock.mockResolvedValue(SAMPLE_ALIASES);

    await loadAliasesCached('org-1');
    await loadAliasesCached('org-2');
    expect(loadAliasesMock).toHaveBeenCalledTimes(2);

    invalidateProjectAliasCache();
    await loadAliasesCached('org-1');
    await loadAliasesCached('org-2');
    expect(loadAliasesMock).toHaveBeenCalledTimes(4);
  });

  it('tidak menyimpan hasil yang selesai setelah cache diinvalidasi', async () => {
    let resolveLoad: (value: typeof SAMPLE_ALIASES) => void = () => {};
    loadAliasesMock.mockImplementationOnce(
      () =>
        new Promise<typeof SAMPLE_ALIASES>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const pending = loadAliasesCached('org-1');
    invalidateProjectAliasCache('org-1');
    resolveLoad(SAMPLE_ALIASES);
    await pending;

    loadAliasesMock.mockResolvedValueOnce(SAMPLE_ALIASES);
    await loadAliasesCached('org-1');
    expect(loadAliasesMock).toHaveBeenCalledTimes(2);
  });
});
