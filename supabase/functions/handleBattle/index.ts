/**
 * handleBattle — Supabase Edge Function
 *
 * Algorithm Clash PvP: two players each submit a 5-card deck.
 * Server randomly selects a win condition per round (server-side only —
 * client NEVER determines the winner). Best-of-5. Elo updated for both.
 *
 * POST body: { player_id: string, opponent_id: string, round_cards: RoundCards }
 *
 * round_cards: {
 *   player:   [collection_id × 5]   — ordered by round (round 1 card = index 0)
 *   opponent: [collection_id × 5]
 * }
 *
 * Win conditions:
 *   Category Jitsu   — card whose categoryId matches a randomly drawn target wins
 *                      (tie → compare BST)
 *   The Time Machine — older card wins (lower publishedAt timestamp)
 *                      (tie → compare BST)
 *   The Viral Race   — higher view_count wins
 *   The Ratio Check  — higher like_count / max(view_count,1) ratio wins
 *
 * Responses:
 *   200 { success, winner_id, rounds: RoundResult[], elo_delta, player_new_elo, opponent_new_elo }
 *   400 missing_fields | invalid_deck_size | duplicate_cards
 *   403 not_owner
 *   404 card_not_found | user_not_found
 *   409 already_in_battle
 *   500 internal_error
 */

// deno-lint-ignore-file no-explicit-any
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ─── CORS ─────────────────────────────────────────────────────────────────────

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function err(error: string, status = 400): Response {
  return json({ success: false, error }, status);
}

// ─── Types ─────────────────────────────────────────────────────────────────────

type WinCondition = 'category_jitsu' | 'time_machine' | 'viral_race' | 'ratio_check';

interface CardData {
  collection_id: string;
  video_id: string;
  category_id: string | null;
  published_at: string | null;
  view_count: number;
  like_count: number;
  comment_count: number;
  calculated_atk: number;
  calculated_def: number;
  rarity_tier: string;
  is_foil: boolean;
}

interface RoundResult {
  round: number;
  condition: WinCondition;
  condition_detail: string;
  player_card: string;   // collection_id
  opponent_card: string; // collection_id
  round_winner: 'player' | 'opponent' | 'draw';
  player_value: number | string;
  opponent_value: number | string;
}

// ─── Elo ──────────────────────────────────────────────────────────────────────

const ELO_K = 32;

function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

function eloDeltas(
  playerRating: number,
  opponentRating: number,
  playerWon: boolean,
): { playerDelta: number; opponentDelta: number } {
  const expected = expectedScore(playerRating, opponentRating);
  const actual = playerWon ? 1 : 0;
  const playerDelta = Math.round(ELO_K * (actual - expected));
  return { playerDelta, opponentDelta: -playerDelta };
}

// ─── Win conditions ───────────────────────────────────────────────────────────

const WIN_CONDITIONS: WinCondition[] = [
  'category_jitsu',
  'time_machine',
  'viral_race',
  'ratio_check',
];

/** Stat boost for foil cards (+10%) */
function effectiveBst(card: CardData): number {
  const bst = card.calculated_atk + card.calculated_def;
  return card.is_foil ? Math.round(bst * 1.1) : bst;
}

