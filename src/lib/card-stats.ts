/**
 * Card stat calculations — shared between the seed script and Edge Functions.
 * Pure functions only; no I/O, no side effects.
 */

// ─── PRNG (Mulberry32, seeded by video_id string) ─────────────────────────────
// Deterministic: the same video_id always produces the same stat sequence.

export function createSeededRng(seed: string): () => number {
  let h = 0x12345678;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(31, h) + seed.charCodeAt(i);
    h |= 0; // keep 32-bit
  }
  return function () {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── Rarity Tier ─────────────────────────────────────────────────────────────

export interface RarityThresholds {
  N: number;
  R: number;
  SR: number;
  UR: number;
}

export function getRarityTier(viewCount: number, thresholds: RarityThresholds): string {
  if (viewCount >= thresholds.UR) return 'UR';
  if (viewCount >= thresholds.SR) return 'SR';
  if (viewCount >= thresholds.R) return 'R';
  return 'N';
}

// ─── Stat Calculation ────────────────────────────────────────────────────────

export interface CardStats {
  atk: number;
  def: number;
}

export const BST_RANGES: Record<string, [number, number]> = {
  N:  [100,  500],
  R:  [501,  1200],
  SR: [1201, 2500],
  UR: [2501, 5000],
  LM: [1,    5000], // wildcard
};

export function calculateStats(
  videoId: string,
  viewCount: number,
  likeCount: number,
  commentCount: number,
  rarityTier: string,
): CardStats {
  const rng = createSeededRng(videoId);
  const [min, max] = BST_RANGES[rarityTier] ?? [100, 500];
  const bst = Math.floor(rng() * (max - min + 1)) + min;

  // ATK skews high when like/view ratio is high (engaging, liked content)
  const likeRatio = viewCount > 0 ? Math.min(likeCount / viewCount, 0.2) : 0;
  const atkBias = 0.5 + likeRatio * 2.5; // 0.5 → 1.0

  // DEF skews high when absolute comment count is high (discussed content)
  const commentBias = Math.min(commentCount / 50_000, 0.4);
  const defBias = 1 - atkBias + commentBias;

  const total = atkBias + defBias;
  const atk = Math.max(1, Math.round(bst * (atkBias / total)));
  const def = Math.max(1, bst - atk);

  return { atk, def };
}

// ─── Bot Detection ───────────────────────────────────────────────────────────

export function isBotSuspected(
  viewCount: number,
  likeCount: number,
  commentCount: number,
): boolean {
  if (viewCount > 100_000 && commentCount === 0) return true;
  if (viewCount > 10_000 && likeCount < 10) return true;
  return false;
}
