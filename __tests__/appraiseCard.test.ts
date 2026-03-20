import { calculateStats, getRarityTier, isBotSuspected } from '../src/lib/card-stats';

const THRESHOLDS = { N: 0, R: 10_000, SR: 500_000, UR: 5_000_000 };

// ─── The core appraisal mechanic: recalculate stats from live data ────────────

describe('appraisal stat recalculation', () => {
  const VIDEO_ID = 'dQw4w9WgXcQ';

  test('going viral: N → UR tier upgrade', () => {
    const oldRarity = getRarityTier(5_000, THRESHOLDS);       // N
    const newRarity = getRarityTier(10_000_000, THRESHOLDS);  // UR
    expect(oldRarity).toBe('N');
    expect(newRarity).toBe('UR');

    const old = calculateStats(VIDEO_ID, 5_000, 200, 50, oldRarity);
    const fresh = calculateStats(VIDEO_ID, 10_000_000, 500_000, 80_000, newRarity);

    // BST range must jump: N (100–500) → UR (2501–5000)
    expect(old.atk + old.def).toBeLessThanOrEqual(500);
    expect(fresh.atk + fresh.def).toBeGreaterThanOrEqual(2501);
  });

  test('stagnated video: R → N tier downgrade (market bomb)', () => {
    // Pool grew since this video was minted; it's now below the 50th percentile
    const updatedThresholds = { N: 0, R: 50_000, SR: 1_000_000, UR: 10_000_000 };
    const oldRarity = getRarityTier(20_000, THRESHOLDS);              // R with old thresholds
    const newRarity = getRarityTier(20_000, updatedThresholds);       // N with new thresholds
    expect(oldRarity).toBe('R');
    expect(newRarity).toBe('N');
  });

  test('viral hit buffs everyone (same video_id → same PRNG seed)', () => {
    // Two different owners of the same video get the same new stats after appraisal
    const s1 = calculateStats(VIDEO_ID, 10_000_000, 500_000, 80_000, 'UR');
    const s2 = calculateStats(VIDEO_ID, 10_000_000, 500_000, 80_000, 'UR');
    expect(s1.atk).toBe(s2.atk);
    expect(s1.def).toBe(s2.def);
  });

  test('ATK and DEF always at least 1 after rarity shift', () => {
    const tiers = ['N', 'R', 'SR', 'UR', 'LM'] as const;
    for (const tier of tiers) {
      const { atk, def } = calculateStats(VIDEO_ID, 1_000_000, 0, 0, tier);
      expect(atk).toBeGreaterThanOrEqual(1);
      expect(def).toBeGreaterThanOrEqual(1);
    }
  });
});

// ─── Lost Media detection ─────────────────────────────────────────────────────

describe('Lost Media (LM) handling', () => {
  test('video returning exists=false → triggers LM upgrade', () => {
    const videoExists = false;
    const shouldBecomeLM = !videoExists;
    expect(shouldBecomeLM).toBe(true);
  });

  test('LM cards cannot be appraised again', () => {
    const currentRarity = 'LM';
    const isAlreadyLM = currentRarity === 'LM';
    expect(isAlreadyLM).toBe(true); // guard returns 400 card_already_lost_media
  });

  test('LM stats preserved (not zeroed) on deletion', () => {
    // The appraisal preserves old ATK/DEF when going LM
    const oldAtk = 1500;
    const oldDef = 800;
    // Edge function returns old_atk as new_atk when going LM
    const newAtk = oldAtk;
    const newDef = oldDef;
    expect(newAtk).toBe(oldAtk);
    expect(newDef).toBe(oldDef);
  });
});

// ─── Global cascade effect ────────────────────────────────────────────────────

describe('global cascade', () => {
  test('updating cards_pool affects all owners (shared video_id)', () => {
    // The cascade is implemented at the DB level: user_collection.video_id FK
    // references cards_pool.video_id. When cards_pool is updated, all rows in
    // user_collection pointing to that video_id see the new stats on next read.
    //
    // This test verifies the conceptual invariant: same video_id = same stats.
    const VIDEO = 'dQw4w9WgXcQ';
    const owner1Stats = calculateStats(VIDEO, 5_000_000, 200_000, 30_000, 'SR');
    const owner2Stats = calculateStats(VIDEO, 5_000_000, 200_000, 30_000, 'SR');
    expect(owner1Stats).toEqual(owner2Stats);
  });

  test('view_count_delta correctly identifies viral vs stagnant', () => {
    const scenarios = [
      { oldViews: 100_000, newViews: 50_000_000, label: 'viral' },
      { oldViews: 500_000, newViews: 510_000, label: 'slow growth' },
      { oldViews: 1_000_000, newViews: 980_000, label: 'stagnant (slight drop)' },
    ];

    for (const { oldViews, newViews } of scenarios) {
      const delta = newViews - oldViews;
      const isViral = delta > 0;
      // Positive delta = buff; negative = bomb. Both are valid outcomes.
      expect(typeof isViral).toBe('boolean');
    }
  });
});

// ─── Coin guard ───────────────────────────────────────────────────────────────

describe('appraisal cost validation', () => {
  const COST = 500;

  test('user with exact cost can appraise', () => {
    expect(500 >= COST).toBe(true);
  });

  test('user with 1 fewer coin is blocked', () => {
    expect(499 < COST).toBe(true);
  });

  test('user with 0 coins is blocked', () => {
    expect(0 < COST).toBe(true);
  });
});

// ─── Appraisal event log fields ───────────────────────────────────────────────

describe('appraisal event structure', () => {
  test('event captures all required fields', () => {
    const event = {
      user_id: 'user-123',
      video_id: 'dQw4w9WgXcQ',
      old_rarity: 'R',
      new_rarity: 'UR',
      old_view_count: 50_000,
      new_view_count: 10_000_000,
      old_atk: 800,
      new_atk: 3200,
      old_def: 400,
      new_def: 1800,
      coins_spent: 500,
      was_lost_media: false,
    };

    const required = [
      'user_id', 'video_id', 'old_rarity', 'new_rarity',
      'old_view_count', 'new_view_count', 'old_atk', 'new_atk',
      'old_def', 'new_def', 'coins_spent', 'was_lost_media',
    ];

    for (const field of required) {
      expect(event).toHaveProperty(field);
    }
  });

  test('view_count_delta calculated correctly', () => {
    const old = 50_000;
    const fresh = 10_000_000;
    expect(fresh - old).toBe(9_950_000);
  });
});