function evaluateRound(
  condition: WinCondition,
  player: CardData,
  opponent: CardData,
  targetCategoryId: string | null,
): {
  winner: 'player' | 'opponent' | 'draw';
  detail: string;
  playerValue: number | string;
  opponentValue: number | string;
} {
  switch (condition) {
    case 'category_jitsu': {
      // Card whose categoryId matches the drawn target wins; tiebreak by BST
      const pMatch = player.category_id === targetCategoryId ? 1 : 0;
      const oMatch = opponent.category_id === targetCategoryId ? 1 : 0;
      const detail = `target category ${targetCategoryId ?? 'any'}`;
      if (pMatch !== oMatch) {
        return {
          winner: pMatch > oMatch ? 'player' : 'opponent',
          detail,
          playerValue: pMatch ? 'match' : 'miss',
          opponentValue: oMatch ? 'match' : 'miss',
        };
      }
      // Tiebreak: BST
      const pBst = effectiveBst(player);
      const oBst = effectiveBst(opponent);
      return {
        winner: pBst > oBst ? 'player' : pBst < oBst ? 'opponent' : 'draw',
        detail: `${detail} (BST tiebreak)`,
        playerValue: pBst,
        opponentValue: oBst,
      };
    }

    case 'time_machine': {
      // Older card (lower timestamp) wins; tiebreak by BST
      const pDate = player.published_at ? new Date(player.published_at).getTime() : Infinity;
      const oDate = opponent.published_at ? new Date(opponent.published_at).getTime() : Infinity;
      const detail = 'oldest upload wins';
      if (pDate !== oDate) {
        return {
          winner: pDate < oDate ? 'player' : 'opponent',
          detail,
          playerValue: player.published_at ?? 'unknown',
          opponentValue: opponent.published_at ?? 'unknown',
        };
      }
      const pBst = effectiveBst(player);
      const oBst = effectiveBst(opponent);
      return {
        winner: pBst > oBst ? 'player' : pBst < oBst ? 'opponent' : 'draw',
        detail: `${detail} (BST tiebreak)`,
        playerValue: pBst,
        opponentValue: oBst,
      };
    }

    case 'viral_race': {
      // Higher view_count wins
      const pViews = player.view_count;
      const oViews = opponent.view_count;
      return {
        winner: pViews > oViews ? 'player' : pViews < oViews ? 'opponent' : 'draw',
        detail: 'highest view count wins',
        playerValue: pViews,
        opponentValue: oViews,
      };
    }

    case 'ratio_check': {
      // Higher like / view ratio wins (foil boost applied to virtual ratio)
      const pRatio = player.like_count / Math.max(player.view_count, 1);
      const oRatio = opponent.like_count / Math.max(opponent.view_count, 1);
      const pEffective = player.is_foil ? pRatio * 1.1 : pRatio;
      const oEffective = opponent.is_foil ? oRatio * 1.1 : oRatio;
      return {
        winner: pEffective > oEffective ? 'player' : pEffective < oEffective ? 'opponent' : 'draw',
        detail: 'highest like/view ratio wins',
        playerValue: parseFloat(pEffective.toFixed(6)),
        opponentValue: parseFloat(oEffective.toFixed(6)),
      };
    }
  }
}

// ─── Crypto RNG ───────────────────────────────────────────────────────────────

function cryptoRandInt(max: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0]! % max;
}

