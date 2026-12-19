import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ObjectId } from "mongodb";
import { ZodError } from "zod";
import {
  commissionExpression,
  platformCommissionCents,
  sellerNetCents,
} from "../lib/earnings.js";
import {
  fillMonthlySeries,
  lastMonthKeys,
  monthLabel,
  monthWindowStart,
} from "../lib/monthly.js";
import {
  adminOrdersQuerySchema,
  adminPaymentsQuerySchema,
  adminReviewsQuerySchema,
  adminUsersQuerySchema,
  changeUserRoleSchema,
  moderateReviewSchema,
} from "../modules/admin/admin.validation.js";
import { sellerReviewsQuerySchema } from "../modules/seller/seller.validation.js";
import { checkoutOrderSchema } from "../modules/orders/order.validation.js";

describe("earnings commission helpers", () => {
  it("computes an integer-safe 10% commission and 90% net", () => {
    assert.equal(platformCommissionCents(1000), 100);
    assert.equal(sellerNetCents(1000), 900);
    assert.equal(platformCommissionCents(4900), 490);
    assert.equal(sellerNetCents(4900), 4410);
  });

  it("rounds half up to the nearest cent and never loses a cent", () => {
    for (const gross of [50, 99, 101, 1999, 3333, 12345, 999999, 1000000]) {
      const commission = platformCommissionCents(gross);
      const net = sellerNetCents(gross);
      assert.equal(commission + net, gross);
      assert.equal(commission, Math.floor(gross * 0.1 + 0.5));
    }
    assert.equal(platformCommissionCents(1999), 200);
    assert.equal(sellerNetCents(1999), 1799);
    assert.equal(platformCommissionCents(0), 0);
    assert.equal(platformCommissionCents(-100), 0);
    assert.equal(sellerNetCents(Number.NaN), 0);
  });

  it("builds a MongoDB expression for the same rounded commission", () => {
    const expression = commissionExpression("$items.finalAmount");
    assert.deepEqual(expression, {
      $floor: { $add: [{ $multiply: ["$items.finalAmount", 0.1] }, 0.5] },
    });
  });
});

describe("monthly series helpers", () => {
  const now = new Date("2026-01-15T10:00:00.000Z");

  it("builds ascending UTC month keys ending at the current month", () => {
    const keys = lastMonthKeys(12, now);
    assert.equal(keys.length, 12);
    assert.equal(keys[0], "2025-02");
    assert.equal(keys[10], "2025-12");
    assert.equal(keys[11], "2026-01");
    assert.deepEqual(lastMonthKeys(3, now), ["2025-11", "2025-12", "2026-01"]);
    assert.deepEqual(lastMonthKeys(0, now), []);
  });

  it("computes the UTC window start for last-N-month aggregations", () => {
    assert.equal(monthWindowStart(12, now).toISOString(), "2025-02-01T00:00:00.000Z");
    assert.equal(monthWindowStart(1, now).toISOString(), "2026-01-01T00:00:00.000Z");
  });

  it("labels month keys and falls back safely", () => {
    assert.equal(monthLabel("2026-01"), "Jan 2026");
    assert.equal(monthLabel("2025-12"), "Dec 2025");
    assert.equal(monthLabel("invalid"), "invalid");
  });

  it("fills missing months with zero values while preserving order", () => {
    const rows = [
      { month: "2025-12", orders: 2, revenue: 5000 },
      { month: "2026-01", orders: 1, revenue: 2000 },
    ];
    const series = fillMonthlySeries(
      ["2025-11", "2025-12", "2026-01"],
      rows,
      (month, row) => ({
        month,
        label: monthLabel(month),
        orders: row?.orders ?? 0,
        revenue: row?.revenue ?? 0,
      }),
    );
    assert.deepEqual(series, [
      { month: "2025-11", label: "Nov 2025", orders: 0, revenue: 0 },
      { month: "2025-12", label: "Dec 2025", orders: 2, revenue: 5000 },
      { month: "2026-01", label: "Jan 2026", orders: 1, revenue: 2000 },
    ]);
  });
});

describe("dashboard validation schemas", () => {
  it("rejects client-supplied role/status payloads on checkout", () => {
    assert.throws(
      () =>
        checkoutOrderSchema.parse({
          productIds: [new ObjectId().toHexString()],
          total: 1,
        }),
      ZodError,
    );
  });

  it("accepts only one of the three roles for admin role changes", () => {
    assert.equal(changeUserRoleSchema.parse({ role: "seller" }).role, "seller");
    assert.throws(() => changeUserRoleSchema.parse({ role: "superadmin" }), ZodError);
    assert.throws(
      () => changeUserRoleSchema.parse({ role: "admin", status: "blocked" }),
      ZodError,
    );
  });

  it("requires a clear moderation reason for review removal", () => {
    assert.equal(
      moderateReviewSchema.parse({ reason: "Spam or promotional content" }).reason,
      "Spam or promotional content",
    );
    assert.throws(() => moderateReviewSchema.parse({}), ZodError);
    assert.throws(() => moderateReviewSchema.parse({ reason: "spam" }), ZodError);
    assert.throws(
      () => moderateReviewSchema.parse({ reason: "Spam content here", extra: 1 }),
      ZodError,
    );
  });

  it("parses admin list filters and pagination defaults", () => {
    const users = adminUsersQuerySchema.parse({ role: "seller", status: "active" });
    assert.equal(users.page, 1);
    assert.equal(users.limit, 10);
    assert.throws(() => adminUsersQuerySchema.parse({ role: "owner" }), ZodError);

    const orders = adminOrdersQuerySchema.parse({ q: "PM-", status: "paid", page: "2" });
    assert.equal(orders.page, 2);
    assert.throws(() => adminOrdersQuerySchema.parse({ status: "refunded" }), ZodError);

    const payments = adminPaymentsQuerySchema.parse({ status: "failed", limit: "25" });
    assert.equal(payments.limit, 25);
    assert.throws(() => adminPaymentsQuerySchema.parse({ status: "disputed" }), ZodError);

    const reviews = adminReviewsQuerySchema.parse({ rating: "5", status: "removed" });
    assert.equal(reviews.rating, 5);
    assert.equal(reviews.status, "removed");
    assert.throws(() => adminReviewsQuerySchema.parse({ rating: "6" }), ZodError);
    assert.throws(
      () => adminReviewsQuerySchema.parse({ productId: "not-an-id" }),
      ZodError,
    );
  });

  it("validates seller review filters by product and rating", () => {
    const parsed = sellerReviewsQuerySchema.parse({
      productId: new ObjectId().toHexString(),
      rating: "4",
    });
    assert.equal(parsed.rating, 4);
    assert.throws(() => sellerReviewsQuerySchema.parse({ rating: "0" }), ZodError);
    assert.throws(
      () => sellerReviewsQuerySchema.parse({ productId: "nope" }),
      ZodError,
    );
  });
});
