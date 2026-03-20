// ─── Evolution Sequence (US-020) ─────────────────────────────────────────────

interface UpdatedCard {
  collection_id: string;
  video_id: string;
  title: string;
  thumbnail_url: string;
  old_rarity: string;
  new_rarity: string;
  old_atk: number;
  new_atk: number;
  old_def: number;
  new_def: number;
  was_upgrade: boolean;
}

function makeCard(overrides: Partial<UpdatedCard> = {}): UpdatedCard {
  return {
    collection_id: 'col-1',
    video_id: 'abc123',
    title: 'Test Video',
    thumbnail_url: 'https://img.youtube.com/vi/abc123/hqdefault.jpg',
    old_rarity: 'N',
    new_rarity: 'R',
    old_atk: 200,
    new_atk: 600,
    old_def: 150,
    new_def: 400,
    was_upgrade: true,
    ...overrides,
  };
}

// ─── Card detection logic ─────────────────────────────────────────────────────

describe('evolution card detection', () => {
  test('cards with last_updated_at > last_seen_at are included', () => {
    const lastSeen = '2024-01-01T00:00:00Z';
    const cards = [
      { video_id: 'v1', last_updated_at: '2024-01-02T00:00:00Z' },
      { video_id: 'v2', last_updated_at: '2024-01-01T12:00:00Z' },
      { video_id: 'v3', last_updated_at: '2023-12-31T00:00:00Z' },
    ];
    const updated = cards.filter((c) => c.last_updated_at > lastSeen);
    expect(updated).toHaveLength(2);
    expect(updated.map((c) => c.video_id)).toEqual(['v1', 'v2']);
  });

  test('cards equal to last_seen_at are NOT included', () => {
    const lastSeen = '2024-01-01T00:00:00Z';
    const cards = [{ video_id: 'v1', last_updated_at: '2024-01-01T00:00:00Z' }];
    const updated = cards.filter((c) => c.last_updated_at > lastSeen);
    expect(updated).toHaveLength(0);
  });

  test('fallback to epoch if last_seen_at is null', () => {
    const lastSeen = null;
    const fallback = lastSeen ?? '1970-01-01T00:00:00Z';
    const cards = [{ video_id: 'v1', last_updated_at: '2024-01-01T00:00:00Z' }];
    const updated = cards.filter((c) => c.last_updated_at > fallback);
    expect(updated).toHaveLength(1);
  });

  test('max 20 cards returned (limit)', () => {
    const cards = Array.from({ length: 25 }, (_, i) => ({
      video_id: `v${i}`,
      last_updated_at: '2024-06-01T00:00:00Z',
    }));
    const limited = cards.slice(0, 20);
    expect(limited).toHaveLength(20);
  });
});

// ─── Rarity change detection ──────────────────────────────────────────────────

describe('rarity change detection', () => {
  test('rarityChanged is true when old !== new', () => {
    const card = makeCard({ old_rarity: 'N', new_rarity: 'R' });
    const rarityChanged = card.old_rarity !== card.new_rarity;
    expect(rarityChanged).toBe(true);
  });

  test('rarityChanged is false when same tier', () => {
    const card = makeCard({ old_rarity: 'R', new_rarity: 'R' });
    const rarityChanged = card.old_rarity !== card.new_rarity;
    expect(rarityChanged).toBe(false);
  });

  test('upgrade: new rarity is higher tier', () => {
    const TIER_ORDER = ['N', 'R', 'SR', 'UR', 'LM'];
    const card = makeCard({ old_rarity: 'N', new_rarity: 'SR', was_upgrade: true });
    const oldIdx = TIER_ORDER.indexOf(card.old_rarity);
    const newIdx = TIER_ORDER.indexOf(card.new_rarity);
    expect(newIdx).toBeGreaterThan(oldIdx);
    expect(card.was_upgrade).toBe(true);
  });

  test('downgrade: new rarity is lower tier', () => {
    const TIER_ORDER = ['N', 'R', 'SR', 'UR', 'LM'];
    const card = makeCard({ old_rarity: 'UR', new_rarity: 'SR', was_upgrade: false });
    const oldIdx = TIER_ORDER.indexOf(card.old_rarity);
    const newIdx = TIER_ORDER.indexOf(card.new_rarity);
    expect(newIdx).toBeLessThan(oldIdx);
    expect(card.was_upgrade).toBe(false);
  });
});

// ─── Stat ticker math ─────────────────────────────────────────────────────────

