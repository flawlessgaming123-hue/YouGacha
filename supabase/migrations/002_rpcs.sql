-- ============================================================
-- YouGacha — Server-Side RPCs
-- Migration: 002_rpcs.sql
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- purchase_listing
--
-- Atomically purchases a marketplace listing:
--   1. Locks the listing row (FOR UPDATE NOWAIT) to prevent
--      two buyers hitting the same listing simultaneously.
--   2. Validates buyer has sufficient coins.
--   3. Transfers coins seller → buyer.
--   4. Transfers card ownership to buyer.
--   5. Deletes the listing.
--
-- Returns: { success, collection_id } | { success, error }
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION purchase_listing(
  p_listing_id UUID,
  p_buyer_id   UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_listing  marketplace_listings%ROWTYPE;
  v_buyer_coins INTEGER;
BEGIN
  -- Lock the listing row; NOWAIT raises lock_not_available immediately
  -- if another transaction already holds the lock (concurrent buyer).
  SELECT * INTO v_listing
  FROM marketplace_listings
  WHERE id = p_listing_id
  FOR UPDATE NOWAIT;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'listing_not_found');
  END IF;

  IF v_listing.seller_id = p_buyer_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_buy_own_listing');
  END IF;

  -- Lock buyer row and read coins atomically
  SELECT coins INTO v_buyer_coins
  FROM users
  WHERE id = p_buyer_id
  FOR UPDATE;

  IF v_buyer_coins < v_listing.price_in_coins THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins');
  END IF;

  -- Deduct from buyer, credit seller
  UPDATE users SET coins = coins - v_listing.price_in_coins WHERE id = p_buyer_id;
  UPDATE users SET coins = coins + v_listing.price_in_coins WHERE id = v_listing.seller_id;

  -- Transfer card to buyer
  UPDATE user_collection SET user_id = p_buyer_id WHERE id = v_listing.collection_id;

  -- Remove the listing (card is no longer for sale)
  DELETE FROM marketplace_listings WHERE id = p_listing_id;

  RETURN jsonb_build_object(
    'success',       true,
    'collection_id', v_listing.collection_id
  );

EXCEPTION
  WHEN lock_not_available THEN
    RETURN jsonb_build_object('success', false, 'error', 'listing_being_purchased');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- ────────────────────────────────────────────────────────────
-- accept_trade
--
-- Atomically accepts a P2P trade offer:
--   1. Locks both collection rows to prevent the same card
--      being listed/traded elsewhere concurrently.
--   2. Verifies both cards still belong to their respective
--      owners (trade may have been invalidated if a card was
--      sold on the marketplace first).
--   3. Swaps user_id on both collection rows.
--   4. Marks the trade as accepted.
--
-- Returns: { success } | { success, error }
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION accept_trade(
  p_trade_id    UUID,
  p_acceptor_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_trade          p2p_trades%ROWTYPE;
  v_proposer_card  user_collection%ROWTYPE;
  v_recipient_card user_collection%ROWTYPE;
BEGIN
  -- Load and lock the trade row
  SELECT * INTO v_trade
  FROM p2p_trades
  WHERE id = p_trade_id AND status = 'pending'
  FOR UPDATE NOWAIT;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'trade_not_found_or_not_pending');
  END IF;

  IF v_trade.recipient_id <> p_acceptor_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_the_recipient');
  END IF;

  -- Lock both card rows to prevent concurrent marketplace listing
  SELECT * INTO v_proposer_card
  FROM user_collection
  WHERE id = v_trade.proposer_collection_id
  FOR UPDATE NOWAIT;

  SELECT * INTO v_recipient_card
  FROM user_collection
  WHERE id = v_trade.recipient_collection_id
  FOR UPDATE NOWAIT;

  -- Verify ownership hasn't changed since trade was proposed
  IF v_proposer_card.user_id <> v_trade.proposer_id THEN
    UPDATE p2p_trades SET status = 'cancelled' WHERE id = p_trade_id;
    RETURN jsonb_build_object('success', false, 'error', 'proposer_card_no_longer_owned');
  END IF;

  IF v_recipient_card.user_id <> v_trade.recipient_id THEN
    UPDATE p2p_trades SET status = 'cancelled' WHERE id = p_trade_id;
    RETURN jsonb_build_object('success', false, 'error', 'recipient_card_no_longer_owned');
  END IF;

  -- Swap ownership
  UPDATE user_collection SET user_id = v_trade.recipient_id
    WHERE id = v_trade.proposer_collection_id;

  UPDATE user_collection SET user_id = v_trade.proposer_id
    WHERE id = v_trade.recipient_collection_id;

  -- Mark trade complete
  UPDATE p2p_trades SET status = 'accepted' WHERE id = p_trade_id;

  RETURN jsonb_build_object('success', true);

