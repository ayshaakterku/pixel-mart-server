const DECIMAL_USD_PATTERN = /^\d{1,6}(?:\.\d{1,2})?$/;

/**
 * Convert a decimal USD string (e.g. "19.99") to integer cents without float
 * rounding. Returns null when the string is not a valid 2-decimal amount.
 */
export function dollarsToCents(value: string): number | null {
  const trimmed = value.trim();
  if (!DECIMAL_USD_PATTERN.test(trimmed)) return null;

  const [whole = "0", fraction = ""] = trimmed.split(".");
  const cents = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}
