/**
 * Gacha system — rarity rolling, single pack config, reveal sort order.
 * Shared Edge Function module.
 */
export type RarityTier = 'N' | 'R' | 'SR' | 'UR' | 'LM';
export type Element    = 'FLAME' | 'FROST' | 'FLOW' | 'VIRAL';

// Single pack: all elements, all rarities, standard weights.
// banner_type kept in the API for forward-compatibility but always resolves here.
export interface PackConfig {
  weights: Record<RarityTier, number>;
}

export const PACK_CONFIG: PackConfig = {
  weights: { N: 50, R: 30, SR: 15, UR: 4, LM: 1 },
};

// ── Element triangle ──────────────────────────────────────────────────────────
// FLAME > FROST > FLOW > FLAME   (rock-paper-scissors)
// VIRAL loses to everything; VIRAL vs VIRAL → compare BST

/** Returns 1 if elementA beats elementB, -1 if loses, 0 if draw / neutral */
export function compareElements(a: Element, b: Element): 1 | -1 | 0 {
  if (a === b) return 0;
  if (a === 'VIRAL') return -1;
  if (b === 'VIRAL') return 1;
  if (a === 'FLAME' && b === 'FROST') return 1;
  if (a === 'FROST' && b === 'FLOW')  return 1;
  if (a === 'FLOW'  && b === 'FLAME') return 1;
  return -1; // a loses to b
}

// ── Rarity rolling ────────────────────────────────────────────────────────────
export function rollRarity(rng: number, weights: Record<RarityTier, number>): RarityTier {
  const tiers: RarityTier[] = ['N', 'R', 'SR', 'UR', 'LM'];
  const total = tiers.reduce((sum, t) => sum + (weights[t] ?? 0), 0);
  if (total === 0) return 'N';
  let cursor = 0;
  for (const tier of tiers) {
    cursor += (weights[tier] ?? 0) / total;
    if (rng < cursor) return tier;
  }
  return 'N';
}

export const RARITY_SORT_ORDER: Record<RarityTier, number> = { N: 0, R: 1, SR: 2, UR: 3, LM: 4 };

export function sortCardsForReveal<T extends { rarity_tier: string }>(cards: T[]): T[] {
  return [...cards].sort(
    (a, b) =>
      (RARITY_SORT_ORDER[a.rarity_tier as RarityTier] ?? 0) -
      (RARITY_SORT_ORDER[b.rarity_tier as RarityTier] ?? 0),
  );
}

// ── Legacy banner compat (accepted in API but ignored for filtering) ──────────
export type BannerType = 'standard' | 'gaming' | 'music' | 'vintage';
export interface BannerConfig {
  weights: Record<RarityTier, number>;
  categoryId: string | null;
  maxUploadDate: string | null;
}
// All banner types now use PACK_CONFIG weights with no category/date filter.
export const BANNER_CONFIGS: Record<BannerType, BannerConfig> = {
  standard: { weights: PACK_CONFIG.weights, categoryId: null, maxUploadDate: null },
  gaming:   { weights: PACK_CONFIG.weights, categoryId: null, maxUploadDate: null },
  music:    { weights: PACK_CONFIG.weights, categoryId: null, maxUploadDate: null },
  vintage:  { weights: PACK_CONFIG.weights, categoryId: null, maxUploadDate: null },
};
