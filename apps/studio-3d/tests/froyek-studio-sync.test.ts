import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getLastTrustedOrigin,
  handleFroyekMessageEvent,
  isTrustedFroyekOrigin,
  parseFroyekLaunchParams,
  resetBridgeSecurityState,
  resolveReadyTargetOrigin,
  sendFroyekReady,
  triggerFroyekSave,
} from '../src/architecture/bridgeRuntime';
import {
  archMaterialsSchema,
  computeGeometryHash,
  ensureHouseSceneV1,
  froyekBridgeMessageSchema,
  GEOMETRY_HASH_REGEX,
  parseHouseSceneV1,
  type HouseSceneV1,
} from '../src/architecture/contract';
import {
  generateArchitecturalHouse,
  moveRoomOrElement,
  placeOpeningOnNearestWall,
  resizeRoomRect,
} from '../src/architecture/geometry';
import { AuthModal } from '../src/components/AuthModal';
import { getSession, setSession } from '../src/lib/account';
import {
  deleteCloudProject,
  fetchCloudProject,
  loginAccount,
  registerAccount,
  saveCloudProject,
} from '../src/lib/cloud-projects';
import {
  getStudioAppName,
  getStudioBrand,
  getStudioStoragePrefix,
  isFroyekStudioMode,
  isInteroAuthEnabled,
  scopedStudioStorageKey,
} from '../src/lib/froyekBrand';
import {
  loadHouseSceneDraft,
  parseStudioDocument,
  saveHouseSceneDraft,
  serializeFroyek3dScene,
} from '../src/lib/persistence';
import { extractShareId } from '../src/lib/share-link';
import { storage } from '../src/lib/utils';
import { useStore } from '../src/store';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
}

function makeRichHouseScene(): HouseSceneV1 {
  const base = generateArchitecturalHouse({
    projectId: 'proj-rab-70',
    projectName: 'Rumah Keluarga Sari',
    location: 'Bandung',
    areaM2: 70,
    floors: 2,
    bedrooms: 3,
    bathrooms: 2,
    style: 'minimalis',
    roofType: 'perisai',
    budgetTargetRp: 450_000_000,
  });
  return ensureHouseSceneV1({
    ...base,
    schemaVersion: 'HouseSceneV1',
    meta: {
      ...base.meta,
      rabProjectId: 'rab-70',
      modelVersion: 4,
    },
    materials: {
      ...base.materials,
      paletteId: 'putih-kayu',
      defaultFloor: 'granit',
      overrides: {
        'r-0-tamu': { floor: 'granit_60x60', finish: 'polished' },
        'w-ext-0-1': { cladding: 'batu_andesit' },
      },
      wallFinishCode: 'CAT-EXT-WEATHERSHIELD',
    },
  });
}

beforeEach(() => {
  resetBridgeSecurityState();
  vi.stubGlobal('localStorage', createMemoryStorage());
  vi.stubGlobal('sessionStorage', createMemoryStorage());
  vi.stubGlobal('window', {
    location: {
      origin: 'https://3d.froyek.com',
      hostname: '3d.froyek.com',
      pathname: '/',
      search: '',
      hash: '',
    },
    dispatchEvent: () => true,
  });
});

afterEach(() => {
  resetBridgeSecurityState();
  vi.unstubAllGlobals();
});

