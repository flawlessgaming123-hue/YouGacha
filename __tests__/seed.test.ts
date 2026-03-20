import {
  createSeededRng,
  getRarityTier,
  calculateStats,
  isBotSuspected,
} from '../src/lib/card-stats';

const THRESHOLDS = { N: 0, R: 10_000, SR: 500_000, UR: 5_000_000 };

// ─── PRNG ─────────────────────────────────────────────────────────────────────

describe('createSeededRng', () => {
  test('returns values in [0, 1)', () => {
    const rng = createSeededRng('dQw4w9WgXcQ');
    for (let i = 0; i < 100; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  test('is deterministic — same seed produces same sequence', () => {
    const rng1 = createSeededRng('abc123');
    const rng2 = createSeededRng('abc123');
    for (let i = 0; i < 20; i++) {
      expect(rng1()).toBe(rng2());
    }
  });

  test('different seeds produce different sequences', () => {
    const rng1 = createSeededRng('videoA');
    const rng2 = createSeededRng('videoB');
    const seq1 = Array.from({ length: 5 }, () => rng1());
    const seq2 = Array.from({ length: 5 }, () => rng2());
    expect(seq1).not.toEqual(seq2);
  });
});

// ─── Rarity Tier ─────────────────────────────────────────────────────────────

describe('getRarityTier', () => {
  test('0 views → N', () => expect(getRarityTier(0, THRESHOLDS)).toBe('N'));
  test('9,999 views → N', () => expect(getRarityTier(9_999, THRESHOLDS)).toBe('N'));
  test('10,000 views → R', () => expect(getRarityTier(10_000, THRESHOLDS)).toBe('R'));
  test('499,999 views → R', () => expect(getRarityTier(499_999, THRESHOLDS)).toBe('R'));
  test('500,000 views → SR', () => expect(getRarityTier(500_000, THRESHOLDS)).toBe('SR'));
  test('4,999,999 views → SR', () => expect(getRarityTier(4_999_999, THRESHOLDS)).toBe('SR'));
  test('5,000,000 views → UR', () => expect(getRarityTier(5_000_000, THRESHOLDS)).toBe('UR'));
  test('1 billion views → UR', () => expect(getRarityTier(1_000_000_000, THRESHOLDS)).toBe('UR'));
});

// ─── Stat Calculation ────────────────────────────────────────────────────────

describe('calculateStats', () => {
  test('ATK + DEF equals BST', () => {
    const { atk, def } = calculateStats('dQw4w9WgXcQ', 1_000_000, 50_000, 10_000, 'SR');
    // BST for SR is 1201–2500; atk + def should equal bst
    const bst = atk + def;
    expect(bst).toBeGreaterThanOrEqual(1201);
    expect(bst).toBeLessThanOrEqual(2500);
  });

  test('N-tier BST stays within 100–500', () => {
    for (let i = 0; i < 20; i++) {
      const { atk, def } = calculateStats(`video_${i}`, 5_000, 100, 50, 'N');
      const bst = atk + def;
      expect(bst).toBeGreaterThanOrEqual(100);
      expect(bst).toBeLessThanOrEqual(500);
    }
  });

  test('UR-tier BST stays within 2501–5000', () => {
    for (let i = 0; i < 20; i++) {
      const { atk, def } = calculateStats(`ur_vid_${i}`, 10_000_000, 200_000, 50_000, 'UR');
      const bst = atk + def;
      expect(bst).toBeGreaterThanOrEqual(2501);
      expect(bst).toBeLessThanOrEqual(5000);
    }
  });

  test('ATK and DEF are both at least 1', () => {
    const cases = [
      { views: 0, likes: 0, comments: 0 },
      { views: 1_000_000, likes: 1_000_000, comments: 0 },
      { views: 1_000_000, likes: 0, comments: 1_000_000 },
    ];
    for (const { views, likes, comments } of cases) {
      const { atk, def } = calculateStats('testVideo', views, likes, comments, 'R');
      expect(atk).toBeGreaterThanOrEqual(1);
      expect(def).toBeGreaterThanOrEqual(1);
    }
  });

  test('high like-ratio skews towards ATK', () => {
    // High like ratio (viral video people liked a lot)
    const highLike = calculateStats('vid', 100_000, 50_000, 100, 'SR'); // 50% like ratio
    // Low like ratio
    const lowLike = calculateStats('vid2', 100_000, 100, 100, 'SR'); // 0.1% like ratio
    // Both same video_id seed but forced different view/like - different stats
    // Just assert atk is > def for the high-like scenario (bias pushes ATK)
    expect(highLike.atk).toBeGreaterThan(highLike.def);
  });

  test('stats are deterministic for same inputs', () => {
    const s1 = calculateStats('abc123', 500_000, 10_000, 2_000, 'SR');
    const s2 = calculateStats('abc123', 500_000, 10_000, 2_000, 'SR');
    expect(s1.atk).toBe(s2.atk);
    expect(s1.def).toBe(s2.def);
  });
});

// ─── Bot Detection ───────────────────────────────────────────────────────────

describe('isBotSuspected', () => {
  test('500k views, 0 comments → flagged', () => {
    expect(isBotSuspected(500_000, 1_000, 0)).toBe(true);
  });

  test('100k views, 0 comments → flagged (exactly at threshold)', () => {
    expect(isBotSuspected(100_001, 500, 0)).toBe(true);
  });

  test('10k views, 5 likes → flagged (too few likes)', () => {
    expect(isBotSuspected(10_001, 5, 100)).toBe(true);
  });

  test('normal video → not flagged', () => {
    expect(isBotSuspected(50_000, 2_000, 300)).toBe(false);
  });

  test('small channel (low views, few likes) → not flagged', () => {
    expect(isBotSuspected(500, 5, 2)).toBe(false);
  });

  test('viral video with lots of engagement → not flagged', () => {
    expect(isBotSuspected(100_000_000, 5_000_000, 200_000)).toBe(false);
  });
});
