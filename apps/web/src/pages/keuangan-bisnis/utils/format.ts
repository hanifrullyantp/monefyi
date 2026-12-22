export const formatRupiah = (value: number): string => {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value).replace('IDR', 'Rp ').trim();
};

export const formatRupiahFull = (value: number): string => {
  return formatRupiah(value);
};

export const formatRupiahCompact = (value: number): string => {
  if (value >= 1_000_000_000) return `Rp ${(value / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  if (value >= 1_000_000) return `Rp ${(value / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  if (value >= 1_000) return `Rp ${(value / 1_000).toFixed(0)} Rb`;
  return formatRupiah(value);
};

export const formatRupiahShort = (value: number): string => {
  return formatRupiahCompact(value);
};

export const formatTanggal = (tanggal: string): string => {
  const d = new Date(tanggal);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const formatTanggalPendek = (tanggal: string): string => {
  const d = new Date(tanggal);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
};

export const selisihHari = (tanggal: string): number => {
  const today = new Date();
  const t = new Date(tanggal);
  return Math.ceil((t.getTime() - today.getTime()) / 86400000);
};

export const hitungNilaiSisaPraBayar = (totalBayar: number, totalHari: number, tanggalMulai: string): number => {
  const today = new Date();
  const mulai = new Date(tanggalMulai);
  const hariTerpakai = Math.max(0, Math.floor((today.getTime() - mulai.getTime()) / 86400000));
  const sisaHari = Math.max(0, totalHari - hariTerpakai);
  return (sisaHari / totalHari) * totalBayar;
};

export const hitungPersentasePraBayar = (totalHari: number, tanggalMulai: string): number => {
  const today = new Date();
  const mulai = new Date(tanggalMulai);
  const hariTerpakai = Math.max(0, Math.floor((today.getTime() - mulai.getTime()) / 86400000));
  return Math.min(100, (hariTerpakai / totalHari) * 100);
};

export const tanggalHariIni = (d = new Date()): string => {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const tanggalHariIniJakarta = (now = new Date()): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const pick = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
};

export const tanggalAkhirBulan = (ym: string): string => {
  const [year, month] = ym.split('-').map(Number);
  if (!year || !month) return ym;
  const d = new Date(Date.UTC(year, month, 0));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

export const selisihHariTanggal = (dari: string, sampai: string): number => {
  const a = Date.parse(`${String(dari).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(sampai).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86400000);
};

export const hitungNilaiSisaPraBayarPada = (
  totalBayar: number,
  totalHari: number,
  tanggalMulai: string,
  asOfDate: string,
): number => {
  if (!(totalHari > 0)) return 0;
  const hari = Math.max(0, Math.min(selisihHariTanggal(tanggalMulai, asOfDate), totalHari));
  return Math.max(0, ((totalHari - hari) / totalHari) * totalBayar);
};

export const bulanSekarang = (d = new Date()): string => {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const getBulanOptions = (): { value: string; label: string }[] => {
  const opts = [];
  const now = new Date();
  for (let i = -5; i <= 1; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    opts.push({ value, label });
  }
  return opts;
};