describe('Froyek vs Intero brand, storage & auth isolation', () => {
  it('memilih brand froyek secara default dan intero hanya pada host intero.id atau env eksplisit', () => {
    expect(getStudioBrand({ hostname: '3d.froyek.com' })).toBe('froyek');
    expect(getStudioBrand({ hostname: 'localhost' })).toBe('froyek');
    expect(isFroyekStudioMode({ hostname: '3d.froyek.com' })).toBe(true);
    expect(getStudioStoragePrefix({ hostname: '3d.froyek.com' })).toBe('froyek_3d_');
    expect(getStudioAppName({ hostname: '3d.froyek.com' })).toBe('Froyek 3D Studio');
    expect(isInteroAuthEnabled({ hostname: '3d.froyek.com' })).toBe(false);

    expect(getStudioBrand({ hostname: '3d.intero.id' })).toBe('intero');
    expect(getStudioBrand({ hostname: 'intero.id' })).toBe('intero');
    expect(isFroyekStudioMode({ hostname: '3d.intero.id' })).toBe(false);
    expect(getStudioStoragePrefix({ hostname: '3d.intero.id' })).toBe('intero_3d_');
    expect(getStudioAppName({ hostname: '3d.intero.id' })).toBe('3D Intero');
    expect(isInteroAuthEnabled({ hostname: '3d.intero.id' })).toBe(true);

    expect(getStudioBrand({ envBrand: 'intero', hostname: '3d.froyek.com' })).toBe('intero');
    expect(getStudioBrand({ envBrand: 'froyek', hostname: '3d.intero.id' })).toBe('froyek');
  });

  it('mengisolasi key localStorage dengan prefix froyek_3d_ vs intero_3d_', () => {
    expect(scopedStudioStorageKey('intero_theme', { hostname: '3d.froyek.com' })).toBe('froyek_3d_theme');
    expect(scopedStudioStorageKey('intero_theme', { hostname: '3d.intero.id' })).toBe('intero_3d_theme');

    localStorage.setItem('intero_theme', JSON.stringify('dark'));
    expect(storage.get('intero_theme', 'light')).toBe('light');

    storage.set('intero_theme', 'dark');
    expect(localStorage.getItem('froyek_3d_theme')).toBe(JSON.stringify('dark'));
    expect(storage.get('intero_theme', 'light')).toBe('dark');
  });

  it('menonaktifkan modal & seluruh endpoint cloud kitchen_users Intero serta mengabaikan ?id=... di mode Froyek', async () => {
    localStorage.setItem(
      'intero_session',
      JSON.stringify({ token: 'jwt-intero-legacy', user: { id: 'u1', email: 'a@intero.id', name: 'Intero User' } }),
    );

    expect(isFroyekStudioMode()).toBe(true);
    expect(getSession()).toBeNull();

    setSession('jwt-should-be-ignored', { id: 'u2', email: 'b@froyek.com', name: 'Froyek User' });
    expect(getSession()).toBeNull();
    expect(localStorage.getItem('froyek_3d_session')).toBeNull();

    const modalRendered = AuthModal({ onClose: () => {} });
    expect(modalRendered).toBeNull();

    await expect(loginAccount({ email: 'a@b.com', password: 'secret' })).rejects.toThrow(/dinonaktifkan/i);
    await expect(registerAccount({ name: 'Tes', email: 'a@b.com', password: 'secret' })).rejects.toThrow(/dinonaktifkan/i);
    await expect(fetchCloudProject('cloud-1')).rejects.toThrow(/dinonaktifkan/i);
    await expect(
      saveCloudProject({ name: 'Tes', project: useStore.getState().toProjectData() }),
    ).rejects.toThrow(/dinonaktifkan/i);
    await expect(deleteCloudProject('cloud-1')).rejects.toThrow(/dinonaktifkan/i);

    // Query ?id=... pada mode Froyek tidak boleh dianggap share link Intero
    expect(extractShareId({ pathname: '/', search: '?id=project12345', hash: '' })).toBeNull();
    expect(extractShareId({ pathname: '/', search: '?bridge=1&nonce=abc12345&id=project12345', hash: '' })).toBeNull();
  });
});

