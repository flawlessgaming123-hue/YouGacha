/**
 * appraiseCard — Supabase Edge Function
 *
 * The "Re-Mint" mechanic. Fetches live YouTube data for a card and updates
 * the GLOBAL cards_pool entry — cascading to every user who owns that video.
 *
 * This is the "Market Bombing" mechanic:
 *   - Re-minting a stagnant video can DROP its rarity (bombing rival holders)
 *   - Re-minting a viral hit BUFFS everyone's copies instantly
 *
 * POST body: { collection_id: string, user_id: string }
 *
 * Responses:
 *   200 { success, old_rarity, new_rarity, old_atk, new_atk, old_def, new_def,
 *          view_count_delta, rarity_changed, was_lost_media }
 *   400 missing_fields | card_already_lost_media
 *   402 insufficient_coins
 *   403 not_owner
 *   404 card_not_found | user_not_found
 *   500 internal_error
 */

// deno-lint-ignore-file no-explicit-any
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { calculateStats, getRarityTier } from '../../../src/lib/card-stats.ts';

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

// ─── Config ───────────────────────────────────────────────────────────────────

const APPRAISE_COST_COINS = parseInt(Deno.env.get('APPRAISE_COST_COINS') ?? '500', 10);

// ─── YouTube API ──────────────────────────────────────────────────────────────

interface LiveYouTubeData {
  exists: boolean;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  categoryId: string | null;
  publishedAt: string | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
}

async function fetchLiveData(videoId: string, apiKey: string): Promise<LiveYouTubeData> {
  const params = new URLSearchParams({
    part: 'snippet,statistics',
    id: videoId,
    key: apiKey,
  });

  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
  if (!res.ok) throw new Error(`YouTube API error: ${res.status}`);

  const data = await res.json() as { items?: any[] };
  const item = data.items?.[0];

  if (!item) {
    return {
      exists: false,
      title: '', channelTitle: '', thumbnailUrl: '',
      categoryId: null, publishedAt: null,
      viewCount: 0, likeCount: 0, commentCount: 0,
    };
  }

  const s = item.statistics ?? {};
  const sn = item.snippet ?? {};
  const t = sn.thumbnails ?? {};

  return {
    exists: true,
    title: sn.title ?? '',
    channelTitle: sn.channelTitle ?? '',
    thumbnailUrl: t.high?.url ?? t.medium?.url ?? t.default?.url ?? '',
    categoryId: sn.categoryId ?? null,
    publishedAt: sn.publishedAt ?? null,
    viewCount: parseInt(s.viewCount ?? '0', 10),
    likeCount: parseInt(s.likeCount ?? '0', 10),
    commentCount: parseInt(s.commentCount ?? '0', 10),
  };
}

// ─── Supabase helpers ─────────────────────────────────────────────────────────

async function getThresholds(
  db: ReturnType<typeof createClient>,
): Promise<{ N: number; R: number; SR: number; UR: number }> {
  const { data } = await db.from('global_thresholds').select('tier, min_view_count');
  const map: Record<string, number> = {};
  for (const row of data ?? []) map[row.tier] = row.min_view_count;
  return {
    N: map['N'] ?? 0,
    R: map['R'] ?? 10_000,
    SR: map['SR'] ?? 500_000,
    UR: map['UR'] ?? 5_000_000,
  };
}

