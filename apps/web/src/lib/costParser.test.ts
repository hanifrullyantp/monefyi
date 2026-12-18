import { describe, it, expect } from 'vitest';
import { parseCostText } from './costParser';
import {
  flattenLedgerToRealizations,
  looksLikeWhatsAppLedger,
  matchProjectByName,
  parseWaShorthand,
  parseWhatsAppLedger,
} from './waLedgerChat';

const SAMPLE = `Jum'at, 5/6/2026
Duit keluar :
- 63.500 belanja ferum utk mesin las workshop kerjaan aloevera (indra)
- 33.000 ultraflex 3 pcs aloevera (indra)
- 15.000 kunci L utk pasang kabel ground mesin las workhsop (Indra)
- 202.750 listrik workshop (Rully)

Sabtu, 6/6/2026
Duit keluar :
- 129.000 aneka Logam (Rully)
- 70.000 1 tabung bearing router 10 mm workshop (Rully)
- 129.000 2 btg siku 4x4 utk cc Susanti (Rully)
- 850.000 gaji Gustam : 510K kerjaan rangka cc, 340K kerjaan aloevera (Indra)
- 900.000 gaji bang Deris krjaan cc Susanti (Indra)
- 632.500 gaji Tio krjaan cc Susanti (Indra)

Senin, 8/6/2026
Duit keluar :
- 5.000 biaya kekurangan saldo iklan fb (Rully)
- 5.000 biaya kekurangan saldo iklan fb (Rully)
- 25.022 iklan fb (Rully)
- 50.043 iklan fb (Rully)

Selasa, 9/6/2026
Duit keluar :
- 5.000 biaya kekurangan saldo iklan fb (Rully)
- 5.000 biaya kekurangan saldo iklan fb (Rully)
- 14.000 1 pce mata gerinda grid 800 utk aloevera (Indra)
- 32.000 4 m edging kayu pvc cc Susanti (Indra)
- 320.000 4 m kaca film 80% utk aloevera (Indra)
- 52.500 15 lbr amplas utk kerjaan aloevera (Indra)
- 15.000 15 pcs skrup utk kusen aloevera (Indra)
- 25.000 1 pce batu gerinda amplas halus utk aloevera (Indra)

Rabu, 10/6/2026
Duit keluar :
- 22.000 2 pcs mata bor 2.5 mm utk workshop (Indra)
- 18.000 1 pce mata bor 4 mm utk workshop (Indra)`;

