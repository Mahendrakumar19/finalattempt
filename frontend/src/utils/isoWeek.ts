/**
 * ISO week number and the year that week belongs to. The last days of December can be in week 1 of
 * the next year (and early January in week 52/53 of the previous one), so the two always go together.
 */
export function getISOWeek(dateStr: string): { week: number; year: number } {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (isNaN(d.getTime())) return { week: 0, year: 0 };
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  return { week: Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7), year };
}

/** Path of the weekly page that covers a date (today in India by default). */
export function weeklyPath(dateStr: string = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })): string {
  const { week, year } = getISOWeek(dateStr);
  return `/current-affairs/weekly/week-${week}-${year}`;
}
