/**
 * Gacha system — rarity rolling, banner configs, pack sort order.
 * Pure functions; compatible with Node.js and Deno.
 */

export type RarityTier = 'N' | 'R' | 'SR' | 'UR' | 'LM';
export type BannerType = 'standard' | 'gaming' | 'music' | 'vintage';

export interface BannerConfig {
  /** Percentage weights — must sum to 100. */
  weights: Record<RarityTier, number>;
  /** YouTube category_id filter, or null for any. */
  categoryId: string | null;
  /** Upper bound on upload_date (ISO string), or null for any. Vintage banner uses this. */
  maxUploadDate: string | null;
}

/**
 * Banner definitions.
 * Gaming and Music have boosted SR/UR rates for their respective categories.
 * Vintage restricts to videos uploaded before 2015 and boosts R/SR for classic finds.
 */
export const BANNER_CONFIGS: Record<BannerType, BannerConfig> = {
  standard: {
    weights: { N: 50, R: 30, SR: 15, UR: 4, LM: 1 },
    categoryId: null,
    maxUploadDate: null,
  },
  gaming: {
    weights: { N: 44, R: 30, SR: 19, UR: 6, LM: 1 },
    categoryId: '20', // YouTube category: Gaming
    maxUploadDate: null,
  },
  music: {
    weights: { N: 44, R: 30, SR: 19, UR: 6, LM: 1 },
    categoryId: '10', // YouTube category: Music
    maxUploadDate: null,
  },
  vintage: {
    weights: { N: 39, R: 35, SR: 20, UR: 5, LM: 1 },
    categoryId: null,
    maxUploadDate: '2015-01-01T00:00:00.000Z',
  },
};

/**
 * Given a random number in [0, 1), returns the rolled rarity tier.
 * Weights are percentage values that need not sum to exactly 100 (they are
 * normalised internally) so configs can be tweaked without breaking.
 */
export function rollRarity(rng: number, weights: Record<RarityTier, number>): RarityTier {
  const tiers: RarityTier[] = ['N', 'R', 'SR', 'UR', 'LM'];
  const total = tiers.reduce((sum, t) => sum + (weights[t] ?? 0), 0);
  if (total === 0) return 'N';

  let cursor = 0;
  for (const tier of tiers) {
    cursor += (weights[tier] ?? 0) / total;
    if (rng < cursor) return tier;
  }
  return 'N'; // floating-point safety fallback
}

/**
 * Sort order for the pack reveal.
 * Cards are sorted weakest → strongest so the rarest card sits at index 9
 * (the back of the deck) — maximising suspense ("the Pokémon trick").
 * LM is placed last as it's the biggest surprise.
 */
export const RARITY_SORT_ORDER: Record<RarityTier, number> = {
  N: 0,
  R: 1,
  SR: 2,
  UR: 3,
  LM: 4,
};

export function sortCardsForReveal<T extends { rarity_tier: string }>(cards: T[]): T[] {
  return [...cards].sort(
    (a, b) =>
      (RARITY_SORT_ORDER[a.rarity_tier as RarityTier] ?? 0) -
      (RARITY_SORT_ORDER[b.rarity_tier as RarityTier] ?? 0),
  );
}

/** Returns how many cards of each rarity are expected in a 10-card pack given the weights. */
export function expectedRarityDistribution(
  weights: Record<RarityTier, number>,
  packSize = 10,
): Record<RarityTier, number> {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const result = {} as Record<RarityTier, number>;
  for (const tier of Object.keys(weights) as RarityTier[]) {
    result[tier] = ((weights[tier] ?? 0) / total) * packSize;
  }
  return result;
}