describe('parseCostText', () => {
  it('parses user WhatsApp sample with split Gustam line', () => {
    const lines = parseCostText(SAMPLE);
    expect(lines.length).toBe(25);

    const gustam = lines.filter(l => l.item.includes('gaji Gustam'));
    expect(gustam).toHaveLength(2);
    expect(gustam[0].total).toBe(510000);
    expect(gustam[1].total).toBe(340000);
    expect(gustam[0].date).toBe('2026-06-06');
    expect(gustam[0].supplier).toBe('Indra');

    const friday = lines.filter(l => l.date === '2026-06-05');
    expect(friday).toHaveLength(4);
    expect(friday[0].total).toBe(63500);

    const wednesday = lines.filter(l => l.date === '2026-06-10');
    expect(wednesday).toHaveLength(2);

    const total = lines.reduce((s, l) => s + l.total, 0);
    expect(total).toBeGreaterThan(3_400_000);
  });

  it('parses single-line collapsed WhatsApp paste', () => {
    const collapsed = SAMPLE.replace(/\n/g, ' ');
    const lines = parseCostText(collapsed);
    expect(lines.length).toBeGreaterThan(20);
  });

  it('membaca sumber dana dalam kurung, arah masuk/keluar, dan alokasi nominal', () => {
    const real = `Kamis, 3/9/2026
Duit keluar :
202.750 listrik workshop (Dewi)
38.000 mata gerinda asah nipon resibon periode kerjaan Dewi (Indra)

Jumat, 4/9/2026
Duit keluar :
34.000 1 pce colokan t broco stock workshop ( Fina)
22.000 skrup dan solasi bening workshop (Rita)

Sabtu, 12/9/2026
Duit keluar :
720.000 gaji Gustam 1 hari Dewi, 3 hari Lisa (Lisa 180 & Dewi 540)
375.000 gaji bang Deris 1.5 hari Dewi 1 hari servis kitchen set cc, pak apo, rita ( Dewi 225 & kanopi aloevera 150)
660.000 gaji Tio 5.5 hari Dewi (Dewi 660)
562.000 edging 75 m Lisa & Dewi (Lisa/MIu)

Duit masuk :
1.500.000 dp proyek Dewi (Indra)`;

    const lines = parseCostText(real);
    expect(lines).toHaveLength(9);

    const listrik = lines.find((l) => l.item.includes('listrik workshop'))!;
    expect(listrik.direction).toBe('out');
    expect(listrik.fundSource).toBe('Dewi');

    const gerinda = lines.find((l) => l.item.includes('mata gerinda'))!;
    expect(gerinda.fundSource).toBe('Indra');
    expect(gerinda.date).toBe('2026-09-03');

    const colokan = lines.find((l) => l.item.includes('colokan t broco'))!;
    expect(colokan.fundSource).toBe('Fina');
    expect(colokan.needsReview).toBeFalsy();

    const gustam = lines.find((l) => l.item.includes('gaji Gustam'))!;
    expect(gustam.total).toBe(720000);
    expect(gustam.fundSourceSplits).toEqual([
      { source: 'Lisa', amount: 180000 },
      { source: 'Dewi', amount: 540000 },
    ]);
    expect(gustam.needsReview).toBeFalsy();

    const deris = lines.find((l) => l.item.includes('gaji bang Deris'))!;
    expect(deris.fundSourceSplits).toEqual([
      { source: 'Dewi', amount: 225000 },
      { source: 'kanopi aloevera', amount: 150000 },
    ]);

    const tio = lines.find((l) => l.item.includes('gaji Tio'))!;
    expect(tio.fundSource).toBe('Dewi');
    expect(tio.fundSourceSplits).toBeUndefined();

    const edging = lines.find((l) => l.item.includes('edging 75 m'))!;
    expect(edging.fundSourceSplits).toEqual([
      { source: 'Lisa', amount: 281000 },
      { source: 'MIu', amount: 281000 },
    ]);
    expect(edging.needsReview).toBe(true);

    const dp = lines.find((l) => l.item.includes('dp proyek Dewi'))!;
    expect(dp.direction).toBe('in');
    expect(dp.fundSource).toBe('Indra');
  });
});

const WA_PROJECTS = [
  { id: 'p-dewi', name: 'Dewi' },
  { id: 'p-lisa', name: 'Lisa' },
  { id: 'p-fina', name: 'Fina' },
  { id: 'p-rita', name: 'Rita' },
  { id: 'p-rita-gp', name: 'Rita Grand Paris' },
  { id: 'p-kanopi', name: 'Kanopi Aloevera' },
];

const WA_REAL = `Kamis, 3/9/2026
Duit keluar :
202.750 listrik workshop (Dewi)
38.000 mata gerinda asah nipon resibon periode kerjaan Dewi (Indra)

Jumat, 4/9/2026
Duit keluar :
34.000 1 pce colokan t broco stock workshop ( Fina)
127.000 belanja di Prima Raya utk bu Rita (Fina)
24.000 3 m edging kayu Rita Grand Paris (Fina)
22.000 skrup dan solasi bening workshop (Rita)

Sabtu, 12/9/2026
Duit keluar :
720.000 gaji Gustam 1 hari Dewi, 3 hari Lisa (Lisa 180 & Dewi 540)
375.000 gaji bang Deris 1.5 hari Dewi 1 hari servis kitchen set cc, pak apo, rita ( Dewi 225 & kanopi aloevera 150)
660.000 gaji Tio 5.5 hari Dewi (Dewi 660)`;

