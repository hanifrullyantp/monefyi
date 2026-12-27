import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/lib/constants';
import { useStore } from '../src/store';
import { countertopMaterial, backsplashMaterial } from '../src/generators/countertop';
import { MatCache } from '../src/generators/common';
import { normalizeProjectData } from '../src/lib/persistence';

describe('tekstur material katalog', () => {
  it('menerapkan tekstur countertop dan backsplash secara independen', () => {
    const cache = new MatCache();
    const settings = {
      ...DEFAULT_SETTINGS,
      countertop: {
        ...DEFAULT_SETTINGS.countertop,
        textureDataUrl: 'data:image/png;base64,YQ==',
        backsplashTextureDataUrl: 'data:image/webp;base64,Yg==',
      },
    };
    const top = countertopMaterial(cache, settings.countertop.type, '#112233', settings.countertop.textureDataUrl);
    const backsplash = backsplashMaterial(cache, '#eeeeee', settings.countertop.backsplashTextureDataUrl);
    expect(top.map).not.toBe(backsplash.map);
    expect(top.map).toBeTruthy();
    expect(backsplash.map).toBeTruthy();
    cache.dispose();
  });

  it('menyimpan pilihan katalog dalam proyek dan snapshot undo', () => {
    const original = useStore.getState();
    const imageDataUrl = 'data:image/jpeg;base64,YQ==';
    useStore.setState({
      ...original,
      materialCatalog: [{ id: 'mat-regression', name: 'Tekstur uji', color: '#ABCDEF', imageDataUrl }],
      past: [], future: [],
    });
    useStore.getState().pushHistory();
    useStore.getState().setCountertop({ textureDataUrl: imageDataUrl, backsplashTextureDataUrl: undefined });
    expect(useStore.getState().past.at(-1)?.materialCatalog[0]?.imageDataUrl).toBe(imageDataUrl);
    const normalized = normalizeProjectData(useStore.getState().toProjectData());
    expect(normalized?.settings.countertop.textureDataUrl).toBe(imageDataUrl);
    useStore.setState(original);
  });
});
