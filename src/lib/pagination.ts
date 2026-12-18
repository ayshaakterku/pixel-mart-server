import { z } from "zod";

/** Page number query parameter (1-based). */
export const pageQueryField = z.coerce.number().int().min(1).default(1);

/** Page size query parameter with a per-endpoint default and cap. */
export function limitQueryField(defaultLimit: number, maxLimit = 50) {
  return z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit);
}
