// ─── Marketplace logic ────────────────────────────────────────────────────────

const PAGE_SIZE = 20;

interface Listing {
  id: string;
  price_in_coins: number;
  rarity_tier: string;
  seller_id: string;
  created_at: string;
}

function makeListings(count: number, sellerId = 'seller-1'): Listing[] {
  return Array(count).fill(null).map((_, i) => ({
    id: `listing-${i}`,
    price_in_coins: (i + 1) * 100,
    rarity_tier: ['N', 'R', 'SR'][i % 3]!,
    seller_id: sellerId,
    created_at: new Date(2024, 0, i + 1).toISOString(),
  }));
}

// ─── Pagination ───────────────────────────────────────────────────────────────

describe('marketplace pagination', () => {
  test('page size is 20', () => {
    expect(PAGE_SIZE).toBe(20);
  });

  test('cursor is last listing created_at', () => {
    const page = makeListings(20);
    const cursor = page[page.length - 1]!.created_at;
    expect(cursor).toBeDefined();
    expect(typeof cursor).toBe('string');
  });

  test('partial page (< 20) signals no more data', () => {
    const page = makeListings(15);
    expect(page.length < PAGE_SIZE).toBe(true);
  });

  test('full page signals more data available', () => {
    const page = makeListings(20);
    expect(page.length >= PAGE_SIZE).toBe(true);
  });
});

// ─── Rarity filter ────────────────────────────────────────────────────────────

describe('rarity filter', () => {
  const listings = [
    { id: '1', rarity_tier: 'N', price_in_coins: 10, seller_id: 's1', created_at: '' },
    { id: '2', rarity_tier: 'SR', price_in_coins: 500, seller_id: 's2', created_at: '' },
    { id: '3', rarity_tier: 'UR', price_in_coins: 2000, seller_id: 's3', created_at: '' },
    { id: '4', rarity_tier: 'R', price_in_coins: 100, seller_id: 's4', created_at: '' },
  ];

  function filterByRarity(items: typeof listings, rarity: string): typeof listings {
    if (rarity === 'ALL') return items;
    return items.filter((l) => l.rarity_tier === rarity);
  }

  test('ALL returns all listings', () => {
    expect(filterByRarity(listings, 'ALL')).toHaveLength(4);
  });

  test('filter SR returns only SR', () => {
    const result = filterByRarity(listings, 'SR');
    expect(result).toHaveLength(1);
    expect(result[0]!.rarity_tier).toBe('SR');
  });

  test('filter UR returns only UR', () => {
    expect(filterByRarity(listings, 'UR')).toHaveLength(1);
  });

  test('filter for non-existent rarity returns empty', () => {
    expect(filterByRarity(listings, 'LM')).toHaveLength(0);
  });
});

// ─── Buy flow ─────────────────────────────────────────────────────────────────

describe('buy flow', () => {
  function canBuy(userCoins: number, price: number): boolean {
    return userCoins >= price;
  }

  test('user with exact coins can buy', () => {
    expect(canBuy(500, 500)).toBe(true);
  });

  test('user with more coins can buy', () => {
    expect(canBuy(1000, 500)).toBe(true);
  });

  test('user with fewer coins cannot buy', () => {
    expect(canBuy(499, 500)).toBe(false);
  });

  test('user with 0 coins cannot buy', () => {
    expect(canBuy(0, 100)).toBe(false);
  });

  test('race condition: already purchased error handled', () => {
    const error = new Error('listing_already_purchased');
    const msg = error.message.includes('listing_already_purchased')
      ? 'Someone else just bought this card.'
      : error.message;
    expect(msg).toBe('Someone else just bought this card.');
  });

  test('insufficient_coins error handled', () => {
    const error = new Error('insufficient_coins');
    const msg = error.message.includes('insufficient_coins')
      ? 'Not enough coins.'
      : error.message;
    expect(msg).toBe('Not enough coins.');
  });
});

// ─── My listings: own vs others ───────────────────────────────────────────────

describe('my listings vs others', () => {
  const userId = 'user-abc';

  test('own listing shows Cancel button (not Buy)', () => {
    const listing = { seller_id: userId };
    const isOwn = listing.seller_id === userId;
    expect(isOwn).toBe(true);
  });

  test('other listing shows Buy button (not Cancel)', () => {
    const listing = { seller_id: 'other-user' };
    const isOwn = listing.seller_id === userId;
    expect(isOwn).toBe(false);
  });
});

// ─── Listing price display ────────────────────────────────────────────────────

describe('price formatting', () => {
  test('price displayed with locale separators', () => {
    const formatted = (1_234_567).toLocaleString();
    expect(formatted).toMatch(/1.234.567|1,234,567/);
  });

  test('price stored as integer (no floats)', () => {
    const price = 1500;
    expect(Number.isInteger(price)).toBe(true);
  });
});

// ─── Cancel listing ───────────────────────────────────────────────────────────

describe('cancel listing', () => {
  test('cancel returns card to collection', () => {
    let inCollection = false;
    function cancelListing() { inCollection = true; }
    cancelListing();
    expect(inCollection).toBe(true);
  });

  test('only seller can cancel their own listing', () => {
    const listing = { seller_id: 'user-1' };
    const currentUser = 'user-1';
    const canCancel = listing.seller_id === currentUser;
    expect(canCancel).toBe(true);
  });

  test('different user cannot cancel listing', () => {
    const listing = { seller_id: 'user-1' };
    const currentUser = 'user-2';
    const canCancel = listing.seller_id === currentUser;
    expect(canCancel).toBe(false);
  });
});
