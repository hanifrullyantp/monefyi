import { toWibDateString } from '@domain/dates';

/** YYYY-MM-01 bebas bug timezone browser. */
export function startOfMonthDate(d: Date | string): string {
  const ymd = typeof d === 'string' ? toWibDateString(d) : toWibDateString(d);
  return `${ymd.slice(0, 7)}-01`;
}

export function parseYmd(s: string): Date {
  const [y, mo, day] = s.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, day));
}

export function lastDayOfMonth(d: Date | string): number {
  const ymd = typeof d === 'string' ? toWibDateString(d) : toWibDateString(d);
  const year = Number(ymd.slice(0, 4));
  const month = Number(ymd.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Default bulan laporan: bulan proyek dibuat (WIB).
 * Jika end date di 7 hari terakhir bulan -> bulan berikutnya.
 */
export function computeFinanceReportMonth(createdAt: string, endDate?: string | null): string {
  const base = startOfMonthDate(createdAt);
  if (!endDate) return base;

  const endYmd = toWibDateString(endDate);
  const endYear = Number(endYmd.slice(0, 4));
  const endMonth = Number(endYmd.slice(5, 7));
  const dayOfMonth = Number(endYmd.slice(8, 10));
  const daysInMonth = lastDayOfMonth(endYmd);
  if (dayOfMonth > daysInMonth - 7) {
    const next = new Date(Date.UTC(endYear, endMonth, 1));
    return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`;
  }
  return base;
}

/** Month picker value YYYY-MM -> DB date YYYY-MM-01 */
export function monthPickerToReportDate(ym: string): string {
  if (/^\d{4}-\d{2}$/.test(ym)) return `${ym}-01`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(ym)) return ym.slice(0, 7) + '-01';
  return ym;
}

export function reportDateToMonthPicker(reportMonth: string): string {
  return reportMonth.slice(0, 7);
}