EXCEPTION
  WHEN lock_not_available THEN
    RETURN jsonb_build_object('success', false, 'error', 'concurrent_modification');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- ────────────────────────────────────────────────────────────
-- burn_card
--
-- Scraps a card from user_collection in exchange for coins.
-- Coin reward scales with rarity tier.
-- Cannot burn a foil card (too valuable — require explicit flag).
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION burn_card(
  p_collection_id UUID,
  p_user_id       UUID,
  p_force_foil    BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_card    user_collection%ROWTYPE;
  v_pool    cards_pool%ROWTYPE;
  v_reward  INTEGER;
BEGIN
  SELECT * INTO v_card
  FROM user_collection
  WHERE id = p_collection_id AND user_id = p_user_id
  FOR UPDATE NOWAIT;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
  END IF;

  IF v_card.is_foil AND NOT p_force_foil THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_burn_foil_without_flag');
  END IF;

  SELECT * INTO v_pool FROM cards_pool WHERE video_id = v_card.video_id;

  -- Coin reward by rarity
  v_reward := CASE v_pool.rarity_tier
    WHEN 'N'  THEN 10
    WHEN 'R'  THEN 50
    WHEN 'SR' THEN 200
    WHEN 'UR' THEN 800
    WHEN 'LM' THEN 500
    ELSE 10
  END;

  IF v_card.is_foil THEN
    v_reward := v_reward * 3;
  END IF;

  DELETE FROM user_collection WHERE id = p_collection_id;
  UPDATE users SET coins = coins + v_reward WHERE id = p_user_id;

  RETURN jsonb_build_object('success', true, 'coins_awarded', v_reward);

EXCEPTION
  WHEN lock_not_available THEN
    RETURN jsonb_build_object('success', false, 'error', 'concurrent_modification');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- ────────────────────────────────────────────────────────────
-- forge_foil
--
-- Merges 5 identical standard copies of a card into 1 foil.
-- Caller provides the 5 collection IDs to consume.
-- One of them is upgraded to foil; the other 4 are deleted.
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION forge_foil(
  p_collection_ids UUID[],
  p_user_id        UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_video_id    TEXT;
  v_foil_id     UUID;
  v_distinct_videos INT;
  v_foil_count  INT;
BEGIN
  IF array_length(p_collection_ids, 1) <> 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'exactly_5_cards_required');
  END IF;

  -- Verify all 5 belong to the user and are the same video
  SELECT COUNT(DISTINCT video_id), COUNT(*) FILTER (WHERE is_foil = true)
  INTO v_distinct_videos, v_foil_count
  FROM user_collection
  WHERE id = ANY(p_collection_ids) AND user_id = p_user_id;

  IF v_distinct_videos IS NULL OR v_distinct_videos <> 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'cards_must_be_same_video');
  END IF;

  IF v_foil_count > 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_forge_foil_cards');
  END IF;

  -- Pick one card to upgrade, delete the rest
  v_foil_id := p_collection_ids[1];

  DELETE FROM user_collection
  WHERE id = ANY(p_collection_ids[2:5]);

  UPDATE user_collection SET is_foil = true WHERE id = v_foil_id;

  RETURN jsonb_build_object('success', true, 'foil_collection_id', v_foil_id);

EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

-- Grant execute on RPCs to authenticated users
GRANT EXECUTE ON FUNCTION purchase_listing(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION accept_trade(UUID, UUID)     TO authenticated;
GRANT EXECUTE ON FUNCTION burn_card(UUID, UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION forge_foil(UUID[], UUID)     TO authenticated;