describe('pola WhatsApp di chat', () => {
  it('mengenali pesan multi-baris Duit keluar', () => {
    expect(looksLikeWhatsAppLedger(WA_REAL)).toBe(true);
    expect(looksLikeWhatsAppLedger('Dewi beli semen 500rb (fina)')).toBe(false);
    expect(looksLikeWhatsAppLedger('halo apa kabar')).toBe(false);
  });

  it('mencocokkan nama proyek, memilih nama terpanjang', () => {
    expect(matchProjectByName('edging kayu Rita Grand Paris', WA_PROJECTS)?.id).toBe('p-rita-gp');
    expect(matchProjectByName('periode kerjaan Dewi', WA_PROJECTS)?.id).toBe('p-dewi');
    expect(matchProjectByName('beli semen', WA_PROJECTS)).toBeNull();
  });

  it('nama di keterangan = proyek tujuan, isi kurung = sumber dana', () => {
    const ledger = parseWhatsAppLedger(WA_REAL, WA_PROJECTS)!;
    expect(ledger.count).toBe(9);

    const listrik = ledger.entries.find((e) => e.description.includes('listrik workshop'))!;
    expect(listrik.targetProjectId).toBe('p-dewi');
    expect(listrik.fundSource).toBe('Dewi');
    expect(listrik.fundSourceProjectId).toBe('p-dewi');

    const gerinda = ledger.entries.find((e) => e.description.includes('mata gerinda'))!;
    expect(gerinda.targetProjectId).toBe('p-dewi');
    expect(gerinda.fundSource).toBe('Indra');
    expect(gerinda.fundSourceProjectId).toBeUndefined();

    const colokan = ledger.entries.find((e) => e.description.includes('colokan t broco'))!;
    expect(colokan.targetProjectId).toBe('p-fina');
    expect(colokan.fundSource).toBe('Fina');

    const ritaGp = ledger.entries.find((e) => e.description.includes('Rita Grand Paris'))!;
    expect(ritaGp.targetProjectId).toBe('p-rita-gp');
    expect(ritaGp.fundSourceProjectId).toBe('p-fina');
  });

  it('memecah alokasi tanda kurung ke proyek masing-masing', () => {
    const ledger = parseWhatsAppLedger(WA_REAL, WA_PROJECTS)!;
    const gustam = ledger.entries.find((e) => e.description.includes('gaji Gustam'))!;
    expect(gustam.splits).toEqual([
      { source: 'Lisa', amount: 180000, projectId: 'p-lisa', projectName: 'Lisa' },
      { source: 'Dewi', amount: 540000, projectId: 'p-dewi', projectName: 'Dewi' },
    ]);

    const real = flattenLedgerToRealizations(ledger);
    const gustamRows = real.filter((r) => r.description.includes('gaji Gustam'));
    expect(gustamRows).toHaveLength(2);
    expect(gustamRows.map((r) => [r.projectId, r.amount])).toEqual([
      ['p-lisa', 180000],
      ['p-dewi', 540000],
    ]);

    const byTarget = Object.fromEntries(
      ledger.byTarget.map((t) => [t.projectName ?? '-', t.total])
    );
    expect(byTarget.Lisa).toBe(180000);
    expect(byTarget.Dewi).toBeGreaterThanOrEqual(540000 + 225000);
  });

  it('memahami pola singkat "Dewi beli semen 500rb (fina)"', () => {
    const r = parseWaShorthand('Dewi beli semen 500rb (fina)', WA_PROJECTS)!;
    expect(r).not.toBeNull();
    expect(r.amount).toBe(500000);
    expect(r.direction).toBe('out');
    expect(r.targetProject?.id).toBe('p-dewi');
    expect(r.fundSource).toBe('fina');
    expect(r.fundSourceProject?.id).toBe('p-fina');
  });

  it('pola singkat: penerimaan dan penolakan pertanyaan', () => {
    const masuk = parseWaShorthand('Dewi terima dp 2jt', WA_PROJECTS)!;
    expect(masuk.direction).toBe('in');
    expect(masuk.amount).toBe(2000000);
    expect(parseWaShorthand('gimana kabar proyek Dewi?', WA_PROJECTS)).toBeNull();
    expect(parseWaShorthand('Dewi beli semen 500rb', WA_PROJECTS)?.fundSource).toBeUndefined();
  });
});
