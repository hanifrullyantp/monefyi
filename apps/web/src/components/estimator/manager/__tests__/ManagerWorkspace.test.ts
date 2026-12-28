import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement, type ComponentType } from 'react';
import { MemoryRouter } from 'react-router-dom';

const Workspace = ManagerWorkspace as ComponentType<ManagerWorkspaceProps>;
import { ManagerCommandBar, ManagerWorkspace, buildCompletedManagerCommand, buildConceptSvg, buildStudioHandoffLaunchUrl, canGenerate3D, createStudioRenderNonce, isReadOnlyEstimationStatus, type ManagerWorkspaceProps, validateManagerEstimationInput } from '../ManagerWorkspace';

const estimation = {
  id: 'est-1', org_id: 'org-1', code: 'EST-1', title: 'Kitchen', customer_name: 'Klien', customer_phone: null, customer_address: null,
  project_id: null, subtotal_hpp: 100, overhead_pct: 0, margin_pct: 0, discount_pct: 0, discount_amount: 0, adjustments: null,
  tax_pct: 0, total_selling_price: 100, total_profit: 0, image_1_url: null, image_1_caption: null, image_2_url: null, image_2_caption: null,
  image_3_url: null, image_3_caption: null, pdf_primary_color: null, pdf_secondary_color: null, pdf_template: 'modern' as const,
  notes: null, terms_conditions: null, validity_days: 14, status: 'wa' as const, wa_at: null, survei_at: null, sent_at: null,
  accepted_at: null, proses_at: null, finishing_at: null, selesai_at: null, rejected_at: null, converted_at: null, converted_project_id: null,
  created_by: null, created_at: '', updated_at: '', items: [{ id: 'item-1', estimation_id: 'est-1', pricelist_item_id: null, name: 'Kabinet', category: null, unit: 'unit', qty: 1, hpp_per_unit: 100, margin_pct: 0, selling_price_per_unit: 100, item_discount_pct: 0, item_discount_amount: 0, is_bonus: false, included: true, total_hpp: 100, total_selling: 100, total_profit: 0, sort_order: 0, notes: null, created_at: '' }],
};

describe('ManagerWorkspace concepts', () => {
  it('escapes user controlled text before embedding it in the SVG', () => {
    const svg = buildConceptSvg('front', '<script>alert("x")</script>');
    expect(svg).toContain('&lt;script&gt;');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('<svg');
  });

  it('renders deterministic front, plan, and sketch concepts', () => {
    const front = buildConceptSvg('front', 'Kitchen');
    expect(buildConceptSvg('front', 'Kitchen')).toBe(front);
    expect(buildConceptSvg('plan', 'Kitchen')).not.toBe(front);
    expect(buildConceptSvg('sketch', 'Kitchen')).not.toBe(front);
  });

  it('treats accepted as read-only together with converted workflow states', () => {
    expect(isReadOnlyEstimationStatus('accepted')).toBe(true);
    expect(isReadOnlyEstimationStatus('converted')).toBe(true);
    expect(isReadOnlyEstimationStatus('wa')).toBe(false);
  });

  it('keeps pending changes blocked until approval and enables handoff after approval', () => {
    const pending = { hasEstimation: true, readOnly: false, hasUnpricedItems: false, hasPendingChanges: true };
    expect(canGenerate3D({ ...pending, approved: false })).toBe(false);
    expect(canGenerate3D({ ...pending, approved: true })).toBe(true);
  });

  it('keeps included items without a price blocked', () => {
    expect(canGenerate3D({ hasEstimation: true, readOnly: false, hasUnpricedItems: true, hasPendingChanges: false, approved: true })).toBe(false);
  });

  it('fails closed when the studio handoff code or target origin is missing', () => {
    expect(() => buildStudioHandoffLaunchUrl(null, 'opaque-code')).toThrow(/handoff tidak valid/i);
    expect(() => buildStudioHandoffLaunchUrl('https://3d.froyek.com', null)).toThrow(/handoff tidak valid/i);
    expect(buildStudioHandoffLaunchUrl('https://3d.froyek.com', 'opaque-code')).toContain('handoff=opaque-code');
    expect(buildStudioHandoffLaunchUrl('https://3d.froyek.com', 'opaque-code', 'render-nonce')).toContain('nonce=render-nonce');
  });

  it('creates a non-empty in-memory render correlation nonce', () => {
    expect(createStudioRenderNonce()).toMatch(/^[a-z0-9-]+$/i);
  });

  it('validates full RAB after applying wizard values', () => {
    const result = validateManagerEstimationInput({
      orgId: 'org-1',
      userId: 'user-1',
      command: 'Hitung RAB rumah lengkap',
      wizardValues: { panjang: '120 m2' },
    });
    expect(result.brief?.intent).toBe('full_rab');
    expect(result.brief?.dimensions.widthM).toBe(120);
    expect(result.message).toMatch(/RAB lengkap membutuhkan data proyek/i);
  });

  it('fails closed when the authenticated user ID is missing', () => {
    const result = validateManagerEstimationInput({
      orgId: 'org-1',
      command: 'Buat penawaran kitchen set 3 meter sink',
      wizardValues: { susun: 'satu susun' },
    });
    expect(result.brief).toBeUndefined();
    expect(result.message).toMatch(/Sesi pengguna tidak valid/i);
  });

  it('renders compact and full command bars with unique labelled inputs', () => {
    const html = renderToStaticMarkup(createElement('div', null,
      createElement(ManagerCommandBar, { compact: true, onOpen: () => undefined }),
      createElement(ManagerCommandBar, { onOpen: () => undefined }),
    ));
    const ids = [...html.matchAll(/<input id="([^"]+)"/g)].map((match) => match[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(html).toContain(`for="${id}"`);
  });

  it('uses completed wizard values as the shared submission brief', () => {
    const completed = buildCompletedManagerCommand('Buat penawaran kitchen set', { panjang: '3 m', susun: 'dua susun', fixture: 'sink' });
    expect(completed).toContain('panjang: 3 m');
    expect(completed).toContain('susun: dua susun');
    expect(validateManagerEstimationInput({ orgId: 'org-1', userId: 'user-1', command: 'Buat penawaran kitchen set', wizardValues: { panjang: '3 m', susun: 'dua susun', fixture: 'sink' } }).brief?.dimensions.widthM).toBe(3);
    expect(completed).toBe(buildCompletedManagerCommand('Buat penawaran kitchen set', { panjang: '3 m', susun: 'dua susun', fixture: 'sink' }));
  });

  it('renders accessible mobile tabs, approval control, and price block', () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Workspace, { estimation })));
    expect(html).toContain('role="tablist"');
    expect(html).toContain('id="manager-tab-brief"');
    expect(html).toContain('aria-controls="manager-panel-price"');
    expect(html).toContain('data-testid="generate-3d"');
    expect(html).toContain('role="tabpanel"');
  });

  it('renders accepted estimation as read-only and does not expose approval', () => {
    const acceptedEstimation = { ...estimation, status: 'accepted' } as unknown as ManagerWorkspaceProps['estimation'];
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Workspace, { estimation: acceptedEstimation })));
    expect(html).toContain('Read-only');
    expect(html).not.toContain('data-testid="approve-changes"');
  });
});
