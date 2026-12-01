import { describe, expect, it } from 'vitest';
import {
  isVerifiedStatus,
  planBulkVerify,
  readVerifiedMap,
  serializeVerifiedMap,
} from './ahspVerify';

describe('ahspVerify', () => {
  it('memigrasikan peta lama tanpa __v dari terverifikasi ke terverifikasi_massal', () => {
    const legacy = JSON.stringify({
      '2.2.2.1.4': 'terverifikasi',
      '1.1.1.1.1': 'draft',
    });
    const parsed = readVerifiedMap(legacy);
    expect(parsed).toEqual({
      '2.2.2.1.4': 'terverifikasi_massal',
      '1.1.1.1.1': 'draft',
    });
  });

  it('menjaga terverifikasi per-analisis pada peta __v: 2 dan membuang __v saat dibaca', () => {
    const encoded = serializeVerifiedMap({
      '2.2.2.1.4': 'terverifikasi',
      '2.2.2.1.5': 'terverifikasi_massal',
      '1.1.1.1.1': 'draft',
    });
    const rawObj = JSON.parse(encoded) as Record<string, unknown>;
    expect(rawObj.__v).toBe(2);
    expect(rawObj['1.1.1.1.1']).toBeUndefined();

    const decoded = readVerifiedMap(encoded);
    expect(decoded).toEqual({
      '2.2.2.1.4': 'terverifikasi',
      '2.2.2.1.5': 'terverifikasi_massal',
    });
    expect('__v' in decoded).toBe(false);
  });

  it('isVerifiedStatus mengakui terverifikasi dan terverifikasi_massal', () => {
    expect(isVerifiedStatus('terverifikasi')).toBe(true);
    expect(isVerifiedStatus('terverifikasi_massal')).toBe(true);
    expect(isVerifiedStatus('draft')).toBe(false);
    expect(isVerifiedStatus(undefined)).toBe(false);
  });

  it('planBulkVerify mengecualikan komposit, tanpa halaman, dan yang sudah terverifikasi', () => {
    const plan = planBulkVerify(
      [
        { id: '2.2.1.1', jenisAnalisis: 'se47', halaman: '45' },
        { id: '2.2.1.2', jenisAnalisis: 'se47_diubah', halaman: '46' },
        { id: 'A.DND.PSG', jenisAnalisis: 'komposit', halaman: '10' },
        { id: 'K.01', jenisAnalisis: 'komposit', halaman: '12' },
        { id: '2.2.1.3', jenisAnalisis: 'se47', halaman: null },
        { id: '2.2.1.4', jenisAnalisis: 'se47', halaman: '  ' },
        { id: '2.2.1.5', jenisAnalisis: 'se47', halaman: '50' },
        { id: '2.2.1.6', jenisAnalisis: 'se47', halaman: '51' },
      ],
      {
        '2.2.1.5': 'terverifikasi',
        '2.2.1.6': 'terverifikasi_massal',
      },
    );

    expect(plan.eligible).toEqual(['2.2.1.1', '2.2.1.2']);
    expect(plan.excluded).toEqual({
      komposit: 2,
      tanpaHalaman: 2,
      sudah: 2,
    });
  });
});

