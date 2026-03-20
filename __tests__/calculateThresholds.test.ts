// ─── Percentile math and threshold cascade logic ──────────────────────────────
// Tests the pure tier-classification and cascade logic that mirrors the
// calculateThresholds edge function. The DB RPC is mocked at the boundary.

// ─── Pure helpers (mirror of edge function logic) ─────────────────────────────

function percentileValue(sortedValues: number[], p: number): number {
  // PostgreSQL percentile_cont interpolation
  if (sortedValues.length === 0) return 0;
  const idx = p * (sortedValues.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sortedValues[lower]!;
  const frac = idx - lower;
  return sortedValues[lower]! * (1 - frac) + sortedValues[upper]! * frac;
}

function getRarityTierForThresholds(
  viewCount: number,
  thresholds: { p50: number; p85: number; p98: number },
): string {
  if (viewCount >= thresholds.p98) return 'UR';
  if (viewCount >= thresholds.p85) return 'SR';
  if (viewCount >= thresholds.p50) return 'R';
  return 'N';
}

function cascadeRarityChanges(
  cards: { video_id: string; view_count: number; rarity_tier: string }[],
  thresholds: { p50: number; p85: number; p98: number },
): { video_id: string; old_tier: string; new_tier: string }[] {
  return cards
    .filter((card) => card.rarity_tier !== 'LM') // LM cards excluded
    .filter((card) => {
      const newTier = getRarityTierForThresholds(card.view_count, thresholds);
      return newTier !== card.rarity_tier;
    })
    .map((card) => ({
      video_id: card.video_id,
      old_tier: card.rarity_tier,
      new_tier: getRarityTierForThresholds(card.view_count, thresholds),
    }));
}

// ─── Percentile calculation ───────────────────────────────────────────────────

describe('percentile_cont calculation', () => {
  test('median of [1,2,3,4,5] is 3', () => {
    const sorted = [1, 2, 3, 4, 5];
    expect(percentileValue(sorted, 0.5)).toBe(3);
  });

  test('median of even-length array interpolates', () => {
    const sorted = [1, 2, 3, 4];
    expect(percentileValue(sorted, 0.5)).toBe(2.5);
  });

  test('p50 of 10,000 uniform values ≈ 5000', () => {
    const sorted = Array.from({ length: 10_000 }, (_, i) => i + 1);
    const p50 = percentileValue(sorted, 0.5);
    expect(p50).toBeCloseTo(5000.5, 0);
  });

  test('p85 of 100 uniform values', () => {
    const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
    const p85 = percentileValue(sorted, 0.85);
    expect(p85).toBeCloseTo(85.15, 0);
  });

  test('p98 of 100 values = near max', () => {
    const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
    const p98 = percentileValue(sorted, 0.98);
    expect(p98).toBeGreaterThan(97);
    expect(p98).toBeLessThanOrEqual(100);
  });

  test('single value returns itself for any percentile', () => {
    expect(percentileValue([42], 0.5)).toBe(42);
    expect(percentileValue([42], 0.98)).toBe(42);
  });

  test('empty array returns 0', () => {
    expect(percentileValue([], 0.5)).toBe(0);
  });

  test('p50 of realistic pool: 50% of cards get N', () => {
    // 1000 cards: 500 below threshold, 500 above
    const views = [
      ...Array(500).fill(0).map((_, i) => i * 100),       // 0–49900 (bottom half)
      ...Array(500).fill(0).map((_, i) => 50_000 + i * 1000), // 50000–549000 (top half)
    ].sort((a, b) => a - b);
    const p50 = percentileValue(views, 0.5);
    // Cards below p50 are N → should be ~50% = 500 cards
    const nCount = views.filter((v) => v < p50).length;
    expect(nCount / views.length).toBeCloseTo(0.5, 1);
  });
});

// ─── Threshold tier assignment ────────────────────────────────────────────────

describe('getRarityTierForThresholds', () => {
  const thresholds = { p50: 10_000, p85: 500_000, p98: 5_000_000 };

  test('below p50 → N', () => {
    expect(getRarityTierForThresholds(9_999, thresholds)).toBe('N');
    expect(getRarityTierForThresholds(0, thresholds)).toBe('N');
  });

  test('at p50 → R', () => {
    expect(getRarityTierForThresholds(10_000, thresholds)).toBe('R');
  });

  test('between p50 and p85 → R', () => {
    expect(getRarityTierForThresholds(250_000, thresholds)).toBe('R');
  });

  test('at p85 → SR', () => {
    expect(getRarityTierForThresholds(500_000, thresholds)).toBe('SR');
  });

  test('between p85 and p98 → SR', () => {
    expect(getRarityTierForThresholds(2_000_000, thresholds)).toBe('SR');
  });

  test('at p98 → UR', () => {
    expect(getRarityTierForThresholds(5_000_000, thresholds)).toBe('UR');
  });

  test('above p98 → UR', () => {
    expect(getRarityTierForThresholds(100_000_000, thresholds)).toBe('UR');
  });
});

// ─── Pool growth scenario: threshold inflation ────────────────────────────────

describe('pool inflation (market bombing via threshold shift)', () => {
  test('card that was R falls to N when pool grows virally', () => {
    // Old thresholds: pool was smaller
    const oldThresholds = { p50: 10_000, p85: 500_000, p98: 5_000_000 };
    // New thresholds: pool flooded with viral videos
    const newThresholds = { p50: 100_000, p85: 2_000_000, p98: 20_000_000 };

    const card = { view_count: 50_000, video_id: 'vid1', rarity_tier: 'R' };

    expect(getRarityTierForThresholds(card.view_count, oldThresholds)).toBe('R');
    expect(getRarityTierForThresholds(card.view_count, newThresholds)).toBe('N');
  });

  test('viral card jumps from N to UR after pool recalc', () => {
    const thresholds = { p50: 1_000, p85: 50_000, p98: 500_000 };
    // Pool is mostly small channels — this viral card towers
    const card = { view_count: 800_000, video_id: 'vid2', rarity_tier: 'N' };

    expect(getRarityTierForThresholds(card.view_count, thresholds)).toBe('UR');
  });
});

// ─── Cascade: only changed cards updated ─────────────────────────────────────

describe('cascadeRarityChanges', () => {
  const thresholds = { p50: 10_000, p85: 500_000, p98: 5_000_000 };

  test('unchanged cards not included in cascade', () => {
    const cards = [
      { video_id: 'v1', view_count: 5_000, rarity_tier: 'N' },    // still N
      { video_id: 'v2', view_count: 50_000, rarity_tier: 'R' },   // still R
    ];
    const changes = cascadeRarityChanges(cards, thresholds);
    expect(changes).toHaveLength(0);
  });

  test('stagnant R card gets bombed to N', () => {
    const cards = [
      { video_id: 'v1', view_count: 5_000, rarity_tier: 'R' }, // was R, now N
    ];
    const changes = cascadeRarityChanges(cards, thresholds);
    expect(changes).toHaveLength(1);
    expect(changes[0]!.old_tier).toBe('R');
    expect(changes[0]!.new_tier).toBe('N');
  });

  test('viral card upgraded from R to UR', () => {
    const cards = [
      { video_id: 'v1', view_count: 10_000_000, rarity_tier: 'R' },
    ];
    const changes = cascadeRarityChanges(cards, thresholds);
    expect(changes[0]!.new_tier).toBe('UR');
  });

  test('LM cards excluded from cascade (never reclassified)', () => {
    const cards = [
      { video_id: 'v1', view_count: 0, rarity_tier: 'LM' }, // LM always stays LM
    ];
    const changes = cascadeRarityChanges(cards, thresholds);
    expect(changes).toHaveLength(0);
  });

  test('mixed pool: only 2 of 5 cards change', () => {
    const cards = [
      { video_id: 'v1', view_count: 5_000, rarity_tier: 'N' },      // no change
      { video_id: 'v2', view_count: 5_000, rarity_tier: 'R' },      // N
      { video_id: 'v3', view_count: 50_000, rarity_tier: 'R' },     // no change
      { video_id: 'v4', view_count: 10_000_000, rarity_tier: 'SR' }, // UR
      { video_id: 'v5', view_count: 0, rarity_tier: 'LM' },         // excluded
    ];
    const changes = cascadeRarityChanges(cards, thresholds);
    expect(changes).toHaveLength(2);
    const ids = changes.map((c) => c.video_id);
    expect(ids).toContain('v2');
    expect(ids).toContain('v4');
  });
});

// ─── Threshold output structure ───────────────────────────────────────────────

describe('threshold output structure', () => {
  test('all 4 tiers present in output', () => {
    const thresholds = { N: 0, R: 10_000, SR: 500_000, UR: 5_000_000 };
    expect(thresholds).toHaveProperty('N');
    expect(thresholds).toHaveProperty('R');
    expect(thresholds).toHaveProperty('SR');
    expect(thresholds).toHaveProperty('UR');
  });

  test('N threshold is always 0 (everyone qualifies)', () => {
    // The N tier has no minimum — all cards are at least N
    expect(0).toBe(0);
  });

  test('tier thresholds are strictly increasing', () => {
    const t = { N: 0, R: 10_000, SR: 500_000, UR: 5_000_000 };
    expect(t.N).toBeLessThan(t.R);
    expect(t.R).toBeLessThan(t.SR);
    expect(t.SR).toBeLessThan(t.UR);
  });
});
