import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FEATURED_LIMIT,
  FEATURED_POOL_LIMIT,
  selectDailyFeatured,
  utcDayKey,
} from "../modules/home/home.rotation.js";

const pool = Array.from(
  { length: FEATURED_POOL_LIMIT },
  (_, index) => `product-${String(index).padStart(2, "0")}`,
);

describe("daily featured rotation", () => {
  it("keys days in UTC", () => {
    assert.equal(utcDayKey(new Date("2026-12-26T00:00:00.000Z")), "2026-12-26");
    assert.equal(utcDayKey(new Date("2026-12-26T23:59:59.999Z")), "2026-12-26");
    assert.equal(utcDayKey(new Date("2026-12-27T00:00:00.000Z")), "2026-12-27");
  });

  it("picks six unique products in quality order for the same UTC day", () => {
    const morning = selectDailyFeatured(
      pool,
      FEATURED_LIMIT,
      new Date("2026-12-26T00:05:00.000Z"),
    );
    const evening = selectDailyFeatured(
      pool,
      FEATURED_LIMIT,
      new Date("2026-12-26T23:55:00.000Z"),
    );

    assert.equal(morning.length, FEATURED_LIMIT);
    assert.equal(new Set(morning).size, FEATURED_LIMIT);
    assert.deepEqual(morning, evening);

    const indices = morning.map((item) => pool.indexOf(item));
    assert.deepEqual(indices, [...indices].sort((a, b) => a - b));
  });

  it("changes the picks on the next UTC day", () => {
    const selections = new Set<string>();
    for (let day = 0; day < 7; day += 1) {
      const now = new Date(Date.UTC(2026, 11, 20 + day));
      selections.add(selectDailyFeatured(pool, FEATURED_LIMIT, now).join(","));
    }
    assert.ok(selections.size > 1, "expected featured picks to rotate across days");
  });

  it("gives every pool product exposure over time", () => {
    const seen = new Set<string>();
    for (let day = 0; day < 60; day += 1) {
      const now = new Date(Date.UTC(2026, 0, 1 + day));
      for (const item of selectDailyFeatured(pool, FEATURED_LIMIT, now)) {
        seen.add(item);
      }
    }
    assert.equal(seen.size, pool.length);
  });

  it("returns the whole pool when it is smaller than the limit", () => {
    const small = pool.slice(0, 4);
    assert.deepEqual(
      selectDailyFeatured(small, FEATURED_LIMIT, new Date("2026-12-26T00:00:00.000Z")),
      small,
    );
    assert.deepEqual(selectDailyFeatured([], FEATURED_LIMIT), []);
    assert.deepEqual(selectDailyFeatured(pool, 0), []);
  });
});