// ─── Handler ──────────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return err('method_not_allowed', 405);

  // ── Parse body ───────────────────────────────────────────────────────────
  let player_id: string;
  let opponent_id: string;
  let round_cards: { player: string[]; opponent: string[] };

  try {
    ({ player_id, opponent_id, round_cards } = await req.json() as any);
  } catch {
    return err('invalid_request_body');
  }

  if (!player_id || !opponent_id || !round_cards) return err('missing_fields');
  if (
    !Array.isArray(round_cards.player) || round_cards.player.length !== 5 ||
    !Array.isArray(round_cards.opponent) || round_cards.opponent.length !== 5
  ) {
    return err('invalid_deck_size');
  }

  // No duplicate cards allowed across both decks
  const allIds = [...round_cards.player, ...round_cards.opponent];
  if (new Set(allIds).size !== allIds.length) return err('duplicate_cards');

  const db = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  // ── Verify both users exist and get Elo ratings ───────────────────────────
  const { data: players, error: usersErr } = await db
    .from('users')
    .select('id, elo_rating')
    .in('id', [player_id, opponent_id]);

  if (usersErr || !players || players.length < 2) return err('user_not_found', 404);

  const playerUser = players.find((u: any) => u.id === player_id);
  const opponentUser = players.find((u: any) => u.id === opponent_id);
  if (!playerUser || !opponentUser) return err('user_not_found', 404);

  const playerElo: number = playerUser.elo_rating ?? 1000;
  const opponentElo: number = opponentUser.elo_rating ?? 1000;

  // ── Verify card ownership and load stats ──────────────────────────────────
  async function loadCards(collectionIds: string[], ownerId: string): Promise<CardData[] | null> {
    const { data, error } = await db
      .from('user_collection')
      .select(`
        id,
        user_id,
        is_foil,
        cards_pool!inner (
          video_id,
          category_id,
          published_at,
          view_count,
          like_count,
          comment_count,
          calculated_atk,
          calculated_def,
          rarity_tier
        )
      `)
      .in('id', collectionIds)
      .eq('user_id', ownerId);

    if (error || !data || data.length !== collectionIds.length) return null;

    return data.map((row: any) => ({
      collection_id: row.id as string,
      video_id: row.cards_pool.video_id as string,
      category_id: row.cards_pool.category_id as string | null,
      published_at: row.cards_pool.published_at as string | null,
      view_count: row.cards_pool.view_count as number,
      like_count: row.cards_pool.like_count as number,
      comment_count: row.cards_pool.comment_count as number,
      calculated_atk: row.cards_pool.calculated_atk as number,
      calculated_def: row.cards_pool.calculated_def as number,
      rarity_tier: row.cards_pool.rarity_tier as string,
      is_foil: row.is_foil as boolean,
    }));
  }

  const [playerCards, opponentCards] = await Promise.all([
    loadCards(round_cards.player, player_id),
    loadCards(round_cards.opponent, opponent_id),
  ]);

  if (!playerCards) return err('card_not_found', 404);
  if (!opponentCards) return err('card_not_found', 404);

  // Verify ownership
  for (const card of playerCards) {
    if (!round_cards.player.includes(card.collection_id)) return err('not_owner', 403);
  }
  for (const card of opponentCards) {
    if (!round_cards.opponent.includes(card.collection_id)) return err('not_owner', 403);
  }

  // ── Run the 5 rounds ──────────────────────────────────────────────────────

  // Gather all unique category IDs across both decks for category_jitsu draws
  const categoryIds = [
    ...new Set([
      ...playerCards.map((c) => c.category_id),
      ...opponentCards.map((c) => c.category_id),
    ].filter(Boolean)),
  ] as string[];

  const rounds: RoundResult[] = [];
  let playerWins = 0;
  let opponentWins = 0;

  for (let i = 0; i < 5; i++) {
    const condition = WIN_CONDITIONS[cryptoRandInt(WIN_CONDITIONS.length)]!;
    const pCard = playerCards[i]!;
    const oCard = opponentCards[i]!;

    // For category_jitsu: draw a random category from the pool of played cards
    const targetCategoryId =
      condition === 'category_jitsu' && categoryIds.length > 0
        ? categoryIds[cryptoRandInt(categoryIds.length)]!
        : null;

    const { winner, detail, playerValue, opponentValue } = evaluateRound(
      condition,
      pCard,
      oCard,
      targetCategoryId,
    );

    if (winner === 'player') playerWins++;
    else if (winner === 'opponent') opponentWins++;

    rounds.push({
      round: i + 1,
      condition,
      condition_detail: detail,
      player_card: pCard.collection_id,
      opponent_card: oCard.collection_id,
      round_winner: winner,
      player_value: playerValue,
      opponent_value: opponentValue,
    });
  }

  const playerWon = playerWins > opponentWins;
  const isDraw = playerWins === opponentWins;
  const winnerId = isDraw ? null : playerWon ? player_id : opponent_id;

  // ── Calculate Elo delta ───────────────────────────────────────────────────
  const { playerDelta, opponentDelta } = isDraw
    ? { playerDelta: 0, opponentDelta: 0 }
    : eloDeltas(playerElo, opponentElo, playerWon);

  const playerNewElo = Math.max(0, playerElo + playerDelta);
  const opponentNewElo = Math.max(0, opponentElo + opponentDelta);

  // ── Persist Elo updates ───────────────────────────────────────────────────
  await Promise.all([
    db.from('users').update({ elo_rating: playerNewElo }).eq('id', player_id),
    db.from('users').update({ elo_rating: opponentNewElo }).eq('id', opponent_id),
  ]);

  // ── Log battle ────────────────────────────────────────────────────────────
  await db.from('battle_log').insert({
    player_id,
    opponent_id,
    winner_id: winnerId,
    player_score: playerWins,
    opponent_score: opponentWins,
    rounds: JSON.stringify(rounds),
    player_elo_before: playerElo,
    opponent_elo_before: opponentElo,
    player_elo_after: playerNewElo,
    opponent_elo_after: opponentNewElo,
  });

  return json({
    success: true,
    winner_id: winnerId,
    is_draw: isDraw,
    player_score: playerWins,
    opponent_score: opponentWins,
    elo_delta: playerDelta,
    player_new_elo: playerNewElo,
    opponent_new_elo: opponentNewElo,
    rounds,
  });
});