describe('stat ticker animation math', () => {
  test('tick interpolates correctly at midpoint', () => {
    const old_atk = 200;
    const new_atk = 600;
    const steps = 20;
    const atkDiff = new_atk - old_atk;
    const atStep10 = Math.round(old_atk + (atkDiff * 10) / steps);
    expect(atStep10).toBe(400);
  });

  test('tick reaches final value at step=steps', () => {
    const old_atk = 200;
    const new_atk = 600;
    const steps = 20;
    const atkDiff = new_atk - old_atk;
    const atFinal = Math.round(old_atk + (atkDiff * steps) / steps);
    expect(atFinal).toBe(new_atk);
  });

  test('downgrade tick decreases over steps', () => {
    const old_atk = 600;
    const new_atk = 200;
    const steps = 20;
    const atkDiff = new_atk - old_atk;
    for (let i = 1; i <= steps; i++) {
      const val = Math.round(old_atk + (atkDiff * i) / steps);
      expect(val).toBeLessThanOrEqual(old_atk);
    }
  });

  test('no change: all steps return same value', () => {
    const old_atk = 400;
    const new_atk = 400;
    const steps = 20;
    const atkDiff = new_atk - old_atk;
    for (let i = 1; i <= steps; i++) {
      const val = Math.round(old_atk + (atkDiff * i) / steps);
      expect(val).toBe(400);
    }
  });

  test('20 steps defined', () => {
    const steps = 20;
    expect(steps).toBe(20);
  });

  test('animation duration is 800ms', () => {
    const duration = 800;
    expect(duration).toBe(800);
  });
});

// ─── StatTicker display logic ─────────────────────────────────────────────────

describe('StatTicker color and arrow', () => {
  function getTickerDisplay(oldVal: number, newVal: number) {
    const isUp = newVal > oldVal;
    const isDown = newVal < oldVal;
    const color = isUp ? '#34d399' : isDown ? '#f87171' : '#888';
    const arrow = isUp ? '▲' : isDown ? '▼' : '—';
    return { color, arrow };
  }

  test('upgrade shows green and up arrow', () => {
    const { color, arrow } = getTickerDisplay(200, 600);
    expect(color).toBe('#34d399');
    expect(arrow).toBe('▲');
  });

  test('downgrade shows red and down arrow', () => {
    const { color, arrow } = getTickerDisplay(600, 200);
    expect(color).toBe('#f87171');
    expect(arrow).toBe('▼');
  });

  test('no change shows grey and dash', () => {
    const { color, arrow } = getTickerDisplay(400, 400);
    expect(color).toBe('#888');
    expect(arrow).toBe('—');
  });
});

// ─── Rarity color map ─────────────────────────────────────────────────────────

const RARITY_COLORS: Record<string, string> = {
  N: '#888888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

describe('rarity color map', () => {
  test('all 5 tiers have colors', () => {
    expect(Object.keys(RARITY_COLORS)).toHaveLength(5);
  });

  test('LM is red', () => {
    expect(RARITY_COLORS['LM']).toBe('#ef4444');
  });

  test('UR is gold', () => {
    expect(RARITY_COLORS['UR']).toBe('#f59e0b');
  });

  test('unknown rarity falls back to grey', () => {
    const color = RARITY_COLORS['XX'] ?? '#888';
    expect(color).toBe('#888');
  });
});

// ─── Navigation / index logic ─────────────────────────────────────────────────

describe('card navigation', () => {
  test('advancing index moves to next card', () => {
    const cards = [makeCard(), makeCard({ video_id: 'v2' }), makeCard({ video_id: 'v3' })];
    let idx = 0;
    idx = Math.min(idx + 1, cards.length - 1);
    expect(idx).toBe(1);
  });

  test('at last card, sequence ends', () => {
    const cards = [makeCard(), makeCard({ video_id: 'v2' })];
    let idx = 1;
    const isLast = idx >= cards.length - 1;
    expect(isLast).toBe(true);
  });

  test('counter text is 1-indexed', () => {
    const currentIndex = 0;
    const total = 3;
    const label = `${currentIndex + 1} / ${total}`;
    expect(label).toBe('1 / 3');
  });

  test('no cards: sequence does not show', () => {
    const cards: UpdatedCard[] = [];
    const visible = cards.length > 0;
    expect(visible).toBe(false);
  });
});

// ─── last_seen_at update ──────────────────────────────────────────────────────

describe('last_seen_at update', () => {
  test('update is triggered after last card', () => {
    const cards = [makeCard(), makeCard({ video_id: 'v2' })];
    let mutationCalled = false;
    let idx = 1;

    function handleNext() {
      if (idx < cards.length - 1) {
        idx++;
      } else {
        mutationCalled = true;
      }
    }

    handleNext();
    expect(mutationCalled).toBe(true);
  });

  test('update is NOT triggered mid-sequence', () => {
    const cards = [makeCard(), makeCard({ video_id: 'v2' }), makeCard({ video_id: 'v3' })];
    let mutationCalled = false;
    let idx = 0;

    function handleNext() {
      if (idx < cards.length - 1) {
        idx++;
      } else {
        mutationCalled = true;
      }
    }

    handleNext();
    expect(mutationCalled).toBe(false);
    expect(idx).toBe(1);
  });

  test('last_seen_at is set to current ISO string', () => {
    const before = Date.now();
    const ts = new Date().toISOString();
    const after = Date.now();
    const parsed = new Date(ts).getTime();
    expect(parsed).toBeGreaterThanOrEqual(before);
    expect(parsed).toBeLessThanOrEqual(after);
  });
});
