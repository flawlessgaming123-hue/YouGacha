/**
 * mintCard — Supabase Edge Function
 *
 * Validates a YouTube URL, checks for bot activity, adds the video to
 * cards_pool if new, and awards the calling user a card in user_collection.
 *
 * POST body: { youtube_url: string, user_id: string }
 *
 * Responses:
 *   200 { success: true, card, is_first_edition, rarity_tier }
 *   400 invalid_youtube_url | insufficient_discovery_tickets
 *   404 video_not_found
 *   409 already_owned (user already owns a copy — info only, still succeeds)
 *   422 bot_activity_detected
 *   500 internal_error
 */

// deno-lint-ignore-file no-explicit-any
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Shared pure functions — relative path works in Deno
import { extractVideoId } from '../../../src/lib/youtube-utils.ts';
import { calculateStats, getRarityTier, isBotSuspected } from '../../../src/lib/card-stats.ts';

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

// ─── YouTube API ──────────────────────────────────────────────────────────────

interface YouTubeVideo {
  id: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  categoryId: string | null;
  publishedAt: string | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  exists: boolean; // false if API returned 404 / private
}

async function fetchYouTubeVideo(videoId: string, apiKey: string): Promise<YouTubeVideo | null> {
  const params = new URLSearchParams({
    part: 'snippet,statistics',
    id: videoId,
    key: apiKey,
  });

  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
  if (!res.ok) return null;

  const data = await res.json() as { items?: any[] };
  const item = data.items?.[0];

  if (!item) {
    // Video deleted, privated, or never existed → Lost Media candidate
    return {
      id: videoId,
      title: '',
      channelTitle: '',
      thumbnailUrl: '',
      categoryId: null,
      publishedAt: null,
      viewCount: 0,
      likeCount: 0,
      commentCount: 0,
      exists: false,
    };
  }

  const s = item.statistics ?? {};
  const sn = item.snippet ?? {};
  const t = sn.thumbnails ?? {};

  return {
    id: videoId,
    title: sn.title ?? '',
    channelTitle: sn.channelTitle ?? '',
    thumbnailUrl: t.high?.url ?? t.medium?.url ?? t.default?.url ?? '',
    categoryId: sn.categoryId ?? null,
    publishedAt: sn.publishedAt ?? null,
    viewCount: parseInt(s.viewCount ?? '0', 10),
    likeCount: parseInt(s.likeCount ?? '0', 10),
    commentCount: parseInt(s.commentCount ?? '0', 10),
    exists: true,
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
  let youtube_url: string;
  let user_id: string;
  try {
    ({ youtube_url, user_id } = await req.json() as { youtube_url: string; user_id: string });
  } catch {
    return err('invalid_request_body');
  }

  if (!youtube_url || !user_id) return err('missing_fields');

  // ── Extract video_id ─────────────────────────────────────────────────────
  const videoId = extractVideoId(youtube_url);
  if (!videoId) return err('invalid_youtube_url');

  // ── Bootstrap Supabase client (service role — bypasses RLS) ─────────────
  const db = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  const YOUTUBE_API_KEY = Deno.env.get('YOUTUBE_API_KEY') ?? '';

  // ── Verify user and discovery_tickets ────────────────────────────────────
  const { data: user, error: userErr } = await db
    .from('users')
    .select('discovery_tickets')
    .eq('id', user_id)
    .single();

  if (userErr || !user) return err('user_not_found', 404);
  if (user.discovery_tickets < 1) return err('insufficient_discovery_tickets', 402);

  // ── Fetch live YouTube data ───────────────────────────────────────────────
  const ytVideo = await fetchYouTubeVideo(videoId, YOUTUBE_API_KEY);

  if (!ytVideo) return err('youtube_api_error', 502);

  // ── Handle deleted / privated video → Lost Media ─────────────────────────
  if (!ytVideo.exists) {
    // If already in pool, upgrade it to LM
    await db
      .from('cards_pool')
      .update({ rarity_tier: 'LM', last_updated_at: new Date().toISOString() })
      .eq('video_id', videoId);

    return err('video_not_found', 404);
  }

  // ── Anti-bot validation ───────────────────────────────────────────────────
  if (isBotSuspected(ytVideo.viewCount, ytVideo.likeCount, ytVideo.commentCount)) {
    // Flag in pool if it somehow snuck in
    await db
      .from('cards_pool')
      .update({ is_bot_flagged: true })
      .eq('video_id', videoId);

    return err('bot_activity_detected', 422);
  }

  // ── Check if already in pool (determines first-edition) ──────────────────
  const { data: existing } = await db
    .from('cards_pool')
    .select('video_id, rarity_tier')
    .eq('video_id', videoId)
    .single();

  const isFirstEdition = !existing;

  // ── Calculate / update stats ──────────────────────────────────────────────
  const thresholds = await getThresholds(db);
  const rarityTier = getRarityTier(ytVideo.viewCount, thresholds);
  const { atk, def } = calculateStats(
    videoId,
    ytVideo.viewCount,
    ytVideo.likeCount,
    ytVideo.commentCount,
    rarityTier,
  );

  if (isFirstEdition) {
    // Brand new video: insert into pool
    const { error: poolErr } = await db.from('cards_pool').insert({
      video_id: videoId,
      title: ytVideo.title.slice(0, 255),
      channel_name: ytVideo.channelTitle.slice(0, 100),
      thumbnail_url: ytVideo.thumbnailUrl,
      view_count: ytVideo.viewCount,
      like_count: ytVideo.likeCount,
      comment_count: ytVideo.commentCount,
      calculated_atk: atk,
      calculated_def: def,
      rarity_tier: rarityTier,
      category_id: ytVideo.categoryId,
      upload_date: ytVideo.publishedAt,
    });

    if (poolErr) return err(`pool_insert_failed: ${poolErr.message}`, 500);
  }

  // ── Deduct discovery ticket (before awarding card — fail-safe ordering) ──
  const { error: ticketErr } = await db
    .from('users')
    .update({ discovery_tickets: user.discovery_tickets - 1 })
    .eq('id', user_id)
    .eq('discovery_tickets', user.discovery_tickets); // optimistic lock

  if (ticketErr) return err('ticket_deduction_failed', 500);

  // ── Award card to user ────────────────────────────────────────────────────
  const { data: newCard, error: cardErr } = await db
    .from('user_collection')
    .insert({
      user_id,
      video_id: videoId,
      is_first_edition: isFirstEdition,
      is_foil: false,
    })
    .select()
    .single();

  if (cardErr || !newCard) return err(`collection_insert_failed: ${cardErr?.message}`, 500);

  return json({
    success: true,
    card: newCard,
    is_first_edition: isFirstEdition,
    rarity_tier: rarityTier,
    video: {
      id: videoId,
      title: ytVideo.title,
      thumbnail_url: ytVideo.thumbnailUrl,
      view_count: ytVideo.viewCount,
      calculated_atk: atk,
      calculated_def: def,
    },
  });
});
