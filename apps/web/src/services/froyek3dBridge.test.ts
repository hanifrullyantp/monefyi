import { describe, expect, it } from 'vitest';
import {
  buildFroyek3dStudioUrl,
  computeProjectAndRabFromScene,
  decodeHouseSceneHash,
  encodeHouseSceneHash,
  estimationDraftToHouseScene,
} from './froyek3dBridge';
import type { EstimationFormDraft, EstimationItemDraft } from '../types/estimator';

function sampleDraft(): EstimationFormDraft {
  return {
    code: 'EST-ARCH-001',
    title: 'Rumah Minimalis 2 Lantai Type 90',
    customer_name: 'Ibu Ratna',
    customer_phone: '08123456789',
    customer_address: 'Sleman, Yogyakarta',
    project_id: null,
    overhead_pct: 8,
    margin_pct: 12,
    discount_pct: 0,
    discount_amount: 0,
    adjustments: [],
    tax_pct: 11,
    notes: 'Desain rumah 2 lantai atap limasan',
    terms_conditions: '',
    validity_days: 14,
    status: 'penawaran',
    pdf_template: 'modern',
    pdf_invoice_template: 'modern',
    pdf_primary_color: '#157F5F',
    pdf_secondary_color: '#0F172A',
    pdf_show_images: false,
    pdf_show_bank: true,
    pdf_show_signature: true,
    pdf_show_logo: true,
    pdf_show_stamp: true,
    pdf_show_footer: true,
    images: [],
    items: [],
    billing_config: {
      milestones: [],
      billing_discount_amount: 0,
      billing_bonus_note: '',
      payments: [],
    },
  };
}

describe('froyek3dBridge 2-way Studio 3D <-> RAB integration', () => {
  it('converts estimation draft into HouseSceneV1 and round-trips hash URL', () => {
    const items: EstimationItemDraft[] = [
      {
        name: 'Pembangunan Rumah Type 90 2 Lantai',
        category: 'Konstruksi',
        unit: 'm2',
        qty: 90,
        hpp_per_unit: 4_200_000,
        margin_pct: 15,
        selling_price_per_unit: 4_830_000,
        item_discount_pct: 0,
        item_discount_amount: 0,
        is_bonus: false,
        included: true,
        total_hpp: 378_000_000,
        total_selling: 434_700_000,
        total_profit: 56_700_000,
        sort_order: 0,
        notes: '',
      },
    ];

    const { scene, rab } = estimationDraftToHouseScene(sampleDraft(), items);
    expect(scene.levels.length).toBe(2);
    expect(scene.meta.clientName).toBe('Ibu Ratna');
    expect(rab.total).toBeGreaterThan(0);

    const url = buildFroyek3dStudioUrl(scene, { mode: 'local', embed: true });
    expect(url).toContain('http://localhost:5173/?embed=1#arch=');

    const hash = url.slice(url.indexOf('#arch='));
    const decoded = decodeHouseSceneHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded?.meta.projectName).toBe(scene.meta.projectName);
    expect(decoded?.rooms.length).toBe(scene.rooms.length);

    const directEncoded = encodeHouseSceneHash(scene);
    expect(decodeHouseSceneHash(directEncoded)?.levels.length).toBe(2);
  });

  it('recomputes RAB deterministically when 3D geometry expands', () => {
    const { baseProject, scene, rab } = estimationDraftToHouseScene(sampleDraft(), []);
    const baseline = rab.total;

    const expandedScene = structuredClone(scene);
    expandedScene.meta.revision += 1;
    expandedScene.rooms.push({
      id: 'r-extra-kerja',
      name: 'Ruang Kerja Baru',
      fungsi: 'kerja',
      level: 0,
      polygon: [
        { x: 0, z: 0 },
        { x: 5, z: 0 },
        { x: 5, z: 4 },
        { x: 0, z: 4 },
      ],
      wet: false,
      zone: 'tengah',
      floorMaterial: 'granit',
      wallColor: '#F5F2EB',
    });
    expandedScene.levels[0].footprint = [
      { x: 0, z: 0 },
      { x: 14, z: 0 },
      { x: 14, z: 12 },
      { x: 0, z: 12 },
    ];

    const next = computeProjectAndRabFromScene(baseProject, expandedScene, baseline);
    expect(next.project.model.area).toBeGreaterThan(baseProject.model.area);
    expect(next.rab.total).toBeGreaterThan(baseline);
    expect(next.snapshot.baselineTotalRp).toBe(baseline);
  });
});

