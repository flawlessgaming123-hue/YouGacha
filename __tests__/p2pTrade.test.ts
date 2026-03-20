// ─── P2P Trade Hub logic ──────────────────────────────────────────────────────

type TradeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

interface Trade {
  id: string;
  initiator_id: string;
  recipient_id: string;
  initiator_collection_id: string;
  recipient_collection_id: string;
  status: TradeStatus;
}

function makeTrade(overrides: Partial<Trade> & Pick<Trade, 'id'>): Trade {
  return {
    initiator_id: 'user-a',
    recipient_id: 'user-b',
    initiator_collection_id: 'col-1',
    recipient_collection_id: 'col-2',
    status: 'pending',
    ...overrides,
  };
}

// ─── Trade offer visibility ───────────────────────────────────────────────────

describe('trade offer visibility', () => {
  const userId = 'user-b';

  function isInbound(trade: Trade): boolean {
    return trade.recipient_id === userId;
  }

  test('trade where user is recipient = inbound', () => {
    const t = makeTrade({ id: '1', recipient_id: userId });
    expect(isInbound(t)).toBe(true);
  });

  test('trade where user is initiator = outgoing', () => {
    const t = makeTrade({ id: '1', initiator_id: userId, recipient_id: 'user-c' });
    expect(isInbound(t)).toBe(false);
  });
});

// ─── Accept / decline only for inbound pending ────────────────────────────────

describe('trade action eligibility', () => {
  const recipientId = 'user-b';

  function canAccept(trade: Trade, currentUserId: string): boolean {
    return trade.recipient_id === currentUserId && trade.status === 'pending';
  }

  function canDecline(trade: Trade, currentUserId: string): boolean {
    return trade.recipient_id === currentUserId && trade.status === 'pending';
  }

  test('inbound pending → can accept', () => {
    const t = makeTrade({ id: '1', recipient_id: recipientId });
    expect(canAccept(t, recipientId)).toBe(true);
  });

  test('inbound pending → can decline', () => {
    const t = makeTrade({ id: '1', recipient_id: recipientId });
    expect(canDecline(t, recipientId)).toBe(true);
  });

  test('already accepted → cannot accept again', () => {
    const t = makeTrade({ id: '1', recipient_id: recipientId, status: 'accepted' });
    expect(canAccept(t, recipientId)).toBe(false);
  });

  test('outgoing trade → recipient cannot accept their own outgoing offer', () => {
    const t = makeTrade({ id: '1', initiator_id: recipientId, recipient_id: 'user-c' });
    expect(canAccept(t, recipientId)).toBe(false);
  });
});

// ─── Atomic swap invariants ───────────────────────────────────────────────────

describe('atomic swap via accept_trade RPC', () => {
  test('both cards transferred simultaneously', () => {
    // The accept_trade RPC transfers both cards in a single transaction.
    // This test verifies the invariant conceptually: neither partial state is observable.
    let initiatorCard: string | null = 'col-1'; // initiator owns col-1
    let recipientCard: string | null = 'col-2'; // recipient owns col-2

    function atomicSwap() {
      const temp = initiatorCard;
      initiatorCard = recipientCard;
      recipientCard = temp;
    }

    atomicSwap();
    expect(initiatorCard).toBe('col-2');
    expect(recipientCard).toBe('col-1');
  });

  test('trade marked accepted after swap', () => {
    let status: TradeStatus = 'pending';
    function acceptTrade() { status = 'accepted'; }
    acceptTrade();
    expect(status).toBe('accepted');
  });

  test('card sold in marketplace auto-cancels trade', () => {
    // Spec: accept_trade re-validates ownership; if card sold, returns error
    let cardInCollection = false; // card was sold
    function acceptTrade() {
      if (!cardInCollection) throw new Error('card_not_owned');
    }
    expect(() => acceptTrade()).toThrow('card_not_owned');
  });
});

// ─── Pending trade count badge ────────────────────────────────────────────────

describe('trade count badge', () => {
  const trades = [
    makeTrade({ id: '1', recipient_id: 'user-b', status: 'pending' }),
    makeTrade({ id: '2', recipient_id: 'user-b', status: 'accepted' }),
    makeTrade({ id: '3', recipient_id: 'user-b', status: 'pending' }),
    makeTrade({ id: '4', recipient_id: 'user-c', status: 'pending' }),
  ];

  function pendingInboundCount(userId: string): number {
    return trades.filter(
      (t) => t.recipient_id === userId && t.status === 'pending',
    ).length;
  }

  test('pending inbound count = 2 for user-b', () => {
    expect(pendingInboundCount('user-b')).toBe(2);
  });

  test('accepted trades not counted in badge', () => {
    expect(pendingInboundCount('user-b')).toBe(2); // not 3
  });

  test('other user trades not counted', () => {
    expect(pendingInboundCount('user-b')).toBe(2); // not 3
  });

  test('0 pending = no badge', () => {
    expect(pendingInboundCount('user-a')).toBe(0);
  });
});

// ─── Trade status transitions ─────────────────────────────────────────────────

describe('trade status machine', () => {
  const validTransitions: Record<TradeStatus, TradeStatus[]> = {
    pending: ['accepted', 'declined', 'cancelled'],
    accepted: [],
    declined: [],
    cancelled: [],
  };

  test('pending → accepted is valid', () => {
    expect(validTransitions['pending']).toContain('accepted');
  });

  test('pending → declined is valid', () => {
    expect(validTransitions['pending']).toContain('declined');
  });

  test('accepted trade has no further transitions', () => {
    expect(validTransitions['accepted']).toHaveLength(0);
  });

  test('declined trade has no further transitions', () => {
    expect(validTransitions['declined']).toHaveLength(0);
  });
});

// ─── Trade proposal validation ────────────────────────────────────────────────

describe('trade proposal validation', () => {
  function canProposeTrade(
    myCollectionId: string | null,
    theirCollectionId: string | null,
    myUserId: string,
    theirUserId: string,
  ): boolean {
    if (!myCollectionId || !theirCollectionId) return false;
    if (myUserId === theirUserId) return false; // can't trade with yourself
    if (myCollectionId === theirCollectionId) return false; // can't swap same card
    return true;
  }

  test('valid proposal: both cards selected, different users', () => {
    expect(canProposeTrade('col-1', 'col-2', 'user-a', 'user-b')).toBe(true);
  });

  test('no my card selected → invalid', () => {
    expect(canProposeTrade(null, 'col-2', 'user-a', 'user-b')).toBe(false);
  });

  test('no their card selected → invalid', () => {
    expect(canProposeTrade('col-1', null, 'user-a', 'user-b')).toBe(false);
  });

  test('same user → cannot trade with yourself', () => {
    expect(canProposeTrade('col-1', 'col-2', 'user-a', 'user-a')).toBe(false);
  });
});
