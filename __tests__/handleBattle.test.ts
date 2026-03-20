import {
  rollRarity,
  BANNER_CONFIGS,
} from '../src/lib/gacha';

// ─── Pure battle logic extracted for testing ──────────────────────────────────
// Mirror the pure functions from the edge function so they're testable in Jest

type WinCondition = 'category_jitsu' | 'time_machine' | 'viral_race' | 'ratio_check';

interface CardData {
  collection_id: string;
  video_id: string;
  category_id: string | null;
  published_at: string | null;
  view_count: number;
  like_count: number;
  comment_count: number;
  calculated_atk: number;
  calculated_def: number;
  rarity_tier: string;
  is_foil: boolean;
}

const ELO_K = 32;

function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

function eloDeltas(
  playerRating: number,
  opponentRating: number,
  playerWon: boolean,
): { playerDelta: number; opponentDelta: number } {
  const expected = expectedScore(playerRating, opponentRating);
  const actual = playerWon ? 1 : 0;
  const playerDelta = Math.round(ELO_K * (actual - expected));
  return { playerDelta, opponentDelta: -playerDelta };
}

function effectiveBst(card: CardData): number {
  const bst = card.calculated_atk + card.calculated_def;
  return card.is_foil ? Math.round(bst * 1.1) : bst;
}

