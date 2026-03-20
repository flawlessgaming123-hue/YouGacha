-- ============================================================
-- YouGacha — Pull Pack RPC
-- Migration: 003_pull_pack_rpc.sql
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- get_random_card_by_rarity
--
-- Returns one random card from cards_pool matching the given
-- rarity tier, with optional category and date filters.
-- Falls back to any rarity-matching card if the filtered pool
-- is empty (e.g. not enough vintage gaming cards seeded yet).
--
-- Uses ORDER BY RANDOM() — acceptable for pool sizes up to
-- ~50k rows. If perf becomes an issue, replace with TABLESAMPLE.
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_random_card_by_rarity(
  p_rarity          TEXT,
  p_category_id     TEXT     DEFAULT NULL,
  p_max_upload_date TIMESTAMPTZ DEFAULT NULL
)
RETURNS SETOF cards_pool
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result cards_pool%ROWTYPE;
BEGIN
  -- First attempt: apply all filters
  SELECT * INTO v_result
  FROM cards_pool
  WHERE rarity_tier      = p_rarity
    AND is_bot_flagged   = FALSE
    AND (p_category_id     IS NULL OR category_id  = p_category_id)
    AND (p_max_upload_date IS NULL OR upload_date  < p_max_upload_date)
  ORDER BY RANDOM()
  LIMIT 1;

  IF FOUND THEN
    RETURN NEXT v_result;
    RETURN;
  END IF;

  -- Fallback 1: drop the date filter (e.g. vintage banner but no old videos yet)
  IF p_max_upload_date IS NOT NULL THEN
    SELECT * INTO v_result
    FROM cards_pool
    WHERE rarity_tier    = p_rarity
      AND is_bot_flagged = FALSE
      AND (p_category_id IS NULL OR category_id = p_category_id)
    ORDER BY RANDOM()
    LIMIT 1;

    IF FOUND THEN
      RETURN NEXT v_result;
      RETURN;
    END IF;
  END IF;

  -- Fallback 2: drop category filter as well
  IF p_category_id IS NOT NULL THEN
    SELECT * INTO v_result
    FROM cards_pool
    WHERE rarity_tier    = p_rarity
      AND is_bot_flagged = FALSE
    ORDER BY RANDOM()
    LIMIT 1;

    IF FOUND THEN
      RETURN NEXT v_result;
      RETURN;
    END IF;
  END IF;

  -- Fallback 3: any non-flagged card (pool may be sparse during seeding)
  SELECT * INTO v_result
  FROM cards_pool
  WHERE is_bot_flagged = FALSE
  ORDER BY RANDOM()
  LIMIT 1;

  IF FOUND THEN
    RETURN NEXT v_result;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION get_random_card_by_rarity(TEXT, TEXT, TIMESTAMPTZ) TO service_role;
