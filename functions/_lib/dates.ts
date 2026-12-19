// Dates are plain 'YYYY-MM-DD' strings in hotel local time (IST). Arithmetic is done in UTC so it never
// shifts with the server's timezone.

const DAY = 86_400_000;

export const isDay = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};

export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export const diffDays = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/** Nights stayed: check-in up to (not including) check-out */
export function nights(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  for (let d = checkIn; d < checkOut; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Today in India */
export const todayIST = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** 0 = Sunday … 6 = Saturday */
export const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

/** Friday and Saturday nights get the weekend price */
export const isWeekendNight = (d: string) => {
  const w = weekday(d);
  return w === 5 || w === 6;
};

/** Hours from now until noon IST on the given day (negative if past) */
export const hoursUntilNoonIST = (d: string) => (Date.parse(`${d}T12:00:00+05:30`) - Date.now()) / 3_600_000;

/** Group consecutive days that share a value: [{ from, to (inclusive), value }] */
export function runs<T>(days: { night: string; value: T }[], same: (a: T, b: T) => boolean = (a, b) => a === b) {
  const out: { from: string; to: string; value: T }[] = [];
  for (const d of days) {
    const last = out[out.length - 1];
    if (last && addDays(last.to, 1) === d.night && same(last.value, d.value)) last.to = d.night;
    else out.push({ from: d.night, to: d.night, value: d.value });
  }
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDay = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
export const fmtShort = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
export const fmtRange = (from: string, to: string) => (from === to ? fmtShort(from) : `${fmtShort(from)} – ${fmtShort(to)}`);
