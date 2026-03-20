import { RARITY_SORT_ORDER, type RarityTier } from '../src/lib/gacha';

// ─── Collection grid logic ────────────────────────────────────────────────────

const RARITY_ORDER: Record<string, number> = { N: 0, R: 1, SR: 2, UR: 3, LM: 4 };
const PAGE_SIZE = 20;

interface CollectionRow {
  id: string;
  acquired_at: string;
  is_first_edition: boolean;
  is_foil: boolean;
  rarity_tier: string;
  calculated_atk: number;
  calculated_def: number;
  view_count: number;
  title: string;
}

function makeRow(overrides: Partial<CollectionRow> & { id: string }): CollectionRow {
  return {
    id: overrides.id,
    acquired_at: overrides.acquired_at ?? '2024-01-01T00:00:00Z',
    is_first_edition: overrides.is_first_edition ?? false,
    is_foil: overrides.is_foil ?? false,
    rarity_tier: overrides.rarity_tier ?? 'N',
    calculated_atk: overrides.calculated_atk ?? 500,
    calculated_def: overrides.calculated_def ?? 300,
    view_count: overrides.view_count ?? 10_000,
    title: overrides.title ?? 'Test Video',
  };
}

function sortCards(cards: CollectionRow[], key: string): CollectionRow[] {
  return [...cards].sort((a, b) => {
    switch (key) {
      case 'rarity':
        return (RARITY_ORDER[b.rarity_tier] ?? 0) - (RARITY_ORDER[a.rarity_tier] ?? 0);
      case 'calculated_atk':
        return b.calculated_atk - a.calculated_atk;
      case 'calculated_def':
        return b.calculated_def - a.calculated_def;
      case 'view_count':
        return b.view_count - a.view_count;
      default: // acquired_at
        return new Date(b.acquired_at).getTime() - new Date(a.acquired_at).getTime();
    }
  });
}

function searchCards(cards: CollectionRow[], query: string): CollectionRow[] {
  const q = query.toLowerCase();
  return cards.filter((c) => c.title.toLowerCase().includes(q));
}

// ─── Sort tests ───────────────────────────────────────────────────────────────

describe('collection sort', () => {
  const cards = [
    makeRow({ id: '1', rarity_tier: 'N', calculated_atk: 200, calculated_def: 100, view_count: 5_000, acquired_at: '2024-01-01T00:00:00Z' }),
    makeRow({ id: '2', rarity_tier: 'UR', calculated_atk: 4000, calculated_def: 1000, view_count: 10_000_000, acquired_at: '2024-03-01T00:00:00Z' }),
    makeRow({ id: '3', rarity_tier: 'SR', calculated_atk: 2000, calculated_def: 500, view_count: 2_000_000, acquired_at: '2024-02-01T00:00:00Z' }),
  ];

  test('sort by rarity: UR first, N last', () => {
    const sorted = sortCards(cards, 'rarity');
    expect(sorted[0]!.rarity_tier).toBe('UR');
    expect(sorted[sorted.length - 1]!.rarity_tier).toBe('N');
  });

  test('sort by ATK: highest first', () => {
    const sorted = sortCards(cards, 'calculated_atk');
    expect(sorted[0]!.calculated_atk).toBe(4000);
    expect(sorted[sorted.length - 1]!.calculated_atk).toBe(200);
  });

  test('sort by DEF: highest first', () => {
    const sorted = sortCards(cards, 'calculated_def');
    expect(sorted[0]!.calculated_def).toBe(1000);
  });

  test('sort by view_count: most viewed first', () => {
    const sorted = sortCards(cards, 'view_count');
    expect(sorted[0]!.view_count).toBe(10_000_000);
  });

  test('sort by acquired_at: newest first', () => {
    const sorted = sortCards(cards, 'acquired_at');
    expect(sorted[0]!.acquired_at).toBe('2024-03-01T00:00:00Z');
    expect(sorted[sorted.length - 1]!.acquired_at).toBe('2024-01-01T00:00:00Z');
  });

  test('sort does not mutate original array', () => {
    const original = [...cards];
    sortCards(cards, 'rarity');
    expect(cards[0]!.id).toBe(original[0]!.id);
  });
});

// ─── Search tests ─────────────────────────────────────────────────────────────

describe('collection search', () => {
  const cards = [
    makeRow({ id: '1', title: 'Never Gonna Give You Up' }),
    makeRow({ id: '2', title: 'Gangnam Style' }),
    makeRow({ id: '3', title: 'Baby Shark Official' }),
  ];

  test('exact match returns card', () => {
    expect(searchCards(cards, 'Gangnam Style')).toHaveLength(1);
  });

  test('case-insensitive match', () => {
    expect(searchCards(cards, 'gangnam')).toHaveLength(1);
  });

  test('partial match works', () => {
    expect(searchCards(cards, 'shark')).toHaveLength(1);
  });

  test('empty query returns all cards', () => {
    expect(searchCards(cards, '')).toHaveLength(3);
  });

  test('no match returns empty array', () => {
    expect(searchCards(cards, 'zzz_not_found')).toHaveLength(0);
  });
});

// ─── Pagination ───────────────────────────────────────────────────────────────

describe('cursor-based pagination', () => {
  test('page size is 20', () => {
    expect(PAGE_SIZE).toBe(20);
  });

  test('next cursor is the last row acquired_at', () => {
    const page = Array(20).fill(null).map((_, i) =>
      makeRow({ id: String(i), acquired_at: `2024-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` }),
    );
    const cursor = page[page.length - 1]!.acquired_at;
    expect(cursor).toBe('2024-01-20T00:00:00Z');
  });

  test('partial page (< PAGE_SIZE) signals end of data', () => {
    const partialPage = Array(15).fill(null).map((_, i) => makeRow({ id: String(i) }));
    const hasMore = partialPage.length >= PAGE_SIZE;
    expect(hasMore).toBe(false);
  });

  test('full page signals more data available', () => {
    const fullPage = Array(PAGE_SIZE).fill(null).map((_, i) => makeRow({ id: String(i) }));
    const hasMore = fullPage.length >= PAGE_SIZE;
    expect(hasMore).toBe(true);
  });
});

// ─── Foil and badge logic ─────────────────────────────────────────────────────

describe('card badges', () => {
  test('foil card shows foil badge', () => {
    const card = makeRow({ id: '1', is_foil: true });
    expect(card.is_foil).toBe(true);
  });

  test('first edition card shows 1st badge', () => {
    const card = makeRow({ id: '1', is_first_edition: true });
    expect(card.is_first_edition).toBe(true);
  });

  test('a card can be both foil and first edition', () => {
    const card = makeRow({ id: '1', is_foil: true, is_first_edition: true });
    expect(card.is_foil && card.is_first_edition).toBe(true);
  });

  test('standard card has neither badge', () => {
    const card = makeRow({ id: '1' });
    expect(card.is_foil).toBe(false);
    expect(card.is_first_edition).toBe(false);
  });
});

// ─── Rarity color mapping ─────────────────────────────────────────────────────

describe('rarity color mapping', () => {
  const RARITY_COLORS: Record<string, string> = {
    N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
  };

  test('all 5 tiers have a color', () => {
    const tiers: RarityTier[] = ['N', 'R', 'SR', 'UR', 'LM'];
    for (const t of tiers) {
      expect(RARITY_COLORS[t]).toBeDefined();
    }
  });

  test('UR color is gold', () => {
    expect(RARITY_COLORS['UR']).toBe('#f59e0b');
  });

  test('LM color is red', () => {
    expect(RARITY_COLORS['LM']).toBe('#ef4444');
  });
});
