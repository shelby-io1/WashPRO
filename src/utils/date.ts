import type { DateFormatOption, DateRangeFilter, ISODate, ISOTimestamp } from '../types/domain';

export type DatePreset = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year';

/**
 * Returns local date string (YYYY-MM-DD) in Asia/Karachi (UTC+5) timezone.
 * Asia/Karachi has no DST, so UTC+5 offset is exact and works identically offline.
 */
export function getKarachiToday(now: Date = new Date()): ISODate {
  const karachiMs = now.getTime() + 5 * 60 * 60 * 1000;
  const d = new Date(karachiMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getKarachiTime(now: Date = new Date()): string {
  const karachiMs = now.getTime() + 5 * 60 * 60 * 1000;
  const d = new Date(karachiMs);
  const hours = String(d.getUTCHours()).padStart(2, '0');
  const minutes = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function getNowISO(): ISOTimestamp {
  return new Date().toISOString();
}

export function getYearFromISODate(date: ISODate): number {
  return Number(date.slice(0, 4));
}

function addDays(isoDate: ISODate, deltaDays: number): ISODate {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getDateRangeForPreset(preset: DatePreset, now: Date = new Date()): DateRangeFilter {
  const today = getKarachiToday(now);
  const [year, month, day] = today.split('-').map(Number);

  switch (preset) {
    case 'today':
      return { startDate: today, endDate: today };
    case 'yesterday': {
      const yest = addDays(today, -1);
      return { startDate: yest, endDate: yest };
    }
    case 'this_week': {
      const dt = new Date(Date.UTC(year, month - 1, day));
      const dayOfWeek = dt.getUTCDay(); // 0=Sun .. 6=Sat
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      return { startDate: addDays(today, diffToMonday), endDate: today };
    }
    case 'this_month': {
      const start = `${year}-${String(month).padStart(2, '0')}-01`;
      return { startDate: start, endDate: today };
    }
    case 'this_year': {
      return { startDate: `${year}-01-01`, endDate: today };
    }
  }
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDisplayDate(isoDate: ISODate, format: DateFormatOption = 'DD/MM/YYYY'): string {
  if (!isoDate || isoDate.length < 10) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  if (!y || !m || !d) return isoDate;
  switch (format) {
    case 'YYYY-MM-DD':
      return `${y}-${m}-${d}`;
    case 'DD MMM YYYY':
      return `${d} ${MONTHS_SHORT[Number(m) - 1] ?? m} ${y}`;
    case 'DD/MM/YYYY':
    default:
      return `${d}/${m}/${y}`;
  }
}
