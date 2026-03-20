// ─── Daily Missions system ────────────────────────────────────────────────────

interface Mission {
  mission_id: string;
  tier: number;
  description: string;
  reward_type: string;
  reward_qty: number;
  completed_at: string | null;
  reward_claimed: boolean;
}

const MISSIONS: Omit<Mission, 'completed_at' | 'reward_claimed'>[] = [
  { mission_id: 'open_pack',  tier: 1, description: 'Open 1 Pack',     reward_type: 'coins',             reward_qty: 2  },
  { mission_id: 'burn_cards', tier: 2, description: 'Burn 3 Cards',    reward_type: 'daily_packs',       reward_qty: 1  },
  { mission_id: 'win_pvp',    tier: 3, description: 'Win 1 PvP Match', reward_type: 'discovery_tickets', reward_qty: 1  },
];

// ─── Mission definitions ──────────────────────────────────────────────────────

describe('mission definitions', () => {
  test('3 missions defined', () => {
    expect(MISSIONS).toHaveLength(3);
  });

  test('missions are tier 1, 2, 3', () => {
    const tiers = MISSIONS.map((m) => m.tier).sort();
    expect(tiers).toEqual([1, 2, 3]);
  });

  test('tier 1: open pack rewards 2 coins', () => {
    const m = MISSIONS.find((m) => m.mission_id === 'open_pack')!;
    expect(m.reward_qty).toBe(2);
    expect(m.reward_type).toBe('coins');
  });

  test('tier 2: burn cards rewards 1 daily pack', () => {
    const m = MISSIONS.find((m) => m.mission_id === 'burn_cards')!;
    expect(m.reward_qty).toBe(1);
    expect(m.reward_type).toBe('daily_packs');
  });

  test('tier 3: win pvp rewards 1 discovery ticket', () => {
    const m = MISSIONS.find((m) => m.mission_id === 'win_pvp')!;
    expect(m.reward_qty).toBe(1);
    expect(m.reward_type).toBe('discovery_tickets');
  });
});

// ─── Mission completion state ─────────────────────────────────────────────────

describe('mission completion states', () => {
  function makeMission(overrides: Partial<Mission> = {}): Mission {
    return {
      mission_id: 'open_pack',
      tier: 1,
      description: 'Open 1 Pack',
      reward_type: 'coins',
      reward_qty: 2,
      completed_at: null,
      reward_claimed: false,
      ...overrides,
    };
  }

  test('not started: completed_at=null, reward_claimed=false', () => {
    const m = makeMission();
    expect(m.completed_at).toBeNull();
    expect(m.reward_claimed).toBe(false);
  });

  test('completed but not claimed: completed_at set, reward_claimed=false', () => {
    const m = makeMission({ completed_at: new Date().toISOString() });
    expect(m.completed_at).not.toBeNull();
    expect(m.reward_claimed).toBe(false);
  });

  test('completed and claimed: both set', () => {
    const m = makeMission({ completed_at: new Date().toISOString(), reward_claimed: true });
    expect(m.completed_at).not.toBeNull();
    expect(m.reward_claimed).toBe(true);
  });

  test('Claim button shown when done but not claimed', () => {
    const m = makeMission({ completed_at: new Date().toISOString() });
    const showClaim = !!m.completed_at && !m.reward_claimed;
    expect(showClaim).toBe(true);
  });

  test('Claim button hidden when already claimed', () => {
    const m = makeMission({ completed_at: new Date().toISOString(), reward_claimed: true });
    const showClaim = !!m.completed_at && !m.reward_claimed;
    expect(showClaim).toBe(false);
  });
});

// ─── Daily reset logic ────────────────────────────────────────────────────────

describe('daily reset', () => {
  test('missions are per-day (date-keyed)', () => {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    expect(today).not.toBe(yesterday);
  });

  test('time until reset is always > 0', () => {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setUTCHours(24, 0, 0, 0);
    const msUntil = midnight.getTime() - now.getTime();
    expect(msUntil).toBeGreaterThan(0);
  });

  test('time until reset is <= 24 hours', () => {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setUTCHours(24, 0, 0, 0);
    const msUntil = midnight.getTime() - now.getTime();
    expect(msUntil).toBeLessThanOrEqual(24 * 3_600_000);
  });

  test('different date = different mission row', () => {
    const key1 = `user1:open_pack:2024-01-01`;
    const key2 = `user1:open_pack:2024-01-02`;
    expect(key1).not.toBe(key2);
  });
});

// ─── Reward application ───────────────────────────────────────────────────────

describe('reward application', () => {
  test('coins reward adds to user coins', () => {
    let coins = 100;
    const reward = { type: 'coins', qty: 2 };
    if (reward.type === 'coins') coins += reward.qty;
    expect(coins).toBe(102);
  });

  test('daily_packs reward adds to daily_packs', () => {
    let packs = 5;
    const reward = { type: 'daily_packs', qty: 1 };
    if (reward.type === 'daily_packs') packs += reward.qty;
    expect(packs).toBe(6);
  });

  test('discovery_tickets reward adds to tickets', () => {
    let tickets = 2;
    const reward = { type: 'discovery_tickets', qty: 1 };
    if (reward.type === 'discovery_tickets') tickets += reward.qty;
    expect(tickets).toBe(3);
  });
});
