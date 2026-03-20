-- ============================================================
-- YouGacha — Percentile Calculation RPC
-- Migration: 006_threshold_rpc.sql
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- calculate_rarity_percentiles()
--
-- Returns the 50th, 85th, and 98th percentile view_count values
-- from the entire cards_pool (excluding LM cards).
--
-- Called weekly by the calculateThresholds edge function.
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION calculate_rarity_percentiles()
RETURNS TABLE(p50 BIGINT, p85 BIGINT, p98 BIGINT)
LANGUAGE SQL
SECURITY DEFINER
AS $$
  SELECT
    COALESCE(
      CAST(percentile_cont(0.50) WITHIN GROUP (ORDER BY view_count) AS BIGINT),
      10000
    ) AS p50,
    COALESCE(
      CAST(percentile_cont(0.85) WITHIN GROUP (ORDER BY view_count) AS BIGINT),
      500000
    ) AS p85,
    COALESCE(
      CAST(percentile_cont(0.98) WITHIN GROUP (ORDER BY view_count) AS BIGINT),
      5000000
    ) AS p98
  FROM cards_pool
  WHERE rarity_tier != 'LM';
$$;

GRANT EXECUTE ON FUNCTION calculate_rarity_percentiles() TO service_role;

-- ────────────────────────────────────────────────────────────
-- Supabase Cron schedule: every Sunday 00:00 UTC
-- (Registered via Supabase Dashboard > Database > Cron Jobs,
--  or via pg_cron extension if self-hosted)
-- ────────────────────────────────────────────────────────────
-- SELECT cron.schedule(
--   'weekly-threshold-recalc',
--   '0 0 * * 0',
--   $$
--     SELECT net.http_post(
--       url := current_setting('app.supabase_url') || '/functions/v1/calculateThresholds',
--       headers := jsonb_build_object(
--         'Content-Type', 'application/json',
--         'Authorization', 'Bearer ' || current_setting('app.service_role_key')
--       ),
--       body := '{}'::jsonb
--     );
--   $$
-- );
