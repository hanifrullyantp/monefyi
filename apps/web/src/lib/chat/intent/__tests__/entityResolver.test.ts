import { describe, expect, it } from 'vitest';
import { resolveStepEntities, type EntityPoolData } from '../entityResolver';
import type { Project } from '@/store/appStore';

const makeProj = (id: string, name: string, clientName: string | null = null): Project => ({
  id,
  tenant_id: 't1',
  name,
  code: `PRJ-${id}`,
  client_name: clientName ?? 'Internal',
  type: 'renovasi',
  status: 'active',
  start_date: '2026-12-01',
  end_date: '2027-01-31',
  total_budget_planned: 10_000_000,
  currency: 'IDR',
  progress_percentage: 0,
  health_status: 'on_track',
  planned_progress: 0,
  spent_amount: 0,
  total_received: 0,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
});

const pool: EntityPoolData = {
  projects: [
    makeProj('p1', 'Renovasi Anggrek', 'Bu Maya'),
    makeProj('p2', 'Renovasi Anggrek 2', 'Pak Dedi'),
    makeProj('p3', 'Gudang Melati', 'PT Karya'),
    makeProj('p4', 'Kios Cempaka', 'Pak Hadi'),
  ],
  estimations: [
    { id: 'e1', code: 'EST-001', title: 'Penawaran Anggrek', customer_name: 'Bu Maya', project_id: 'p1', status: 'wa' },
    { id: 'e2', code: 'EST-002', title: 'Penawaran Kios Cempaka', customer_name: 'Pak Hadi', project_id: 'p4', status: 'wa' },
  ],
  payables: [{ id: 'pay1', nama_kreditur: 'CV Mawar Jaya' }],
  stockItems: [{ id: 'stk1', nama_bahan: 'Cat Dasar Putih' }],
};

describe('R4 F2 — entityResolver', () => {
  it('nama proyek eksplisit mengalahkan focus halaman', () => {
    const res = resolveStepEntities(
      {
        intent: 'catat_biaya',
        target: 'realisasi',
        entities: { proyek: 'Gudang Melati', item: 'engsel', nominal_teks: '150rb' },
        span: 'catat biaya engsel 150rb di Gudang Melati',
      },
      pool,
      { project: pool.projects[0], estimation: null },
    );
    expect(res.project?.id).toBe('p3');
    expect(res.project?.name).toBe('Gudang Melati');
  });

  it('memakai focus halaman ketika tidak ada proyek disebut di kalimat', () => {
    const res = resolveStepEntities(
      {
        intent: 'tanya_data',
        target: 'rap',
        entities: {},
        span: 'lihat daftar rap',
      },
      pool,
      { project: pool.projects[3], estimation: null },
    );
    expect(res.project?.id).toBe('p4');
    expect(res.project?.name).toBe('Kios Cempaka');
  });

  it('menghasilkan ambiguous ketika 2 proyek sama skornya', () => {
    const res = resolveStepEntities(
      {
        intent: 'tanya_data',
        target: 'proyek',
        entities: { proyek: 'Anggrek' },
        span: 'cek proyek Anggrek',
      },
      pool,
      { project: null, estimation: null },
    );
    expect(res.project).toBeNull();
    expect(res.projectAmbiguous?.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('membersihkan klausa ekor pada pihak dan imbuhan pada item stok', () => {
    const resParty = resolveStepEntities(
      {
        intent: 'tanya_data',
        target: 'hutang',
        entities: { pihak: 'CV Mawar Jaya sudah dibayar berapa sekarang' },
        span: 'cek hutang CV Mawar Jaya sudah dibayar berapa sekarang',
      },
      pool,
      { project: null, estimation: null },
    );
    expect(resParty.partyName).toBe('CV Mawar Jaya');
    expect(resParty.partyId).toBe('pay1');

    const resStock = resolveStepEntities(
      {
        intent: 'tanya_data',
        target: 'stok',
        entities: { item: 'cat dasar putihnya' },
        span: 'cek stok cat dasar putihnya',
      },
      pool,
      { project: null, estimation: null },
    );
    expect(resStock.stockItemName).toBe('Cat Dasar Putih');
    expect(resStock.stockItemId).toBe('stk1');
  });
});
