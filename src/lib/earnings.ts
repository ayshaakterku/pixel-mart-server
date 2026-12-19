import type { Document } from "mongodb";

/** Platform commission taken from each successful sale (10%). */
export const PLATFORM_COMMISSION_RATE = 0.1;

/**
 * Commission in integer USD cents. Rounds half up so commission and seller net
 * always add back up to the gross sale amount.
 */
export function platformCommissionCents(grossCents: number): number {
  if (!Number.isFinite(grossCents) || grossCents <= 0) return 0;
  return Math.floor(grossCents * PLATFORM_COMMISSION_RATE + 0.5);
}

/** Seller net earnings (90%) in integer USD cents for one sale. */
export function sellerNetCents(grossCents: number): number {
  if (!Number.isFinite(grossCents) || grossCents <= 0) return 0;
  return Math.max(0, grossCents - platformCommissionCents(grossCents));
}

/**
 * MongoDB aggregation expression computing the same rounded 10% commission on
 * an integer-cents field (e.g. `$items.finalAmount`).
 */
export function commissionExpression(field: string): Document {
  return {
    $floor: {
      $add: [{ $multiply: [field, PLATFORM_COMMISSION_RATE] }, 0.5],
    },
  };
}
