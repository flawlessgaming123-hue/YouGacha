/**
 * pullPack — Supabase Edge Function
 *
 * Opens one pack for the authenticated user:
 *   1. Validates user has daily_packs > 0 (optimistic lock deduction).
 *   2. Rolls 10 rarity tiers using the banner's weighted probabilities.
 *   3. Fetches one random card from cards_pool per tier (with banner filters).
 *   4. Inserts 10 rows into user_collection.
 *   5. Returns cards sorted weakest → rarest (rarest at index 9).
 *
 * POST body: { user_id: string, banner_type: 'standard' | 'gaming' | 'music' | 'vintage' }
 *
 * Responses:
 *   200 { success: true, cards: CollectionCard[] }  — 10 cards, rarest last
 *   400 missing_fields | invalid_banner_type
 *   402 no_packs_remaining
 *   404 user_not_found
 *   500 internal_error
 */

// deno-lint-ignore-file no-explicit-any
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { rollRarity, sortCardsForReveal, BANNER_CONFIGS, BannerType } from '../_shared/gacha.ts';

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

// ─── Crypto RNG ───────────────────────────────────────────────────────────────
// Uses Web Crypto API (available in Deno) for tamper-resistant randomness.

function cryptoRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! / (0xffffffff + 1);
}

// ─── Handler ──────────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return err('method_not_allowed', 405);

  // ── Parse body ───────────────────────────────────────────────────────────
  let user_id: string;
  let banner_type: string;
  try {
    ({ user_id, banner_type } = await req.json() as { user_id: string; banner_type: string });
  } catch {
    return err('invalid_request_body');
  }

  if (!user_id || !banner_type) return err('missing_fields');

  const bannerConfig = BANNER_CONFIGS[banner_type as BannerType];
  if (!bannerConfig) return err('invalid_banner_type');

  // ── Supabase client (service role) ────────────────────────────────────────
  const db = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  // ── Read user (need daily_packs count for optimistic lock) ────────────────
  const { data: user, error: userErr } = await db
    .from('users')
    .select('daily_packs')
    .eq('id', user_id)
    .single();

  if (userErr || !user) return err('user_not_found', 404);
  if (user.daily_packs < 1) return err('no_packs_remaining', 402);

  // ── Deduct 1 daily_pack (optimistic lock — fails if another request raced) ─
  const { data: updated, error: deductErr } = await db
    .from('users')
    .update({ daily_packs: user.daily_packs - 1 })
    .eq('id', user_id)
    .eq('daily_packs', user.daily_packs) // guard: exact current value
    .select('daily_packs')
    .single();

  if (deductErr || !updated) {
    // Race condition — another pack was opened simultaneously
    return err('concurrent_pack_open_retry', 409);
  }

  // ── Roll 10 rarities ──────────────────────────────────────────────────────
  const PACK_SIZE = 10;
  const rolledRarities = Array.from({ length: PACK_SIZE }, () =>
    rollRarity(cryptoRandom(), bannerConfig.weights),
  );

  // ── Fetch one random card per roll ────────────────────────────────────────
  const poolCards: any[] = [];
  for (const rarity of rolledRarities) {
    const { data: rows, error: rpcErr } = await db.rpc('get_random_card_by_rarity', {
      p_rarity: rarity,
      p_category_id: bannerConfig.categoryId ?? null,
      p_max_upload_date: bannerConfig.maxUploadDate ?? null,
    });

    if (rpcErr || !rows || rows.length === 0) {
      // Shouldn't happen after seed, but handle gracefully
      console.warn(`No card found for rarity ${rarity}, skipping`);
      continue;
    }

    poolCards.push({ ...rows[0], rolled_rarity: rarity });
  }

  if (poolCards.length === 0) return err('pool_empty', 503);

  // ── Insert all cards into user_collection in one batch ───────────────────
  const collectionRows = poolCards.map((card) => ({
    user_id,
    video_id: card.video_id,
    is_first_edition: false, // pack pulls are never first edition
    is_foil: false,
  }));

  const { data: insertedCards, error: insertErr } = await db
    .from('user_collection')
    .insert(collectionRows)
    .select();

  if (insertErr || !insertedCards) {
    // Roll back the pack deduction so the user doesn't lose their pack
    await db
      .from('users')
      .update({ daily_packs: user.daily_packs })
      .eq('id', user_id);

    return err(`collection_insert_failed: ${insertErr?.message}`, 500);
  }

  // ── Merge collection rows with pool card data ─────────────────────────────
  const enrichedCards = insertedCards.map((col: any, i: number) => ({
    ...col,
    // Attach pool metadata so the client can render the card immediately
    video_id: col.video_id,
    title: poolCards[i]?.title ?? '',
    channel_name: poolCards[i]?.channel_name ?? '',
    thumbnail_url: poolCards[i]?.thumbnail_url ?? '',
    view_count: poolCards[i]?.view_count ?? 0,
    calculated_atk: poolCards[i]?.calculated_atk ?? 0,
    calculated_def: poolCards[i]?.calculated_def ?? 0,
    rarity_tier: poolCards[i]?.rarity_tier ?? 'N',
    element: poolCards[i]?.element ?? 'VIRAL',
    category_id: poolCards[i]?.category_id ?? null,
    upload_date: poolCards[i]?.upload_date ?? null,
  }));

  // ── Sort: weakest → rarest (rarest card at index 9) ──────────────────────
  const sortedCards = sortCardsForReveal(enrichedCards);

  return json({
    success: true,
    cards: sortedCards,
    packs_remaining: updated.daily_packs,
    banner_type,
  });
});