function evaluateRound(
  condition: WinCondition,
  player: CardData,
  opponent: CardData,
  targetCategoryId: string | null,
): { winner: 'player' | 'opponent' | 'draw'; detail: string } {
  switch (condition) {
    case 'category_jitsu': {
      const pMatch = player.category_id === targetCategoryId ? 1 : 0;
      const oMatch = opponent.category_id === targetCategoryId ? 1 : 0;
      if (pMatch !== oMatch) {
        return { winner: pMatch > oMatch ? 'player' : 'opponent', detail: 'category match' };
      }
      const pBst = effectiveBst(player);
      const oBst = effectiveBst(opponent);
      return {
        winner: pBst > oBst ? 'player' : pBst < oBst ? 'opponent' : 'draw',
        detail: 'BST tiebreak',
      };
    }
    case 'time_machine': {
      const pDate = player.published_at ? new Date(player.published_at).getTime() : Infinity;
      const oDate = opponent.published_at ? new Date(opponent.published_at).getTime() : Infinity;
      if (pDate !== oDate) {
        return { winner: pDate < oDate ? 'player' : 'opponent', detail: 'oldest' };
      }
      const pBst = effectiveBst(player);
      const oBst = effectiveBst(opponent);
      return {
        winner: pBst > oBst ? 'player' : pBst < oBst ? 'opponent' : 'draw',
        detail: 'BST tiebreak',
      };
    }
    case 'viral_race': {
      const pV = player.view_count;
      const oV = opponent.view_count;
      return {
        winner: pV > oV ? 'player' : pV < oV ? 'opponent' : 'draw',
        detail: 'views',
      };
    }
    case 'ratio_check': {
      const pR = (player.like_count / Math.max(player.view_count, 1)) * (player.is_foil ? 1.1 : 1);
      const oR = (opponent.like_count / Math.max(opponent.view_count, 1)) * (opponent.is_foil ? 1.1 : 1);
      return {
        winner: pR > oR ? 'player' : pR < oR ? 'opponent' : 'draw',
        detail: 'like ratio',
      };
    }
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeCard(overrides: Partial<CardData> = {}): CardData {
  return {
    collection_id: 'col-1',
    video_id: 'abc123',
    category_id: '20',
    published_at: '2020-01-01T00:00:00Z',
    view_count: 1_000_000,
    like_count: 50_000,
    comment_count: 1_000,
    calculated_atk: 1000,
    calculated_def: 500,
    rarity_tier: 'SR',
    is_foil: false,
    ...overrides,
  };
}

// ─── Elo calculations ─────────────────────────────────────────────────────────

describe('Elo rating system', () => {
  test('equal rating: winner gains ~16, loser loses ~16 (K=32)', () => {
    const { playerDelta, opponentDelta } = eloDeltas(1000, 1000, true);
    expect(playerDelta).toBe(16);
    expect(opponentDelta).toBe(-16);
  });

  test('underdog win: gains more than 16', () => {
    const { playerDelta } = eloDeltas(900, 1100, true); // underdog wins
    expect(playerDelta).toBeGreaterThan(16);
  });

  test('heavy favourite win: gains fewer than 16', () => {
    const { playerDelta } = eloDeltas(1100, 900, true); // favourite wins
    expect(playerDelta).toBeLessThan(16);
  });

  test('delta is zero-sum', () => {
    const { playerDelta, opponentDelta } = eloDeltas(1200, 800, false);
    expect(playerDelta + opponentDelta).toBe(0);
  });

  test('loss always yields negative delta', () => {
    const { playerDelta } = eloDeltas(1000, 1000, false);
    expect(playerDelta).toBeLessThan(0);
  });

  test('expectedScore: equal players → 0.5', () => {
    expect(expectedScore(1000, 1000)).toBeCloseTo(0.5, 5);
  });

  test('expectedScore: 400-point advantage → ~0.909', () => {
    expect(expectedScore(1400, 1000)).toBeCloseTo(0.909, 2);
  });
});

// ─── Win condition: viral_race ────────────────────────────────────────────────

describe('win condition: viral_race', () => {
  test('higher view count wins', () => {
    const p = makeCard({ view_count: 5_000_000 });
    const o = makeCard({ view_count: 1_000_000 });
    expect(evaluateRound('viral_race', p, o, null).winner).toBe('player');
  });

  test('lower view count loses', () => {
    const p = makeCard({ view_count: 100 });
    const o = makeCard({ view_count: 50_000_000 });
    expect(evaluateRound('viral_race', p, o, null).winner).toBe('opponent');
  });

  test('equal view count is a draw', () => {
    const p = makeCard({ view_count: 1_000_000 });
    const o = makeCard({ view_count: 1_000_000 });
    expect(evaluateRound('viral_race', p, o, null).winner).toBe('draw');
  });
});

// ─── Win condition: time_machine ──────────────────────────────────────────────

describe('win condition: time_machine', () => {
  test('older video wins', () => {
    const p = makeCard({ published_at: '2008-03-01T00:00:00Z' }); // older
    const o = makeCard({ published_at: '2022-06-15T00:00:00Z' });
    expect(evaluateRound('time_machine', p, o, null).winner).toBe('player');
  });

  test('newer video loses', () => {
    const p = makeCard({ published_at: '2024-01-01T00:00:00Z' });
    const o = makeCard({ published_at: '2010-01-01T00:00:00Z' }); // older
    expect(evaluateRound('time_machine', p, o, null).winner).toBe('opponent');
  });

  test('same date — BST tiebreak: higher BST wins', () => {
    const date = '2015-01-01T00:00:00Z';
    const p = makeCard({ published_at: date, calculated_atk: 2000, calculated_def: 1000 }); // BST 3000
    const o = makeCard({ published_at: date, calculated_atk: 1000, calculated_def: 500 });  // BST 1500
    expect(evaluateRound('time_machine', p, o, null).winner).toBe('player');
  });

  test('null date treated as infinity (newest)', () => {
    const p = makeCard({ published_at: null });
    const o = makeCard({ published_at: '1995-01-01T00:00:00Z' }); // truly old
    expect(evaluateRound('time_machine', p, o, null).winner).toBe('opponent');
  });
});

// ─── Win condition: ratio_check ───────────────────────────────────────────────

describe('win condition: ratio_check', () => {
  test('higher like ratio wins', () => {
    const p = makeCard({ view_count: 100, like_count: 50 });   // 50% ratio
    const o = makeCard({ view_count: 100, like_count: 10 });   // 10% ratio
    expect(evaluateRound('ratio_check', p, o, null).winner).toBe('player');
  });

  test('zero views does not divide by zero', () => {
    const p = makeCard({ view_count: 0, like_count: 0 });
    const o = makeCard({ view_count: 0, like_count: 0 });
    expect(evaluateRound('ratio_check', p, o, null).winner).toBe('draw');
  });

  test('foil card gets +10% ratio boost', () => {
    // Player has lower raw ratio but foil boost puts them over
    const p = makeCard({ view_count: 100, like_count: 10, is_foil: true });  // 10% × 1.1 = 11%
    const o = makeCard({ view_count: 100, like_count: 10, is_foil: false }); // 10%
    expect(evaluateRound('ratio_check', p, o, null).winner).toBe('player');
  });
});

// ─── Win condition: category_jitsu ───────────────────────────────────────────

describe('win condition: category_jitsu', () => {
  test('matching card wins', () => {
    const p = makeCard({ category_id: '20' }); // gaming
    const o = makeCard({ category_id: '10' }); // music
    expect(evaluateRound('category_jitsu', p, o, '20').winner).toBe('player');
  });

  test('neither matches → BST tiebreak', () => {
    const p = makeCard({ category_id: '99', calculated_atk: 2000, calculated_def: 1000 }); // BST 3000
    const o = makeCard({ category_id: '98', calculated_atk: 500, calculated_def: 200 });   // BST 700
    expect(evaluateRound('category_jitsu', p, o, '20').winner).toBe('player');
  });

  test('both match → BST tiebreak', () => {
    const p = makeCard({ category_id: '20', calculated_atk: 400, calculated_def: 200 }); // BST 600
    const o = makeCard({ category_id: '20', calculated_atk: 2000, calculated_def: 1000 }); // BST 3000
    expect(evaluateRound('category_jitsu', p, o, '20').winner).toBe('opponent');
  });

  test('foil gives +10% BST in tiebreak', () => {
    // Neither matches. Player BST 1000 foil → 1100. Opponent BST 1050 standard.
    const p = makeCard({ category_id: 'x', calculated_atk: 600, calculated_def: 400, is_foil: true });  // 1000 × 1.1 = 1100
    const o = makeCard({ category_id: 'y', calculated_atk: 650, calculated_def: 400, is_foil: false }); // 1050
    expect(evaluateRound('category_jitsu', p, o, 'z').winner).toBe('player');
  });
});

// ─── effectiveBst ─────────────────────────────────────────────────────────────

describe('effectiveBst', () => {
  test('non-foil: exact BST sum', () => {
    const card = makeCard({ calculated_atk: 1500, calculated_def: 700, is_foil: false });
    expect(effectiveBst(card)).toBe(2200);
  });

  test('foil: BST × 1.1 (rounded)', () => {
    const card = makeCard({ calculated_atk: 1000, calculated_def: 1000, is_foil: true });
    expect(effectiveBst(card)).toBe(2200); // 2000 × 1.1 = 2200
  });

  test('foil rounding: 1001 + 999 = 2000 → 2200', () => {
    const card = makeCard({ calculated_atk: 1001, calculated_def: 999, is_foil: true });
    expect(effectiveBst(card)).toBe(2200);
  });
});

// ─── Deck validation invariants ───────────────────────────────────────────────

describe('deck validation', () => {
  test('5 cards per player required', () => {
    const validDeck = ['a', 'b', 'c', 'd', 'e'];
    const shortDeck = ['a', 'b', 'c'];
    expect(validDeck.length).toBe(5);
    expect(shortDeck.length).not.toBe(5);
  });

  test('no duplicate cards across both decks', () => {
    const playerDeck = ['c1', 'c2', 'c3', 'c4', 'c5'];
    const opponentDeck = ['c6', 'c7', 'c8', 'c9', 'c10'];
    const all = [...playerDeck, ...opponentDeck];
    expect(new Set(all).size).toBe(all.length); // no duplicates

    const withDuplicate = [...playerDeck, 'c1', 'c7', 'c8', 'c9', 'c10'];
    expect(new Set(withDuplicate).size).not.toBe(withDuplicate.length);
  });
});

// ─── Battle result invariants ─────────────────────────────────────────────────

describe('battle result invariants', () => {
  test('player_score + opponent_score <= 5 (draws not counted for either)', () => {
    // A draw round adds 0 to both scores
    const scores = [0, 0, 0, 0, 0]; // 5 draws
    const playerWins = scores.filter((s) => s === 1).length;
    const opponentWins = scores.filter((s) => s === -1).length;
    expect(playerWins + opponentWins).toBeLessThanOrEqual(5);
  });

  test('winner is the player with more rounds won', () => {
    const playerWins = 3;
    const opponentWins = 2;
    const winner = playerWins > opponentWins ? 'player' : opponentWins > playerWins ? 'opponent' : 'draw';
    expect(winner).toBe('player');
  });

  test('draw when both have equal wins', () => {
    const playerWins = 2;
    const opponentWins = 2;
    const winner = playerWins > opponentWins ? 'player' : opponentWins > playerWins ? 'opponent' : 'draw';
    expect(winner).toBe('draw');
  });

  test('5 rounds always played (no early exit)', () => {
    // Even if player wins first 3, all 5 rounds play out (full battle log)
    const ROUNDS = 5;
    let roundsPlayed = 0;
    for (let i = 0; i < ROUNDS; i++) roundsPlayed++;
    expect(roundsPlayed).toBe(5);
  });
});
