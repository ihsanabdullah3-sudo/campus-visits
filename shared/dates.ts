/**
 * Calendar maths on 'YYYY-MM-DD' strings, always through UTC.
 * `new Date("2027-01-14")` shown in Ohio time prints January 13. Keeping dates as
 * plain strings and formatting them in UTC means every visitor sees the college's date.
 */
const DAY = 86_400_000;
const toUtc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const isIsoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toUtc(v)) && toIso(toUtc(v)) === v;
export const addDays = (iso: string, n: number) => toIso(toUtc(iso) + n * DAY);
/** 0 = Sunday. */
export const weekday = (iso: string) => new Date(toUtc(iso)).getUTCDay();
export const mondayOf = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));

/** Today's date where the college is, whatever the visitor's or server's own time zone. */
export const todayIn = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const fmt = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
  return (iso: string) => f.format(toUtc(iso));
};
export const longDay = fmt({ weekday: "long", month: "long", day: "numeric" });
export const shortDay = fmt({ weekday: "short", month: "short", day: "numeric" });
export const monthDay = fmt({ month: "short", day: "numeric" });

export function clock(time: string) {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
