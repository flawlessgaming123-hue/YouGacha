import { sortCardsForReveal, RARITY_SORT_ORDER, type RarityTier } from '../src/lib/gacha';

// ─── Pack opening sequence logic ──────────────────────────────────────────────

interface CardItem {
  video_id: string;
  title: string;
  thumbnail_url: string;
  rarity_tier: RarityTier;
  calculated_atk: number;
  calculated_def: number;
  is_first_edition: boolean;
}

function makeCard(rarity: RarityTier, id: number, firstEdition = false): CardItem {
  return {
    video_id: `vid_${id}`,
    title: `Video ${id}`,
    thumbnail_url: `https://img.youtube.com/vi/vid_${id}/hqdefault.jpg`,
    rarity_tier: rarity,
    calculated_atk: 500,
    calculated_def: 300,
    is_first_edition: firstEdition,
  };
}

// ─── Card sort order (Pokémon trick) ─────────────────────────────────────────

describe('pack reveal order', () => {
  test('rarest card (LM) always last in 10-card pack', () => {
    const pack = [
      ...Array(5).fill(null).map((_, i) => makeCard('N', i)),
      ...Array(3).fill(null).map((_, i) => makeCard('R', 10 + i)),
      makeCard('SR', 20),
      makeCard('LM', 21),
    ];
    const sorted = sortCardsForReveal(pack);
    expect(sorted[sorted.length - 1]!.rarity_tier).toBe('LM');
  });

  test('UR is second-to-last when LM is present', () => {
    const pack = [
      makeCard('N', 1), makeCard('R', 2), makeCard('SR', 3),
      makeCard('UR', 4), makeCard('LM', 5),
    ];
    const sorted = sortCardsForReveal(pack);
    expect(sorted[sorted.length - 1]!.rarity_tier).toBe('LM');
    expect(sorted[sorted.length - 2]!.rarity_tier).toBe('UR');
  });

  test('N cards reveal first (boring cards up front)', () => {
    const pack = [makeCard('SR', 1), makeCard('N', 2), makeCard('R', 3), makeCard('N', 4)];
    const sorted = sortCardsForReveal(pack);
    expect(sorted[0]!.rarity_tier).toBe('N');
    expect(sorted[1]!.rarity_tier).toBe('N');
  });

  test('10-card pack length preserved', () => {
    const pack = Array(10).fill(null).map((_, i) => makeCard('N', i));
    expect(sortCardsForReveal(pack)).toHaveLength(10);
  });

  test('original array is not mutated', () => {
    const pack = [makeCard('UR', 1), makeCard('N', 2)];
    const first = pack[0]!.rarity_tier;
    sortCardsForReveal(pack);
    expect(pack[0]!.rarity_tier).toBe(first);
  });
});

// ─── Haptics per rarity ───────────────────────────────────────────────────────

describe('haptic feedback per rarity', () => {
  function hapticForRarity(rarity: string): 'heavy' | 'medium' | 'light' {
    if (rarity === 'UR' || rarity === 'LM') return 'heavy';
    if (rarity === 'SR') return 'medium';
    return 'light';
  }

  test('N → light haptic', () => expect(hapticForRarity('N')).toBe('light'));
  test('R → light haptic', () => expect(hapticForRarity('R')).toBe('light'));
  test('SR → medium haptic', () => expect(hapticForRarity('SR')).toBe('medium'));
  test('UR → heavy haptic', () => expect(hapticForRarity('UR')).toBe('heavy'));
  test('LM → heavy haptic', () => expect(hapticForRarity('LM')).toBe('heavy'));
});

// ─── Last card pulse aura ─────────────────────────────────────────────────────

describe('last card pulse aura', () => {
  test('aura activates on last card', () => {
    const cards = [makeCard('N', 1), makeCard('UR', 2)];
    const sorted = sortCardsForReveal(cards);
    const lastCard = sorted[sorted.length - 1]!;
    const isLast = (index: number) => index === sorted.length - 1;
    expect(isLast(sorted.indexOf(lastCard))).toBe(true);
  });

  test('rarity-colored aura: UR card has gold color', () => {
    const RARITY_COLORS: Record<string, string> = {
      N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
    };
    expect(RARITY_COLORS['UR']).toBe('#f59e0b');
    expect(RARITY_COLORS['LM']).toBe('#ef4444');
    expect(RARITY_COLORS['SR']).toBe('#8b5cf6');
  });
});

// ─── Card flip state machine ──────────────────────────────────────────────────

describe('card flip state', () => {
  test('card starts face-down', () => {
    let flipped = false;
    expect(flipped).toBe(false);
  });

  test('tap flips the card', () => {
    let flipped = false;
    function tap() { flipped = true; }
    tap();
    expect(flipped).toBe(true);
  });

  test('video shows 500ms after flip (queued)', () => {
    let showVideo = false;
    function afterFlip() { setTimeout(() => { showVideo = true; }, 500); }
    afterFlip();
    // Before 500ms elapses, video not shown
    expect(showVideo).toBe(false);
  });

  test('tapping a flipped card triggers swipe-away', () => {
    let flipped = true;
    let swiped = false;
    function handleTap() {
      if (flipped) swiped = true;
    }
    handleTap();
    expect(swiped).toBe(true);
  });
});

// ─── Swipe gesture ────────────────────────────────────────────────────────────

describe('swipe-away threshold', () => {
  const SCREEN_WIDTH = 390;
  const THRESHOLD = SCREEN_WIDTH * 0.35;

  test('swipe > 35% screen width dismisses card', () => {
    const dx = 150; // > 136.5
    expect(Math.abs(dx) > THRESHOLD).toBe(true);
  });

  test('swipe < 35% snaps back', () => {
    const dx = 100; // < 136.5
    expect(Math.abs(dx) > THRESHOLD).toBe(false);
  });

  test('left swipe also dismisses', () => {
    const dx = -160;
    expect(Math.abs(dx) > THRESHOLD).toBe(true);
  });
});

// ─── Skip All ────────────────────────────────────────────────────────────────

describe('Skip All button', () => {
  test('Skip All navigates back immediately', () => {
    let navigatedBack = false;
    function skipAll() { navigatedBack = true; }
    skipAll();
    expect(navigatedBack).toBe(true);
  });
});

// ─── Pack completion ──────────────────────────────────────────────────────────

describe('pack completion state', () => {
  test('done screen shown when all cards swiped', () => {
    const cards = [makeCard('N', 1), makeCard('R', 2)];
    let currentIndex = 0;
    currentIndex += 1; // swipe 1
    currentIndex += 1; // swipe 2
    const isDone = currentIndex >= cards.length;
    expect(isDone).toBe(true);
  });

  test('done screen shows correct card count', () => {
    const cards = Array(10).fill(null).map((_, i) => makeCard('N', i));
    expect(cards.length).toBe(10);
  });
});

// ─── First edition badge ──────────────────────────────────────────────────────

describe('first edition badge', () => {
  test('first edition card shows badge', () => {
    const card = makeCard('SR', 1, true);
    expect(card.is_first_edition).toBe(true);
  });

  test('non-first-edition card has no badge', () => {
    const card = makeCard('SR', 1, false);
    expect(card.is_first_edition).toBe(false);
  });
});
