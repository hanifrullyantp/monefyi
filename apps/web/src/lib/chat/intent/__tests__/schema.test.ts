import { describe, expect, it } from 'vitest';
import {
  extractJsonObjectFromText,
  intentToAnswerClass,
  validateIntentFrame,
} from '@agent-core/intent/schema';
import { parseIndonesianAmount } from '@agent-core/intent/amount';

describe('R4 F1 Contract — parseIndonesianAmount & validateIntentFrame', () => {
  it('mengurai nominal standar Indonesia', () => {
    expect(parseIndonesianAmount('250rb')).toBe(250_000);
    expect(parseIndonesianAmount('1,5jt')).toBe(1_500_000);
    expect(parseIndonesianAmount('Rp 1.250.000')).toBe(1_250_000);
    expect(parseIndonesianAmount('tanpa angka')).toBeNull();
  });

  it('menerima IntentFrame sah ketika semua entity teks adalah substring pesan', () => {
    const msg = 'Tolong catat pengeluaran beli kabel 350rb untuk Proyek Anggrek kemarin';
    const raw = {
      steps: [
        {
          intent: 'catat_biaya',
          target: 'realisasi',
          scope: 'satu',
          entities: {
            proyek: 'Proyek Anggrek',
            item: 'kabel',
            nominal_teks: '350rb',
            tanggal_teks: 'kemarin',
          },
          span: msg,
        },
      ],
      confidence: 0.92,
    };

    const res = validateIntentFrame(raw, msg);
    expect(res.ok).toBe(true);
    expect(res.problems).toEqual([]);
    expect(res.frame?.steps[0].entities.proyek).toBe('Proyek Anggrek');
    expect(res.frame?.steps[0].entities.nominal_teks).toBe('350rb');
  });

  it('menghapus entitas halusinasi (bukan substring pesan) dan nominal tak terurai tanpa menggagalkan schema sah', () => {
    const msg = 'Catat belanja cat sekitar banyak di Proyek Anggrek';
    const raw = {
      steps: [
        {
          intent: 'catat_biaya',
          target: 'realisasi',
          scope: 'satu',
          entities: {
            proyek: 'Proyek Melati Khayalan',
            pihak: 'Toko Fiktif',
            item: 'cat',
            nominal_teks: 'sekitar banyak',
          },
          span: msg,
        },
      ],
      confidence: 1.4,
    };

    const res = validateIntentFrame(raw, msg);
    expect(res.ok).toBe(true);
    expect(res.frame?.confidence).toBe(1);
    expect(res.frame?.steps[0].entities.proyek).toBeUndefined();
    expect(res.frame?.steps[0].entities.pihak).toBeUndefined();
    expect(res.frame?.steps[0].entities.nominal_teks).toBeUndefined();
    expect(res.frame?.steps[0].entities.item).toBe('cat');
    expect(res.problems).toContain('confidence_diclamp');
    expect(res.problems).toContain('step_0_entity_proyek_bukan_substring');
    expect(res.problems).toContain('step_0_nominal_teks_gagal_urai');
  });

  it('menolak enum intent/target/scope yang tidak dikenal', () => {
    expect(
      validateIntentFrame(
        { steps: [{ intent: 'hapus_database', entities: {}, span: 'x' }], confidence: 0.9 },
        'x',
      ).ok,
    ).toBe(false);

    expect(
      validateIntentFrame(
        { steps: [{ intent: 'tanya_data', target: 'tabel_rahasia', entities: {}, span: 'x' }], confidence: 0.9 },
        'x',
      ).ok,
    ).toBe(false);

    expect(
      validateIntentFrame(
        { steps: [{ intent: 'tanya_data', scope: 'global', entities: {}, span: 'x' }], confidence: 0.9 },
        'x',
      ).ok,
    ).toBe(false);
  });

  it('memotong maksimal 4 step untuk kalimat majemuk', () => {
    const steps = Array.from({ length: 6 }, (_, i) => ({
      intent: 'tanya_data',
      target: 'proyek',
      entities: {},
      span: `bagian ${i}`,
    }));
    const res = validateIntentFrame({ steps, confidence: 0.85 }, 'bagian 0');
    expect(res.ok).toBe(true);
    expect(res.frame?.steps).toHaveLength(4);
    expect(res.problems).toContain('steps_dipotong_maks_4');
  });

  it('mengekstrak JSON seimbang dan memetakan intent ke AnswerClass', () => {
    const parsed = extractJsonObjectFromText('Berikut hasilnya:\n{"steps":[{"intent":"analisa","entities":{},"span":"tes"}],"confidence":0.88}');
    expect(parsed).toBeTruthy();
    expect(intentToAnswerClass({ intent: 'tanya_data', entities: {}, span: 'x' })).toBe('data');
    expect(intentToAnswerClass({ intent: 'catat_biaya', entities: {}, span: 'x' })).toBe('catat_realisasi');
    expect(intentToAnswerClass({ intent: 'terlarang', entities: {}, span: 'x' })).toBe('sensitif');
    expect(intentToAnswerClass({ intent: 'tidak_jelas', entities: {}, span: 'x' })).toBe('ambigu');
  });
});
