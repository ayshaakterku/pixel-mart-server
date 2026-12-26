/**
 * Daily featured-product rotation.
 *
 * The Featured shelf is drawn from a quality-ranked pool of approved products
 * (rating, review count, sales, recency). A deterministic PRNG seeded with the
 * UTC calendar day shuffles that pool and picks six items, so every visitor
 * sees the same shelf for the whole day and the shelf changes on the next UTC
 * day. Picked items keep the pool's quality order for display.
 */

/** Number of featured products shown on the Home page. */
export const FEATURED_LIMIT = 6;
/** Top approved products eligible for the daily featured rotation. */
export const FEATURED_POOL_LIMIT = 18;

/** UTC calendar day key, e.g. "2026-12-26". */
export function utcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** FNV-1a 32-bit hash used to turn the day key into a stable PRNG seed. */
function hashSeed(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Small deterministic PRNG (Mulberry32) returning floats in [0, 1). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pick up to `limit` items from a quality-ordered pool for the given UTC day,
 * preserving the pool's order. The same UTC day always returns the same picks.
 */
export function selectDailyFeatured<T>(
  pool: readonly T[],
  limit: number = FEATURED_LIMIT,
  now: Date = new Date(),
): T[] {
  if (limit <= 0 || pool.length === 0) return [];
  if (pool.length <= limit) return [...pool];

  const rng = mulberry32(hashSeed(`featured:${utcDayKey(now)}`));
  const shuffled = pool.map((_, index) => index);
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const atI = shuffled[i];
    const atJ = shuffled[j];
    if (atI === undefined || atJ === undefined) continue;
    shuffled[i] = atJ;
    shuffled[j] = atI;
  }

  const picked = new Set(shuffled.slice(0, limit));
  return pool.filter((_, index) => picked.has(index));
}