// ─── Handler ──────────────────────────────────────────────────────────────────

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return err('method_not_allowed', 405);

  // ── Parse body ───────────────────────────────────────────────────────────
  let collection_id: string;
  let user_id: string;
  try {
    ({ collection_id, user_id } = await req.json() as { collection_id: string; user_id: string });
  } catch {
    return err('invalid_request_body');
  }

  if (!collection_id || !user_id) return err('missing_fields');

  const db = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  const YOUTUBE_API_KEY = Deno.env.get('YOUTUBE_API_KEY') ?? '';

  // ── Verify card ownership ─────────────────────────────────────────────────
  const { data: collection, error: colErr } = await db
    .from('user_collection')
    .select('id, user_id, video_id')
    .eq('id', collection_id)
    .single();

  if (colErr || !collection) return err('card_not_found', 404);
  if (collection.user_id !== user_id) return err('not_owner', 403);

  // ── Load current pool entry ───────────────────────────────────────────────
  const { data: poolCard, error: poolErr } = await db
    .from('cards_pool')
    .select('*')
    .eq('video_id', collection.video_id)
    .single();

  if (poolErr || !poolCard) return err('pool_card_not_found', 404);

  // LM cards cannot be appraised again (they're already "dead")
  if (poolCard.rarity_tier === 'LM') return err('card_already_lost_media');

  // ── Load user and verify coins ────────────────────────────────────────────
  const { data: user, error: userErr } = await db
    .from('users')
    .select('coins')
    .eq('id', user_id)
    .single();

  if (userErr || !user) return err('user_not_found', 404);
  if (user.coins < APPRAISE_COST_COINS) return err('insufficient_coins', 402);

  // ── Deduct coins (optimistic lock) ────────────────────────────────────────
  const { data: deducted, error: deductErr } = await db
    .from('users')
    .update({ coins: user.coins - APPRAISE_COST_COINS })
    .eq('id', user_id)
    .eq('coins', user.coins)
    .select('coins')
    .single();

  if (deductErr || !deducted) return err('coin_deduction_failed', 409);

  // ── Fetch live YouTube data ───────────────────────────────────────────────
  let liveData: LiveYouTubeData;
  try {
    liveData = await fetchLiveData(collection.video_id, YOUTUBE_API_KEY);
  } catch (e) {
    // Refund coins on API failure
    await db.from('users').update({ coins: user.coins }).eq('id', user_id);
    return err(`youtube_api_error: ${(e as Error).message}`, 502);
  }

  // ── Snapshot the old stats ────────────────────────────────────────────────
  const oldRarity = poolCard.rarity_tier as string;
  const oldAtk = poolCard.calculated_atk as number;
  const oldDef = poolCard.calculated_def as number;
  const oldViewCount = poolCard.view_count as number;

  // ── Handle Lost Media: video deleted or privated ──────────────────────────
  if (!liveData.exists) {
    await db
      .from('cards_pool')
      .update({
        rarity_tier: 'LM',
        last_updated_at: new Date().toISOString(),
      })
      .eq('video_id', collection.video_id);

    await db.from('appraisal_events').insert({
      user_id,
      video_id: collection.video_id,
      old_rarity: oldRarity,
      new_rarity: 'LM',
      old_view_count: oldViewCount,
      new_view_count: 0,
      old_atk: oldAtk,
      new_atk: oldAtk,
      old_def: oldDef,
      new_def: oldDef,
      coins_spent: APPRAISE_COST_COINS,
      was_lost_media: true,
    });

    return json({
      success: true,
      was_lost_media: true,
      rarity_changed: true,
      old_rarity: oldRarity,
      new_rarity: 'LM',
      old_view_count: oldViewCount,
      new_view_count: 0,
      view_count_delta: -oldViewCount,
      old_atk: oldAtk,
      old_def: oldDef,
      new_atk: oldAtk, // stats preserved on LM (they go "glitched", not zeroed)
      new_def: oldDef,
    });
  }

  // ── Recalculate stats with live data ──────────────────────────────────────
  const thresholds = await getThresholds(db);
  const newRarity = getRarityTier(liveData.viewCount, thresholds);
  const { atk: newAtk, def: newDef } = calculateStats(
    collection.video_id,
    liveData.viewCount,
    liveData.likeCount,
    liveData.commentCount,
    newRarity,
  );

  // ── Update cards_pool (global cascade — affects ALL owners) ──────────────
  await db
    .from('cards_pool')
    .update({
      view_count: liveData.viewCount,
      like_count: liveData.likeCount,
      comment_count: liveData.commentCount,
      thumbnail_url: liveData.thumbnailUrl || poolCard.thumbnail_url,
      calculated_atk: newAtk,
      calculated_def: newDef,
      rarity_tier: newRarity,
      last_updated_at: new Date().toISOString(),
    })
    .eq('video_id', collection.video_id);

  // ── Log the appraisal event ───────────────────────────────────────────────
  await db.from('appraisal_events').insert({
    user_id,
    video_id: collection.video_id,
    old_rarity: oldRarity,
    new_rarity: newRarity,
    old_view_count: oldViewCount,
    new_view_count: liveData.viewCount,
    old_atk: oldAtk,
    new_atk: newAtk,
    old_def: oldDef,
    new_def: newDef,
    coins_spent: APPRAISE_COST_COINS,
    was_lost_media: false,
  });

  return json({
    success: true,
    was_lost_media: false,
    rarity_changed: newRarity !== oldRarity,
    old_rarity: oldRarity,
    new_rarity: newRarity,
    old_view_count: oldViewCount,
    new_view_count: liveData.viewCount,
    view_count_delta: liveData.viewCount - oldViewCount,
    old_atk: oldAtk,
    old_def: oldDef,
    new_atk: newAtk,
    new_def: newDef,
    // Positive delta = viral (buffs everyone); negative = stagnated (bombs rivals)
    atk_delta: newAtk - oldAtk,
    def_delta: newDef - oldDef,
  });
});
