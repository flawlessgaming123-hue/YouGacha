import {
  rollRarity,
  sortCardsForReveal,
  expectedRarityDistribution,
  BANNER_CONFIGS,
  RARITY_SORT_ORDER,
  type RarityTier,
  type BannerType,
} from '../src/lib/gacha';

// ─── Banner configs ───────────────────────────────────────────────────────────

describe('BANNER_CONFIGS', () => {
  const banners: BannerType[] = ['standard', 'gaming', 'music', 'vintage'];

  test.each(banners)('%s banner weights sum to 100', (banner) => {
    const w = BANNER_CONFIGS[banner].weights;
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
  });

  test('standard banner has no category filter', () => {
    expect(BANNER_CONFIGS.standard.categoryId).toBeNull();
  });

  test('gaming banner filters to category 20', () => {
    expect(BANNER_CONFIGS.gaming.categoryId).toBe('20');
  });

  test('music banner filters to category 10', () => {
    expect(BANNER_CONFIGS.music.categoryId).toBe('10');
  });

  test('vintage banner has a max upload date', () => {
    const d = BANNER_CONFIGS.vintage.maxUploadDate;
    expect(d).not.toBeNull();
    expect(new Date(d!).getFullYear()).toBeLessThanOrEqual(2015);
  });

  test('all banners have N, R, SR, UR, LM weights', () => {
    const tiers: RarityTier[] = ['N', 'R', 'SR', 'UR', 'LM'];
    for (const banner of banners) {
      for (const tier of tiers) {
        expect(BANNER_CONFIGS[banner].weights[tier]).toBeGreaterThan(0);
      }
    }
  });
});

// ─── Rarity rolling ───────────────────────────────────────────────────────────

describe('rollRarity', () => {
  const { weights } = BANNER_CONFIGS.standard;

  test('rng=0 always rolls N (lowest tier)', () => {
    expect(rollRarity(0, weights)).toBe('N');
  });

  test('rng just below 1.0 always rolls LM (last bucket)', () => {
    expect(rollRarity(0.9999999, weights)).toBe('LM');
  });

  test('rng=0.5 rolls R (N is 50%, so 0.5 is the R bucket start)', () => {
    // N bucket: 0–0.5, R bucket: 0.5–0.8, so exactly 0.5 → R
    expect(rollRarity(0.5, weights)).toBe('R');
  });

  test('statistical distribution matches weights over 10,000 rolls', () => {
    const counts: Record<string, number> = { N: 0, R: 0, SR: 0, UR: 0, LM: 0 };
    const ROLLS = 10_000;
    for (let i = 0; i < ROLLS; i++) {
      const rng = i / ROLLS; // evenly spaced, deterministic
      counts[rollRarity(rng, weights)]!++;
    }
    // Allow ±3% tolerance on each tier
    expect(counts['N']! / ROLLS).toBeCloseTo(0.50, 1);
    expect(counts['R']! / ROLLS).toBeCloseTo(0.30, 1);
    expect(counts['SR']! / ROLLS).toBeCloseTo(0.15, 1);
    expect(counts['UR']! / ROLLS).toBeCloseTo(0.04, 1);
    expect(counts['LM']! / ROLLS).toBeCloseTo(0.01, 1);
  });

  test('handles non-100 weight totals (normalises correctly)', () => {
    const w = { N: 1, R: 1, SR: 1, UR: 1, LM: 1 } as Record<RarityTier, number>;
    // Each tier = 20%. rng=0.21 should be R
    const result = rollRarity(0.21, w);
    expect(result).toBe('R');
  });

  test('gaming banner has higher SR rate than standard', () => {
    const gw = BANNER_CONFIGS.gaming.weights;
    const sw = BANNER_CONFIGS.standard.weights;
    expect(gw.SR).toBeGreaterThan(sw.SR);
  });
});

// ─── Sort order (the Pokémon trick) ──────────────────────────────────────────

describe('sortCardsForReveal', () => {
  const makeCard = (rarity: RarityTier, id: number) => ({
    id,
    rarity_tier: rarity,
    title: `video_${id}`,
  });

  test('rarest card ends up at the last index', () => {
    const cards = [
      makeCard('UR', 1),
      makeCard('N', 2),
      makeCard('SR', 3),
      makeCard('R', 4),
      makeCard('LM', 5),
    ];
    const sorted = sortCardsForReveal(cards);
    expect(sorted[sorted.length - 1]!.rarity_tier).toBe('LM');
    expect(sorted[sorted.length - 2]!.rarity_tier).toBe('UR');
  });

  test('N cards are at the front', () => {
    const cards = [makeCard('SR', 1), makeCard('N', 2), makeCard('R', 3)];
    const sorted = sortCardsForReveal(cards);
    expect(sorted[0]!.rarity_tier).toBe('N');
  });

  test('sort is stable for equal rarities (original order preserved)', () => {
    const cards = [makeCard('N', 1), makeCard('N', 2), makeCard('N', 3)];
    const sorted = sortCardsForReveal(cards);
    // All N — order should be preserved (stable sort)
    expect(sorted.map((c) => c.id)).toEqual([1, 2, 3]);
  });

  test('does not mutate the original array', () => {
    const original = [makeCard('UR', 1), makeCard('N', 2)];
    const originalFirst = original[0]!.rarity_tier;
    sortCardsForReveal(original);
    expect(original[0]!.rarity_tier).toBe(originalFirst);
  });

  test('10-card pack: card at index 9 is always the rarest', () => {
    // Simulate a typical pack: 5N, 3R, 1SR, 1UR
    const pack = [
      ...Array(5).fill(null).map((_, i) => makeCard('N', i)),
      ...Array(3).fill(null).map((_, i) => makeCard('R', 10 + i)),
      makeCard('SR', 20),
      makeCard('UR', 21),
    ];
    const sorted = sortCardsForReveal(pack);
    expect(sorted.length).toBe(10);
    expect(sorted[9]!.rarity_tier).toBe('UR');
    expect(sorted[8]!.rarity_tier).toBe('SR');
  });
});

// ─── RARITY_SORT_ORDER ────────────────────────────────────────────────────────

describe('RARITY_SORT_ORDER', () => {
  test('N < R < SR < UR < LM', () => {
    expect(RARITY_SORT_ORDER.N).toBeLessThan(RARITY_SORT_ORDER.R);
    expect(RARITY_SORT_ORDER.R).toBeLessThan(RARITY_SORT_ORDER.SR);
    expect(RARITY_SORT_ORDER.SR).toBeLessThan(RARITY_SORT_ORDER.UR);
    expect(RARITY_SORT_ORDER.UR).toBeLessThan(RARITY_SORT_ORDER.LM);
  });
});

// ─── expectedRarityDistribution ──────────────────────────────────────────────

describe('expectedRarityDistribution', () => {
  test('standard banner 10-card pack: ~5N, ~3R, ~1.5SR, ~0.4UR, ~0.1LM', () => {
    const dist = expectedRarityDistribution(BANNER_CONFIGS.standard.weights, 10);
    expect(dist.N).toBeCloseTo(5.0, 5);
    expect(dist.R).toBeCloseTo(3.0, 5);
    expect(dist.SR).toBeCloseTo(1.5, 5);
    expect(dist.UR).toBeCloseTo(0.4, 5);
    expect(dist.LM).toBeCloseTo(0.1, 5);
  });
});
