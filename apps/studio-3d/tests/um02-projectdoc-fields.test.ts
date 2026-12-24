import { describe, expect, it } from 'vitest';
import { fromProjectData, toProjectData } from '../src/projectdoc/adapter';
import { deserializeProjectDoc, serializeProjectDoc, type ProjectDoc } from '../src/projectdoc/schema';
import { cabinetSig } from '../src/projectdoc/reconcile';
import type { Item, Materials, ProjectData, ProjectSettings } from '../src/types';

const NOW = '2026-01-01T00:00:00.000Z';

function materials(): Materials {
  return {
    doorMaterial: 'HPL', doorColor: '#C9A97A', bodyFollowsDoor: false, bodyColor: '#F2F2F0',
    sidesFollowDoor: true, toeKickFollowsDoor: false, toeKickColor: '#6B7280',
    handleColor: '#1A1A1A', handleType: 'bar', handleLength: 128, handlePosition: 'top', softClose: true,
  };
}

function project(config: Item['config'] = {}): ProjectData {
  const settings: ProjectSettings = {
    globalCabinetHeight: 2400, baseHeight: 850, wallGap: 620, wallDepth: 330, toeKick: 100, unit: 'mm',
    countertop: { type: 'granit_hitam', thickness: 20, overhang: 20, backsplash: true, backsplashAuto: true, backsplashHeight: 600, backsplashColor: '#ECE4D8' },
    appearance: { canvasColor: '#E4E7EB', wallColor: '#D2D3D1', floorColor: '#D9D2C7' },
    production: { sheet: '1220x2440', clientName: '', notes: '', terms: 'net', timeline: '', logo: null, customItems: [], activeScenario: 'sc', scenarios: [], frameMaterial: 'galvanis_08', frameView: 'frame_acp', frameLabels: true, frameWelds: true, frameExplode: 0, hppRows: {} },
  };
  const cabinet: Item = {
    id: 'cab-wall-1', name: 'Wall Cabinet', type: 'wall', wallId: 'back', orderIndex: 0,
    position: { x: 300, y: 1470, z: 0 }, rotationY: 0, dims: { w: 600, h: 930, d: 330 }, materials: materials(),
    config, led: { underCabinet: false, insideUpper: false, insideBase: false, plinth: false, temperature: 4000, trigger: 'always', intensity: 70 },
    visible: true, locked: false, colorLabel: null, createdAt: NOW,
  };
  return { formatVersion: '1.0', appVersion: '3D Intero 1.0', projectName: 'UM-02', createdAt: NOW, modifiedAt: NOW, settings,
    walls: [{ id: 'back', name: 'Back', start: { x: 0, z: 0 }, end: { x: 3000, z: 0 } }], cabinets: [cabinet], dimensions: [], customComponents: [] };
}

const tierConfig: Item['config'] = {
  doubleStack: true, wallTier1HeightMm: 580, wallTier2HeightMm: 350, wallTier2DepthMm: 360,
  gasAccessStyle: 'open_niche', cornerDoorStyle: 'open_corner',
};

describe('UM-02 ProjectDoc fields', () => {
  it('round trips all optional fields and all corner door styles', () => {
    const source = project(tierConfig);
    const doc = fromProjectData(source);
    expect(doc.items[0].config).toMatchObject(tierConfig);
    expect(doc.items[0].parts.toe.warna).toBe('#6B7280');

    const roundTrip = toProjectData(deserializeProjectDoc(serializeProjectDoc(doc)));
    expect(roundTrip.cabinets[0].config).toMatchObject(tierConfig);
    expect(roundTrip.cabinets[0].materials.toeKickColor).toBe('#6B7280');

    for (const cornerDoorStyle of ['bifold', 'two', 'one', 'diagonal', 'open_corner'] as const) {
      const styled = fromProjectData(project({ ...tierConfig, cornerDoorStyle }));
      expect(toProjectData(styled).cabinets[0].config.cornerDoorStyle).toBe(cornerDoorStyle);
    }
  });

  it('keeps old documents valid and rejects an invalid gas access style', () => {
    const oldDoc = fromProjectData(project());
    expect(deserializeProjectDoc(JSON.stringify(oldDoc))).toEqual(oldDoc);

    const invalid = JSON.parse(JSON.stringify(oldDoc)) as ProjectDoc;
    invalid.items[0].config.gasAccessStyle = 'drawer' as never;
    expect(() => deserializeProjectDoc(JSON.stringify(invalid))).toThrow();
  });

  it('changes cabinetSig when tier configuration changes', () => {
    const firstData = toProjectData(fromProjectData(project(tierConfig)));
    const secondData = toProjectData(fromProjectData(project({ ...tierConfig, wallTier2HeightMm: 360 })));
    const firstSig = cabinetSig(firstData.cabinets[0], firstData.cabinets, firstData.walls, firstData.settings);
    const secondSig = cabinetSig(secondData.cabinets[0], secondData.cabinets, secondData.walls, secondData.settings);
    expect(secondSig).not.toBe(firstSig);
  });
});
