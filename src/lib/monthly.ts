/**
 * UTC month keys ("YYYY-MM") used by dashboard time-series aggregations.
 * Mongo `$dateToString` with format "%Y-%m" also defaults to UTC, so the keys
 * line up exactly between MongoDB and the zero-filled series built here.
 */

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** Ascending list of the last `count` month keys, ending with `now`'s month. */
export function lastMonthKeys(count: number, now: Date = new Date()): string[] {
  const safeCount = Math.max(0, Math.floor(count));
  const keys: string[] = [];
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  for (let offset = safeCount - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(year, month - offset, 1));
    keys.push(`${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`);
  }

  return keys;
}

/** First instant (UTC) covered by `lastMonthKeys(count, now)`. */
export function monthWindowStart(count: number, now: Date = new Date()): Date {
  const months = Math.max(0, Math.floor(count));
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
}

/** Human label for a "YYYY-MM" key, e.g. "Jan 2026". */
export function monthLabel(monthKey: string): string {
  const [yearText, monthText] = monthKey.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return monthKey;
  }
  return `${MONTH_LABELS[month - 1]} ${year}`;
}

/**
 * Merge aggregated rows keyed by `month` into a complete ascending series,
 * filling months without activity with the supplied zero-row factory.
 */
export function fillMonthlySeries<TRow extends { month: string }, TOut>(
  months: string[],
  rows: TRow[],
  map: (month: string, row: TRow | undefined) => TOut,
): TOut[] {
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  return months.map((month) => map(month, byMonth.get(month)));
}
