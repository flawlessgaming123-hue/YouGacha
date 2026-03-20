/**
 * calculateThresholds — Supabase Edge Function (Cron)
 *
 * Runs weekly (every Sunday at 00:00 UTC via Supabase Cron).
 * Uses PostgreSQL percentile_cont() to recalculate the view_count
 * breakpoints for rarity tiers N / R / SR / UR, then cascades
 * rarity_tier updates to every row in cards_pool whose tier has changed.
 *
 * Tier definitions (based on live pool distribution):
 *   N  — bottom 50th percentile  (everyone below median)
 *   R  — 50th–85th percentile
 *   SR — 85th–98th percentile
 *   UR — top 2% (above 98th percentile)
 *   LM — special (video deleted); not affected by thresholds
 *
 * POST (no body required — invoked by cron scheduler)
 *
 * Responses:
 *   200 { success, thresholds, cards_updated }
 *   500 internal_error
 */

// deno-lint-ignore-file no-explicit-any
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const db = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  // ── Step 1: calculate percentile breakpoints ───────────────────────────────
  // Only non-LM cards contribute to the distribution (LM are "dead")
  const { data: percData, error: percErr } = await db.rpc('calculate_rarity_percentiles');
  if (percErr || !percData) {
    return json({ success: false, error: `percentile_calc_failed: ${percErr?.message}` }, 500);
  }

  const { p50, p85, p98 } = percData as { p50: number; p85: number; p98: number };

  // ── Step 2: update global_thresholds ──────────────────────────────────────
  const newThresholds = { N: 0, R: p50, SR: p85, UR: p98 };

  const tierUpdates = Object.entries(newThresholds).map(([tier, min_view_count]) =>
    db
      .from('global_thresholds')
      .upsert({ tier, min_view_count }, { onConflict: 'tier' })
  );

  const results = await Promise.all(tierUpdates);
  const failedUpdate = results.find((r) => r.error);
  if (failedUpdate?.error) {
    return json({ success: false, error: `threshold_update_failed: ${failedUpdate.error.message}` }, 500);
  }

  // ── Step 3: cascade rarity_tier changes to cards_pool ─────────────────────
  // Fetch all non-LM cards and re-evaluate their tier
  const { data: cards, error: cardsErr } = await db
    .from('cards_pool')
    .select('video_id, view_count, rarity_tier')
    .neq('rarity_tier', 'LM');

  if (cardsErr || !cards) {
    return json({ success: false, error: `cards_fetch_failed: ${cardsErr?.message}` }, 500);
  }

  function getRarityTier(viewCount: number): string {
    if (viewCount >= p98) return 'UR';
    if (viewCount >= p85) return 'SR';
    if (viewCount >= p50) return 'R';
    return 'N';
  }

  // Only update cards whose tier actually changed
  const changed = (cards as any[]).filter(
    (card) => getRarityTier(card.view_count) !== card.rarity_tier,
  );

  if (changed.length > 0) {
    // Batch updates by new tier to minimise round-trips
    const byNewTier = new Map<string, string[]>();
    for (const card of changed) {
      const newTier = getRarityTier(card.view_count);
      if (!byNewTier.has(newTier)) byNewTier.set(newTier, []);
      byNewTier.get(newTier)!.push(card.video_id);
    }

    const cascadeResults = await Promise.all(
      [...byNewTier.entries()].map(([tier, videoIds]) =>
        db
          .from('cards_pool')
          .update({ rarity_tier: tier, last_updated_at: new Date().toISOString() })
          .in('video_id', videoIds)
      ),
    );

    const failedCascade = cascadeResults.find((r) => r.error);
    if (failedCascade?.error) {
      return json({ success: false, error: `cascade_failed: ${failedCascade.error.message}` }, 500);
    }
  }

  return json({
    success: true,
    thresholds: newThresholds,
    cards_evaluated: cards.length,
    cards_updated: changed.length,
  });
});
