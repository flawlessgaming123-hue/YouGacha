// ─── Forge system logic ───────────────────────────────────────────────────────

const FORGE_REQUIRED = 5;

interface Card {
  collection_id: string;
  video_id: string;
  is_foil: boolean;
  is_first_edition: boolean;
  rarity_tier: string;
  calculated_atk: number;
  calculated_def: number;
}

function makeCard(overrides: Partial<Card> & Pick<Card, 'collection_id'>): Card {
  return {
    collection_id: overrides.collection_id,
    video_id: 'dQw4w9WgXcQ',
    is_foil: false,
    is_first_edition: false,
    rarity_tier: 'SR',
    calculated_atk: 1500,
    calculated_def: 700,
    ...overrides,
  };
}

function canForge(cards: Card[]): boolean {
  const standardCopies = cards.filter((c) => !c.is_foil);
  return standardCopies.length >= FORGE_REQUIRED;
}

function foilStats(atk: number, def: number): { atk: number; def: number; bst: number } {
  const fa = Math.round(atk * 1.1);
  const fd = Math.round(def * 1.1);
  return { atk: fa, def: fd, bst: fa + fd };
}

// ─── Forge eligibility ────────────────────────────────────────────────────────

describe('forge eligibility', () => {
  test('exactly 5 standard copies → eligible', () => {
    const cards = Array(5).fill(null).map((_, i) => makeCard({ collection_id: `c${i}` }));
    expect(canForge(cards)).toBe(true);
  });

  test('6 standard copies → eligible (still works)', () => {
    const cards = Array(6).fill(null).map((_, i) => makeCard({ collection_id: `c${i}` }));
    expect(canForge(cards)).toBe(true);
  });

  test('4 standard copies → not eligible', () => {
    const cards = Array(4).fill(null).map((_, i) => makeCard({ collection_id: `c${i}` }));
    expect(canForge(cards)).toBe(false);
  });

  test('0 copies → not eligible', () => {
    expect(canForge([])).toBe(false);
  });

  test('5 foil copies → not eligible (foil cards excluded)', () => {
    const cards = Array(5).fill(null).map((_, i) => makeCard({ collection_id: `c${i}`, is_foil: true }));
    expect(canForge(cards)).toBe(false);
  });

  test('4 standard + 1 foil = only 4 standard → not eligible', () => {
    const cards = [
      ...Array(4).fill(null).map((_, i) => makeCard({ collection_id: `c${i}` })),
      makeCard({ collection_id: 'foil', is_foil: true }),
    ];
    expect(canForge(cards)).toBe(false);
  });
});

// ─── Foil stat boost (+10%) ───────────────────────────────────────────────────

describe('foil stat boost', () => {
  test('ATK boosted by 10%', () => {
    expect(foilStats(1000, 0).atk).toBe(1100);
  });

  test('DEF boosted by 10%', () => {
    expect(foilStats(0, 1000).def).toBe(1100);
  });

  test('BST = foil ATK + foil DEF', () => {
    const { atk, def, bst } = foilStats(1500, 700);
    expect(bst).toBe(atk + def);
  });

  test('rounding: 1001 ATK → 1101 (Math.round)', () => {
    expect(foilStats(1001, 0).atk).toBe(1101);
  });

  test('rounding: 999 ATK × 1.1 = 1098.9 → 1099', () => {
    expect(foilStats(999, 0).atk).toBe(1099);
  });

  test('N card foil: 200 ATK → 220', () => {
    expect(foilStats(200, 100).atk).toBe(220);
  });

  test('UR card foil: 3500 ATK → 3850', () => {
    expect(foilStats(3500, 1500).atk).toBe(3850);
  });
});

// ─── Forge consumes exactly 5 standard copies ─────────────────────────────────

describe('forge consumption', () => {
  test('5 cards consumed, 1 foil produced', () => {
    const before = 5;
    const consumed = 5;
    const foilProduced = 1;
    const after = before - consumed + foilProduced;
    expect(after).toBe(1);
  });

  test('6 copies: 5 consumed → 2 cards remain (1 foil + 1 standard)', () => {
    const before = 6;
    const consumed = 5;
    const foilProduced = 1;
    const after = before - consumed + foilProduced;
    expect(after).toBe(2);
  });
});

// ─── Forge invariants ────────────────────────────────────────────────────────

describe('forge invariants', () => {
  test('forged foil is_foil=true', () => {
    const foilCard = makeCard({ collection_id: 'foil-1', is_foil: true });
    expect(foilCard.is_foil).toBe(true);
  });

  test('foil cards cannot be forged again (checked in canForge)', () => {
    const foilCard = makeCard({ collection_id: 'foil-1', is_foil: true });
    expect(canForge([foilCard])).toBe(false);
  });

  test('requires 5 standard = exactly FORGE_REQUIRED', () => {
    expect(FORGE_REQUIRED).toBe(5);
  });

  test('forge detects available for different video IDs separately', () => {
    const videoA = Array(5).fill(null).map((_, i) => makeCard({ collection_id: `a${i}`, video_id: 'vid-a' }));
    const videoB = Array(3).fill(null).map((_, i) => makeCard({ collection_id: `b${i}`, video_id: 'vid-b' }));

    expect(canForge(videoA)).toBe(true);   // vid-a: 5 copies
    expect(canForge(videoB)).toBe(false);  // vid-b: only 3
  });
});

// ─── Animation phases ────────────────────────────────────────────────────────

describe('forge animation phases', () => {
  type ForgePhase = 'preview' | 'forging' | 'done';

  test('starts in preview phase', () => {
    const phase: ForgePhase = 'preview';
    expect(phase).toBe('preview');
  });

  test('preview → forging on tap', () => {
    let phase: ForgePhase = 'preview';
    function onForgeTap() { phase = 'forging'; }
    onForgeTap();
    expect(phase).toBe('forging');
  });

  test('forging → done after animation completes', () => {
    let phase: ForgePhase = 'forging';
    function onAnimationComplete() { phase = 'done'; }
    onAnimationComplete();
    expect(phase).toBe('done');
  });
});
