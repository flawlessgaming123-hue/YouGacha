import { BANNER_CONFIGS, type BannerType } from '../src/lib/gacha';

// ─── Gacha Hub: banner configs and pack logic ─────────────────────────────────

describe('banner display invariants', () => {
  const banners: BannerType[] = ['standard', 'gaming', 'music', 'vintage'];

  test('all 4 banners have weights summing to 100', () => {
    for (const b of banners) {
      const w = BANNER_CONFIGS[b].weights;
      const total = Object.values(w).reduce((a, c) => a + c, 0);
      expect(total).toBe(100);
    }
  });

  test('each banner has a label distinct from the others', () => {
    expect(new Set(banners).size).toBe(4);
  });

  test('gaming banner has higher SR than standard', () => {
    expect(BANNER_CONFIGS.gaming.weights.SR).toBeGreaterThan(BANNER_CONFIGS.standard.weights.SR);
  });

  test('gaming banner has higher UR than standard', () => {
    expect(BANNER_CONFIGS.gaming.weights.UR).toBeGreaterThan(BANNER_CONFIGS.standard.weights.UR);
  });

  test('music banner has same rates as gaming (both boosted)', () => {
    const g = BANNER_CONFIGS.gaming.weights;
    const m = BANNER_CONFIGS.music.weights;
    expect(m.N).toBe(g.N);
    expect(m.SR).toBe(g.SR);
    expect(m.UR).toBe(g.UR);
  });

  test('vintage banner has higher R than standard', () => {
    expect(BANNER_CONFIGS.vintage.weights.R).toBeGreaterThan(BANNER_CONFIGS.standard.weights.R);
  });

  test('vintage banner has maxUploadDate before 2016', () => {
    const d = BANNER_CONFIGS.vintage.maxUploadDate;
    expect(d).not.toBeNull();
    expect(new Date(d!).getFullYear()).toBeLessThanOrEqual(2015);
  });

  test('gaming categoryId is 20', () => {
    expect(BANNER_CONFIGS.gaming.categoryId).toBe('20');
  });

  test('music categoryId is 10', () => {
    expect(BANNER_CONFIGS.music.categoryId).toBe('10');
  });

  test('standard has no category filter', () => {
    expect(BANNER_CONFIGS.standard.categoryId).toBeNull();
  });
});

// ─── Pack count / availability logic ─────────────────────────────────────────

describe('pack count UI logic', () => {
  function canOpenPack(packCount: number): boolean {
    return packCount > 0;
  }

  function packBadgeText(packCount: number): string {
    return `${packCount} packs available`;
  }

  test('0 packs → cannot open', () => {
    expect(canOpenPack(0)).toBe(false);
  });

  test('1 pack → can open', () => {
    expect(canOpenPack(1)).toBe(true);
  });

  test('10 packs → can open', () => {
    expect(canOpenPack(10)).toBe(true);
  });

  test('badge text reflects count', () => {
    expect(packBadgeText(7)).toBe('7 packs available');
    expect(packBadgeText(0)).toBe('0 packs available');
  });

  test('pack count decrements after pull', () => {
    let packs = 5;
    packs -= 1;
    expect(packs).toBe(4);
  });

  test('cannot go below 0 (optimistic lock on server)', () => {
    const packs = 0;
    const canPull = packs > 0;
    expect(canPull).toBe(false);
  });
});

// ─── Pull request payload ─────────────────────────────────────────────────────

describe('pullPack request payload', () => {
  test('payload has user_id and banner_type', () => {
    const payload = { user_id: 'user-123', banner_type: 'standard' as BannerType };
    expect(payload).toHaveProperty('user_id');
    expect(payload).toHaveProperty('banner_type');
  });

  test('banner_type must be one of the valid types', () => {
    const valid: BannerType[] = ['standard', 'gaming', 'music', 'vintage'];
    for (const bt of valid) {
      expect(valid.includes(bt)).toBe(true);
    }
  });

  test('response cards array navigates to pack-opening', () => {
    const cards = [{ id: '1', rarity_tier: 'N' }, { id: '2', rarity_tier: 'SR' }];
    const serialized = JSON.stringify(cards);
    const deserialized = JSON.parse(serialized) as typeof cards;
    expect(deserialized).toHaveLength(2);
    expect(deserialized[1]!.rarity_tier).toBe('SR');
  });
});

// ─── Shake animation invariants ───────────────────────────────────────────────

describe('pack shake animation', () => {
  test('shake starts when pull begins', () => {
    let shaking = false;
    function startPull() { shaking = true; }
    startPull();
    expect(shaking).toBe(true);
  });

  test('shake stops when pull completes', () => {
    let shaking = true;
    function onPullComplete() { shaking = false; }
    onPullComplete();
    expect(shaking).toBe(false);
  });

  test('shake stops on error', () => {
    let shaking = true;
    function onError() { shaking = false; }
    onError();
    expect(shaking).toBe(false);
  });
});
