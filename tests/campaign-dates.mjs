// Campaign dates for the browser tests, worked out from today. A fixed date
// turns into a past one eventually, and the Planner only counts the dates as
// answered while the start is still ahead, so a hardcoded year quietly disables
// Generate and times the test out. Keep every campaign date relative.

const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function daysFromToday(days) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return iso(d);
}

// A start well clear of today and an end 89 days later: the same 12-week
// campaign length the tests have always used.
export function addDays(start, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
  if (!m) return '';
  const out = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${out.getUTCFullYear()}-${String(out.getUTCMonth() + 1).padStart(2, '0')}-${String(out.getUTCDate()).padStart(2, '0')}`;
}

export const startDate = daysFromToday(30);
export const endDate = daysFromToday(119);

// The last day of a month that is still ahead, for the month-end cases.
export function lastDayOfMonthAfter(months) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return iso(new Date(now.getFullYear(), now.getMonth() + months + 1, 0));
}

// 31 December of this year, or of next year once this one has passed.
export function decemberDay(day) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const year = new Date(now.getFullYear(), 11, day) > now ? now.getFullYear() : now.getFullYear() + 1;
  return iso(new Date(year, 11, day));
}

// The Planner's own rules (src/data.ts), so an assertion can work out what it
// expects instead of hardcoding the answer.
export function twoMonthsAfter(start) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (Number.isNaN(probe.getTime()) || probe.getUTCMonth() !== mo - 1) return '';
  const lastDay = new Date(Date.UTC(y, mo + 2, 0)).getUTCDate();
  const out = new Date(Date.UTC(y, mo + 1, Math.min(d, lastDay)));
  return `${out.getUTCFullYear()}-${String(out.getUTCMonth() + 1).padStart(2, '0')}-${String(out.getUTCDate()).padStart(2, '0')}`;
}

export function weeksAfter(start, weeks) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
  if (!m) return '';
  const out = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + weeks * 7));
  if (Number.isNaN(out.getTime())) return '';
  return `${out.getUTCFullYear()}-${String(out.getUTCMonth() + 1).padStart(2, '0')}-${String(out.getUTCDate()).padStart(2, '0')}`;
}