describe('isTrustedFroyekOrigin allowlist ketat', () => {
  it('mengizinkan origin resmi Froyek, subdomain, Vercel preview, http/https localhost & 127.0.0.1, dan same-origin', () => {
    expect(isTrustedFroyekOrigin('https://froyek.com', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://3d.froyek.com', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://app.froyek.com', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://estimator.froyek.com', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://monefyi-git-feat-studio3d.vercel.app', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('http://localhost:5173', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://localhost:5173', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('http://127.0.0.1:4173', 'https://3d.froyek.com')).toBe(true);
    expect(isTrustedFroyekOrigin('https://127.0.0.1:4173', 'https://3d.froyek.com')).toBe(true);
  });

  it('menolak domain asing, spoofing subdomain, skema http pada domain publik, dan origin rusak', () => {
    expect(isTrustedFroyekOrigin('https://evil.com', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://froyek.com.evil.com', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://myfroyek.com', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://3d.intero.id', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('http://froyek.com', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('http://3d.froyek.com', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://vercel.app', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://attacker-app.vercel.app', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://froyek.com@evil.com', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('https://froyek.com/app', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('null', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('*', 'https://3d.froyek.com')).toBe(false);
    expect(isTrustedFroyekOrigin('', 'https://3d.froyek.com')).toBe(false);
  });
});

describe('Kanonisasi materials, geometryHash 16-hex deterministik & muat .froyek3d.json / .intero', () => {
  it('menjamin generateArchitecturalHouse & ensureHouseSceneV1 selalu memiliki 10 field wajib materials dan geometryHash 16-hex terbaru', () => {
    const generated = generateArchitecturalHouse({
      projectName: 'Rumah Tropis Uji',
      areaM2: 60,
      floors: 1,
      bedrooms: 2,
      bathrooms: 1,
      style: 'tropis',
    });

    // Validasi 10 field wajib modul-rab-arena pada materials
    const matParsed = archMaterialsSchema.safeParse(generated.materials);
    expect(matParsed.success).toBe(true);
    expect(generated.materials.paletteId.length).toBeGreaterThan(0);
    expect(generated.materials.exteriorWall).toBe('plester_cat');
    expect(generated.materials.exteriorWallColor.length).toBeGreaterThan(0);
    expect(generated.materials.interiorWallColor.length).toBeGreaterThan(0);
    expect(generated.materials.defaultFloor).toBe('keramik');
    expect(generated.materials.wetFloor).toBe('keramik');
    expect(generated.materials.roofMaterial).toBe('genteng_beton');
    expect(generated.materials.roofColor.length).toBeGreaterThan(0);
    expect(generated.materials.frameColor.length).toBeGreaterThan(0);
    expect(generated.materials.accentColor.length).toBeGreaterThan(0);
    expect(generated.meta.geometryHash).toMatch(GEOMETRY_HASH_REGEX);
    expect(generated.meta.geometryHash).toBe(computeGeometryHash(generated));

    // Meskipun diberi geometryHash basi (stale) & tanpa materials, ensureHouseSceneV1 wajib menghitung ulang hash 16-hex asli & mengisi materials
    const staleInput = {
      ...generated,
      meta: { ...generated.meta, geometryHash: '0000000000000000' },
      materials: undefined,
    };
    const reEnsured = ensureHouseSceneV1(staleInput);
    expect(reEnsured.meta.geometryHash).toBe(computeGeometryHash(generated));
    expect(reEnsured.meta.geometryHash).not.toBe('0000000000000000');
    expect(archMaterialsSchema.safeParse(reEnsured.materials).success).toBe(true);

    // Perubahan ukuran ruang atau bukaan wajib mengubah geometryHash 16-hex (termasuk lewat store updateHouseScene)
    useStore.getState().loadHouseScene(generated);
    const hashBefore = useStore.getState().houseScene!.meta.geometryHash;

    // Edit bukaan langsung seperti ArchInspectorPanel
    useStore.getState().updateHouseScene((prev) => ({
      ...prev,
      meta: { ...prev.meta, revision: prev.meta.revision + 1 },
      openings: prev.openings.map((o, idx) => (idx === 0 ? { ...o, widthM: 1.55 } : o)),
    }));
    const hashAfterOpeningEdit = useStore.getState().houseScene!.meta.geometryHash;
    expect(hashAfterOpeningEdit).toMatch(GEOMETRY_HASH_REGEX);
    expect(hashAfterOpeningEdit).not.toBe(hashBefore);

    // Tambah bukaan baru juga memperbarui geometryHash
    const frontWall = useStore.getState().houseScene!.archWalls[0];
    const withExtraOpening = placeOpeningOnNearestWall(
      useStore.getState().houseScene!,
      frontWall.level,
      { x: (frontWall.start.x + frontWall.end.x) / 2, z: (frontWall.start.z + frontWall.end.z) / 2 },
      'bouvenlight',
      0.6,
    );
    const hashAfterPlace = ensureHouseSceneV1(withExtraOpening).meta.geometryHash;
    expect(hashAfterPlace).toMatch(GEOMETRY_HASH_REGEX);
  });

  it('mempertahankan schemaVersion HouseSceneV1, modelVersion, geometryHash, dan map/overrides materials', async () => {
    const scene = makeRichHouseScene();
    const json = serializeFroyek3dScene(scene);
    const parsed = parseHouseSceneV1(json);

    expect(parsed).not.toBeNull();
    expect(parsed?.schemaVersion).toBe('HouseSceneV1');
    expect(parsed?.meta.modelVersion).toBe(4);
    expect(parsed?.meta.geometryHash).toBe(scene.meta.geometryHash);
    expect(parsed?.meta.geometryHash).toMatch(GEOMETRY_HASH_REGEX);
    expect(parsed?.materials.paletteId).toBe('putih-kayu');
    expect(parsed?.materials.wallFinishCode).toBe('CAT-EXT-WEATHERSHIELD');
    expect(parsed?.materials.overrides).toEqual({
      'r-0-tamu': { floor: 'granit_60x60', finish: 'polished' },
      'w-ext-0-1': { cladding: 'batu_andesit' },
    });

    await saveHouseSceneDraft(scene, 'test-draft');
    const restored = await loadHouseSceneDraft('test-draft');
    expect(restored?.scene.schemaVersion).toBe('HouseSceneV1');
    expect(restored?.scene.meta.modelVersion).toBe(4);
    expect(restored?.scene.meta.geometryHash).toBe(scene.meta.geometryHash);
    expect(restored?.scene.materials).toEqual(scene.materials);

    // Geser furnitur dekoratif tidak mengubah geometryHash struktural
    const furnId = scene.furniture[0]?.id;
    if (furnId) {
      const movedFurn = ensureHouseSceneV1(moveRoomOrElement(scene, furnId, 0.3, 0.2));
      expect(movedFurn.meta.geometryHash).toBe(scene.meta.geometryHash);
    }

    // Ubah ukuran ruang struktural memperbarui geometryHash secara deterministik
    const resized = resizeRoomRect(scene, scene.rooms[0].id, 4.4, 4.2);
    expect(resized.meta.geometryHash).not.toBe(scene.meta.geometryHash);
    expect(resized.meta.geometryHash).toMatch(GEOMETRY_HASH_REGEX);
  });

  it('memuat file .froyek3d.json maupun .intero dengan akurat di parseStudioDocument', () => {
    const scene = makeRichHouseScene();
    const froyekJson = serializeFroyek3dScene(scene);
    const openedHouse = parseStudioDocument(froyekJson, 'rumah-sari.froyek3d.json');
    expect(openedHouse?.kind).toBe('house_scene');
    if (openedHouse?.kind === 'house_scene') {
      expect(openedHouse.scene.schemaVersion).toBe('HouseSceneV1');
      expect(openedHouse.scene.meta.projectName).toBe('Rumah Keluarga Sari');
      expect(openedHouse.scene.meta.modelVersion).toBe(4);
      expect(openedHouse.scene.meta.geometryHash).toBe(scene.meta.geometryHash);
      expect(openedHouse.scene.materials.overrides).toBeDefined();
    }

    expect(parseStudioDocument('{"schemaVersion":"HouseSceneV1","broken":true}', 'rusak.froyek3d.json')).toBeNull();

    const interoRaw = JSON.stringify({
      projectName: 'Dapur Minimalis',
      walls: [{ id: 'w1', name: 'Dinding 1', start: { x: 0, z: 0 }, end: { x: 3000, z: 0 } }],
      cabinets: [{ id: 'cab_1', name: 'Base 60', type: 'base', dims: { w: 600, h: 850, d: 600 }, position: { x: 300, y: 0, z: 300 } }],
    });
    const openedKitchen = parseStudioDocument(interoRaw, 'dapur.intero');
    expect(openedKitchen?.kind).toBe('project');
    if (openedKitchen?.kind === 'project') {
      expect(openedKitchen.project.projectName).toBe('Dapur Minimalis');
      expect(openedKitchen.project.cabinets).toHaveLength(1);
    }
  });
});

describe('Parameter launch (?sync=froyek / ?bridge=1) tanpa #arch= dan keamanan postMessage', () => {
  it('mem-parse baik ?sync=froyek maupun ?bridge=1&nonce=... tanpa #arch= dan langsung mengarahkan ke editor', () => {
    const launchSync = parseFroyekLaunchParams(
      '?embed=1&sync=froyek&nonce=nonce-besar-8899&hostOrigin=https%3A%2F%2Fapp.froyek.com',
      '',
      '',
      'https://3d.froyek.com',
    );
    expect(launchSync.embed).toBe(true);
    expect(launchSync.syncFroyek).toBe(true);
    expect(launchSync.nonce).toBe('nonce-besar-8899');
    expect(launchSync.archScene).toBeNull();
    expect(launchSync.shouldEnterEditorImmediately).toBe(true);
    expect(launchSync.resolvedTargetOrigin).toBe('https://app.froyek.com');

    // Mode ?bridge=1&nonce=... tanpa ?embed=1 maupun #arch=
    const launchBridge = parseFroyekLaunchParams(
      '?bridge=1&nonce=bridge-nonce-42',
      '',
      'https://froyek.com/app/rab',
      'https://3d.froyek.com',
    );
    expect(launchBridge.bridge).toBe(true);
    expect(launchBridge.syncFroyek).toBe(true);
    expect(launchBridge.nonce).toBe('bridge-nonce-42');
    expect(launchBridge.archScene).toBeNull();
    expect(launchBridge.shouldEnterEditorImmediately).toBe(true);
    expect(launchBridge.resolvedTargetOrigin).toBe('https://froyek.com');

    const fallbackSelf = resolveReadyTargetOrigin({
      hostOrigin: 'https://froyek.com.evil.com',
      referrer: 'https://evil.com/phish',
      currentOrigin: 'https://3d.froyek.com',
    });
    expect(fallbackSelf).toBe('https://3d.froyek.com');
  });

  it('menolak FROYEK_3D_INIT tanpa nonce baik di skema kontrak maupun di runtime message handler', () => {
    const scene = makeRichHouseScene();
    const schemaCheck = froyekBridgeMessageSchema.safeParse({
      type: 'FROYEK_3D_INIT',
      scene,
    });
    expect(schemaCheck.success).toBe(false);

    const posted: { msg: Record<string, unknown>; targetOrigin: string }[] = [];
    const mockPostTarget = {
      parent: {
        postMessage: (msg: unknown, targetOrigin: string) => {
          posted.push({ msg: msg as Record<string, unknown>, targetOrigin });
        },
      },
    };

    const res = handleFroyekMessageEvent(
      {
        origin: 'https://app.froyek.com',
        data: { type: 'FROYEK_3D_INIT', scene },
      },
      { currentOrigin: 'https://3d.froyek.com', postTarget: mockPostTarget },
    );
    expect(res.accepted).toBe(false);
    expect(res.reason).toBe('missing_nonce');
    expect(getLastTrustedOrigin()).toBeNull();
    expect(posted).toHaveLength(1);
    expect(posted[0]).toEqual({
      targetOrigin: 'https://app.froyek.com',
      msg: expect.objectContaining({
        type: 'FROYEK_3D_ERROR',
        code: 'MISSING_NONCE',
      }),
    });
  });

  it('menjalankan siklus postMessage aman: READY -> tolak evil/nonce salah -> INIT simpan lastTrustedOrigin -> ACK & SAVE', () => {
    const posted: { msg: Record<string, unknown>; targetOrigin: string }[] = [];
    const mockPostTarget = {
      parent: {
        postMessage: (msg: unknown, targetOrigin: string) => {
          posted.push({ msg: msg as Record<string, unknown>, targetOrigin });
        },
      },
    };

    const readyTarget = sendFroyekReady({
      nonce: 'nonce-session-77',
      hostOrigin: 'https://app.froyek.com',
      currentOrigin: 'https://3d.froyek.com',
      postTarget: mockPostTarget,
    });
    expect(readyTarget).toBe('https://app.froyek.com');
    expect(posted).toHaveLength(1);
    expect(posted[0]).toEqual({
      targetOrigin: 'https://app.froyek.com',
      msg: expect.objectContaining({
        type: 'FROYEK_3D_READY',
        nonce: 'nonce-session-77',
        sessionNonce: 'nonce-session-77',
        supportsArchitecture: true,
      }),
    });

    const scene = makeRichHouseScene();

    // 1. Pesan dari origin jahat wajib ditolak penuh tanpa balasan dan tanpa mengubah lastTrustedOrigin
    const evilAttempt = handleFroyekMessageEvent(
      {
        origin: 'https://froyek.com.evil.com',
        data: { type: 'FROYEK_3D_INIT', nonce: 'nonce-session-77', scene },
      },
      { currentOrigin: 'https://3d.froyek.com', postTarget: mockPostTarget },
    );
    expect(evilAttempt).toEqual({ accepted: false, reason: 'untrusted_origin' });
    expect(getLastTrustedOrigin()).toBeNull();
    expect(posted).toHaveLength(1);

    // 2. Pesan dari origin valid namun nonce salah wajib ditolak dan dibalas FROYEK_3D_ERROR
    const badNonce = handleFroyekMessageEvent(
      {
        origin: 'https://app.froyek.com',
        data: { type: 'FROYEK_3D_INIT', nonce: 'wrong-nonce', scene },
      },
      { currentOrigin: 'https://3d.froyek.com', postTarget: mockPostTarget },
    );
    expect(badNonce.accepted).toBe(false);
    expect(badNonce.reason).toBe('nonce_mismatch');
    expect(getLastTrustedOrigin()).toBeNull();
    expect(posted[posted.length - 1]).toEqual({
      targetOrigin: 'https://app.froyek.com',
      msg: expect.objectContaining({
        type: 'FROYEK_3D_ERROR',
        nonce: 'nonce-session-77',
        sessionNonce: 'nonce-session-77',
        code: 'NONCE_MISMATCH',
      }),
    });

    // 3. FROYEK_3D_INIT valid menyimpan lastTrustedOrigin, memuat scene, dan membalas FROYEK_3D_ACK ke lastTrustedOrigin
    let enteredEditor = false;
    const validInit = handleFroyekMessageEvent(
      {
        origin: 'https://app.froyek.com',
        data: { type: 'FROYEK_3D_INIT', sessionNonce: 'nonce-session-77', readOnly: false, payload: scene },
      },
      {
        currentOrigin: 'https://3d.froyek.com',
        onEnterEditor: () => {
          enteredEditor = true;
        },
        postTarget: mockPostTarget,
      },
    );
    expect(validInit.accepted).toBe(true);
    expect(enteredEditor).toBe(true);
    expect(getLastTrustedOrigin()).toBe('https://app.froyek.com');
    expect(useStore.getState().houseScene?.meta.projectId).toBe('proj-rab-70');
    expect(useStore.getState().houseScene?.materials.wallFinishCode).toBe('CAT-EXT-WEATHERSHIELD');
    expect(posted[posted.length - 1]).toEqual({
      targetOrigin: 'https://app.froyek.com',
      msg: expect.objectContaining({
        type: 'FROYEK_3D_ACK',
        nonce: 'nonce-session-77',
        sessionNonce: 'nonce-session-77',
        projectId: 'proj-rab-70',
        modelVersion: 4,
        geometryHash: scene.meta.geometryHash,
      }),
    });

    // 4. Edit ruang lalu FROYEK_3D_SAVE wajib dikirim ke lastTrustedOrigin dengan geometryHash 16-hex terbaru & materials kanonik
    useStore.getState().updateHouseScene((prev) => resizeRoomRect(prev, prev.rooms[0].id, 4.5, 4.0));
    const updatedHash = useStore.getState().houseScene!.meta.geometryHash;
    expect(updatedHash).toMatch(GEOMETRY_HASH_REGEX);
    expect(updatedHash).not.toBe(scene.meta.geometryHash);

    const saved = triggerFroyekSave('rab_project', mockPostTarget);
    expect(saved).toBe(true);
    const saveMsg = posted[posted.length - 1];
    expect(saveMsg.targetOrigin).toBe('https://app.froyek.com');
    expect(saveMsg.msg).toMatchObject({
      type: 'FROYEK_3D_SAVE',
      nonce: 'nonce-session-77',
      sessionNonce: 'nonce-session-77',
      target: 'rab_project',
    });
    const savedScene = saveMsg.msg.scene as HouseSceneV1;
    expect(savedScene.meta.geometryHash).toBe(updatedHash);
    expect(archMaterialsSchema.safeParse(savedScene.materials).success).toBe(true);

    // Pastikan tidak ada satu pun panggilan postMessage dengan '*'
    expect(posted.every((p) => p.targetOrigin !== '*')).toBe(true);
  });
});
