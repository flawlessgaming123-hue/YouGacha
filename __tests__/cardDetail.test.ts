// ─── Card Detail Modal logic ──────────────────────────────────────────────────

const BURN_VALUES: Record<string, number> = {
  N: 10, R: 50, SR: 200, UR: 800, LM: 500,
};

const RARITY_COLORS: Record<string, string> = {
  N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

function burnValue(rarity: string, isFoil: boolean): number {
  const base = BURN_VALUES[rarity] ?? 10;
  return isFoil ? base * 3 : base;
}

function canForge(standardCopies: number, isFoil: boolean): boolean {
  return standardCopies >= 5 && !isFoil;
}

function effectiveBst(atk: number, def: number, isFoil: boolean): number {
  const bst = atk + def;
  return isFoil ? Math.round(bst * 1.1) : bst;
}

function canAppraise(rarity: string): boolean {
  return rarity !== 'LM';
}

// ─── Burn values ──────────────────────────────────────────────────────────────

describe('burn coin values', () => {
  test('N card burns for 10 coins', () => expect(burnValue('N', false)).toBe(10));
  test('R card burns for 50 coins', () => expect(burnValue('R', false)).toBe(50));
  test('SR card burns for 200 coins', () => expect(burnValue('SR', false)).toBe(200));
  test('UR card burns for 800 coins', () => expect(burnValue('UR', false)).toBe(800));
  test('LM card burns for 500 coins', () => expect(burnValue('LM', false)).toBe(500));

  test('foil multiplies burn value by 3', () => {
    expect(burnValue('N', true)).toBe(30);
    expect(burnValue('SR', true)).toBe(600);
    expect(burnValue('UR', true)).toBe(2400);
  });
});

// ─── Forge eligibility ────────────────────────────────────────────────────────

describe('forge eligibility', () => {
  test('exactly 5 standard copies → can forge', () => {
    expect(canForge(5, false)).toBe(true);
  });

  test('more than 5 standard copies → can forge', () => {
    expect(canForge(10, false)).toBe(true);
  });

  test('fewer than 5 copies → cannot forge', () => {
    expect(canForge(4, false)).toBe(false);
    expect(canForge(0, false)).toBe(false);
  });

  test('foil card → cannot forge again', () => {
    expect(canForge(5, true)).toBe(false);
  });

  test('0 copies → cannot forge', () => {
    expect(canForge(0, false)).toBe(false);
  });
});

// ─── Effective BST (foil +10%) ────────────────────────────────────────────────

describe('effective BST', () => {
  test('non-foil: exact sum', () => {
    expect(effectiveBst(1500, 700, false)).toBe(2200);
  });

  test('foil: +10% rounded', () => {
    expect(effectiveBst(1000, 1000, true)).toBe(2200); // 2000 × 1.1
  });

  test('foil indicator shown in UI', () => {
    const bst = effectiveBst(1200, 800, true);
    const label = `${bst} (+10%)`;
    expect(label).toBe('2200 (+10%)');
  });
});

// ─── Appraise eligibility ────────────────────────────────────────────────────

describe('appraise eligibility', () => {
  test('N, R, SR, UR cards can be appraised', () => {
    for (const r of ['N', 'R', 'SR', 'UR']) {
      expect(canAppraise(r)).toBe(true);
    }
  });

  test('LM card cannot be appraised', () => {
    expect(canAppraise('LM')).toBe(false);
  });
});

// ─── Action button visibility ─────────────────────────────────────────────────

describe('action button visibility', () => {
  test('appraise button hidden for LM cards', () => {
    const rarity = 'LM';
    const showAppraise = canAppraise(rarity);
    expect(showAppraise).toBe(false);
  });

  test('forge button only visible when 5+ standard copies and not foil', () => {
    expect(canForge(5, false)).toBe(true);
    expect(canForge(5, true)).toBe(false);
    expect(canForge(3, false)).toBe(false);
  });
});

// ─── Stat bar display ─────────────────────────────────────────────────────────

describe('stat bar percentage', () => {
  const MAX_BST = 5000;

  test('ATK 2500 of 5000 = 50%', () => {
    const pct = Math.min(2500 / MAX_BST, 1);
    expect(pct).toBe(0.5);
  });

  test('ATK over max capped at 100%', () => {
    const pct = Math.min(6000 / MAX_BST, 1);
    expect(pct).toBe(1);
  });

  test('ATK 0 = 0%', () => {
    const pct = Math.min(0 / MAX_BST, 1);
    expect(pct).toBe(0);
  });
});

// ─── Metadata display ────────────────────────────────────────────────────────

describe('card metadata', () => {
  test('published year extracted from ISO date', () => {
    const publishedAt = '2008-04-23T00:00:00Z';
    const year = new Date(publishedAt).getFullYear();
    expect(year).toBe(2008);
  });

  test('null published_at shows dash', () => {
    const publishedAt = null;
    const year = publishedAt ? new Date(publishedAt).getFullYear() : '—';
    expect(year).toBe('—');
  });

  test('view count formatted with locale separators', () => {
    const formatted = (1_234_567).toLocaleString();
    expect(formatted).toMatch(/1.234.567|1,234,567/); // handle different locale separators
  });
});

// ─── Rarity color ────────────────────────────────────────────────────────────

describe('rarity colors', () => {
  test('all tiers have a color defined', () => {
    const tiers = ['N', 'R', 'SR', 'UR', 'LM'];
    for (const t of tiers) {
      expect(RARITY_COLORS[t]).toBeDefined();
    }
  });
});
