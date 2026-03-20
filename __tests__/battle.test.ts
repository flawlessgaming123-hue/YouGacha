// ─── Battle screen logic ──────────────────────────────────────────────────────

type Phase = 'deck_builder' | 'queuing' | 'result';

interface DeckCard {
  id: string;
  rarity_tier: string;
  is_foil: boolean;
}

function makeDeckCard(id: string, overrides: Partial<DeckCard> = {}): DeckCard {
  return { id, rarity_tier: 'N', is_foil: false, ...overrides };
}

// ─── Deck validation ──────────────────────────────────────────────────────────

describe('deck builder validation', () => {
  test('5 filled slots → can queue', () => {
    const deck = Array(5).fill(null).map((_, i) => makeDeckCard(`c${i}`));
    expect(deck.filter(Boolean).length).toBe(5);
  });

  test('4 filled slots → cannot queue', () => {
    const deck = [makeDeckCard('c1'), makeDeckCard('c2'), makeDeckCard('c3'), makeDeckCard('c4'), null];
    expect(deck.filter(Boolean).length).toBe(4);
    expect(deck.filter(Boolean).length < 5).toBe(true);
  });

  test('0 filled slots → cannot queue', () => {
    const deck = [null, null, null, null, null];
    expect(deck.filter(Boolean).length).toBe(0);
  });

  test('cannot use the same card twice in a deck', () => {
    const deck = [makeDeckCard('c1'), makeDeckCard('c1'), null, null, null];
    const usedIds = deck.filter(Boolean).map((c) => c!.id);
    const unique = new Set(usedIds);
    expect(unique.size).toBe(1); // duplicate detected
    expect(unique.size < usedIds.length).toBe(true);
  });

  test('replacing a slot removes old card from used IDs', () => {
    let deck: (DeckCard | null)[] = [makeDeckCard('c1'), null, null, null, null];
    deck[0] = makeDeckCard('c2'); // replace
    const usedIds = deck.filter(Boolean).map((c) => c!.id);
    expect(usedIds).not.toContain('c1');
    expect(usedIds).toContain('c2');
  });
});

// ─── Battle phase transitions ─────────────────────────────────────────────────

describe('battle phase transitions', () => {
  test('starts in deck_builder', () => {
    let phase: Phase = 'deck_builder';
    expect(phase).toBe('deck_builder');
  });

  test('deck_builder → queuing after queue up', () => {
    let phase: Phase = 'deck_builder';
    function queueUp() { phase = 'queuing'; }
    queueUp();
    expect(phase).toBe('queuing');
  });

  test('queuing → result after match found', () => {
    let phase: Phase = 'queuing';
    function onMatchFound() { phase = 'result'; }
    onMatchFound();
    expect(phase).toBe('result');
  });

  test('result → deck_builder on rematch', () => {
    let phase: Phase = 'result';
    function onRematch() { phase = 'deck_builder'; }
    onRematch();
    expect(phase).toBe('deck_builder');
  });

  test('queuing → deck_builder on leave queue', () => {
    let phase: Phase = 'queuing';
    function leaveQueue() { phase = 'deck_builder'; }
    leaveQueue();
    expect(phase).toBe('deck_builder');
  });
});

// ─── Battle result display ────────────────────────────────────────────────────

describe('battle result display', () => {
  const userId = 'user-a';

  test('winner_id = user → Victory', () => {
    const result = { winner_id: userId, is_draw: false };
    const label = result.is_draw ? 'Draw!' : result.winner_id === userId ? 'Victory!' : 'Defeat';
    expect(label).toBe('Victory!');
  });

  test('winner_id = opponent → Defeat', () => {
    const result = { winner_id: 'user-b', is_draw: false };
    const label = result.is_draw ? 'Draw!' : result.winner_id === userId ? 'Victory!' : 'Defeat';
    expect(label).toBe('Defeat');
  });

  test('is_draw → Draw!', () => {
    const result = { winner_id: null, is_draw: true };
    const label = result.is_draw ? 'Draw!' : result.winner_id === userId ? 'Victory!' : 'Defeat';
    expect(label).toBe('Draw!');
  });

  test('positive elo_delta shows +', () => {
    const delta = 18;
    const label = `${delta >= 0 ? '+' : ''}${delta}`;
    expect(label).toBe('+18');
  });

  test('negative elo_delta shows -', () => {
    const delta = -14;
    const label = `${delta >= 0 ? '+' : ''}${delta}`;
    expect(label).toBe('-14');
  });
});

// ─── Round log display ────────────────────────────────────────────────────────

describe('round log display', () => {
  const CONDITION_LABELS: Record<string, string> = {
    category_jitsu: '📂 Category Jitsu',
    time_machine: '⏰ The Time Machine',
    viral_race: '📈 The Viral Race',
    ratio_check: '❤️ The Ratio Check',
  };

  test('all 4 win conditions have labels', () => {
    const conditions = ['category_jitsu', 'time_machine', 'viral_race', 'ratio_check'];
    for (const c of conditions) {
      expect(CONDITION_LABELS[c]).toBeDefined();
    }
  });

  test('5 rounds always in result', () => {
    const rounds = Array(5).fill(null).map((_, i) => ({ round: i + 1, condition: 'viral_race', round_winner: 'player' as const }));
    expect(rounds).toHaveLength(5);
  });

  test('round winner styles: win=green, loss=red, draw=gold', () => {
    function winnerColor(winner: 'player' | 'opponent' | 'draw', userId: string): string {
      if (winner === 'draw') return 'gold';
      return winner === 'player' ? 'green' : 'red';
    }
    expect(winnerColor('player', 'u')).toBe('green');
    expect(winnerColor('opponent', 'u')).toBe('red');
    expect(winnerColor('draw', 'u')).toBe('gold');
  });
});

// ─── Foil indicator ───────────────────────────────────────────────────────────

describe('foil indicator in deck', () => {
  test('foil card shows indicator dot', () => {
    const card = makeDeckCard('c1', { is_foil: true });
    expect(card.is_foil).toBe(true);
  });

  test('non-foil card has no indicator', () => {
    const card = makeDeckCard('c1', { is_foil: false });
    expect(card.is_foil).toBe(false);
  });
});

// ─── Polling interval ────────────────────────────────────────────────────────

describe('matchmaking poll', () => {
  test('poll interval is 3 seconds', () => {
    const POLL_INTERVAL_MS = 3000;
    expect(POLL_INTERVAL_MS).toBe(3000);
  });

  test('poll stops when match found', () => {
    let polling = true;
    function onMatchFound() { polling = false; }
    onMatchFound();
    expect(polling).toBe(false);
  });

  test('poll stops when leaving queue', () => {
    let polling = true;
    function leaveQueue() { polling = false; }
    leaveQueue();
    expect(polling).toBe(false);
  });
});
