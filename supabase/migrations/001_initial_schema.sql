-- ============================================================
-- YouGacha — Initial Schema
-- Migration: 001_initial_schema.sql
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- EXTENSIONS
-- ────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ────────────────────────────────────────────────────────────
-- 1. USERS
-- Mirrors auth.users; created via trigger on signup.
-- ────────────────────────────────────────────────────────────
CREATE TABLE users (
  id                 UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username           TEXT        NOT NULL UNIQUE,
  elo_rating         INTEGER     NOT NULL DEFAULT 1000,
  daily_packs        INTEGER     NOT NULL DEFAULT 10,
  discovery_tickets  INTEGER     NOT NULL DEFAULT 3,
  coins              INTEGER     NOT NULL DEFAULT 500,
  last_seen_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT username_length CHECK (char_length(username) BETWEEN 3 AND 24),
  CONSTRAINT coins_non_negative CHECK (coins >= 0),
  CONSTRAINT daily_packs_non_negative CHECK (daily_packs >= 0),
  CONSTRAINT discovery_tickets_non_negative CHECK (discovery_tickets >= 0)
);

-- ────────────────────────────────────────────────────────────
-- 2. CARDS_POOL
-- Global index of all valid YouTube videos ever minted.
-- Stats are deterministic (seeded by video_id) but rarity
-- shifts as global view-count percentiles change.
-- ────────────────────────────────────────────────────────────
CREATE TABLE cards_pool (
  video_id        TEXT        PRIMARY KEY,
  title           TEXT        NOT NULL,
  channel_name    TEXT,
  thumbnail_url   TEXT        NOT NULL,
  view_count      BIGINT      NOT NULL DEFAULT 0,
  like_count      BIGINT      NOT NULL DEFAULT 0,
  comment_count   BIGINT      NOT NULL DEFAULT 0,
  calculated_atk  INTEGER     NOT NULL,
  calculated_def  INTEGER     NOT NULL,
  rarity_tier     TEXT        NOT NULL DEFAULT 'N',
  category_id     TEXT,
  upload_date     TIMESTAMPTZ,
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_bot_flagged  BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_rarity CHECK (rarity_tier IN ('N', 'R', 'SR', 'UR', 'LM')),
  CONSTRAINT positive_atk  CHECK (calculated_atk > 0),
  CONSTRAINT positive_def  CHECK (calculated_def > 0)
);

-- ────────────────────────────────────────────────────────────
-- 3. USER_COLLECTION
-- Each row = one card instance owned by a user.
-- Multiple rows with the same (user_id, video_id) = duplicates.
-- ────────────────────────────────────────────────────────────
CREATE TABLE user_collection (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id         TEXT        NOT NULL REFERENCES cards_pool(video_id),
  acquired_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_first_edition BOOLEAN     NOT NULL DEFAULT FALSE,
  is_foil          BOOLEAN     NOT NULL DEFAULT FALSE
);

-- ────────────────────────────────────────────────────────────
-- 4. MARKETPLACE_LISTINGS
-- A card listed for sale. One listing per collection row
-- (enforced by UNIQUE on collection_id).
-- ────────────────────────────────────────────────────────────
CREATE TABLE marketplace_listings (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  collection_id  UUID        NOT NULL REFERENCES user_collection(id) ON DELETE CASCADE,
  price_in_coins INTEGER     NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (collection_id),
  CONSTRAINT positive_price CHECK (price_in_coins > 0)
);

-- ────────────────────────────────────────────────────────────
-- 5. P2P_TRADES
-- Direct card-for-card swap offer between two users.
-- ────────────────────────────────────────────────────────────
CREATE TABLE p2p_trades (
  id                       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  proposer_id              UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id             UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  proposer_collection_id   UUID        NOT NULL REFERENCES user_collection(id),
  recipient_collection_id  UUID        NOT NULL REFERENCES user_collection(id),
  status                   TEXT        NOT NULL DEFAULT 'pending',
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_status CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  CONSTRAINT no_self_trade CHECK (proposer_id <> recipient_id)
);

-- ────────────────────────────────────────────────────────────
-- 6. GLOBAL_THRESHOLDS
-- Current view-count floor for each rarity tier.
-- Recalculated weekly by the calculateThresholds cron job.
-- ────────────────────────────────────────────────────────────
CREATE TABLE global_thresholds (
  tier            TEXT        PRIMARY KEY,
  min_view_count  BIGINT      NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_tier CHECK (tier IN ('N', 'R', 'SR', 'UR'))
);

-- Seed with conservative bootstrap values (cron job will overwrite on first run)
INSERT INTO global_thresholds (tier, min_view_count) VALUES
  ('N',   0),
  ('R',   10000),
  ('SR',  500000),
  ('UR',  5000000)
ON CONFLICT (tier) DO NOTHING;

-- ────────────────────────────────────────────────────────────
-- INDEXES
-- ────────────────────────────────────────────────────────────
-- user_collection: primary query patterns
CREATE INDEX idx_user_collection_user_id    ON user_collection(user_id);
CREATE INDEX idx_user_collection_video_id   ON user_collection(video_id);
-- Composite for forge dupe detection and owned-video lookups
CREATE INDEX idx_user_collection_user_video ON user_collection(user_id, video_id);

-- cards_pool: pack-pull and rarity recalculation
CREATE INDEX idx_cards_pool_rarity          ON cards_pool(rarity_tier);
CREATE INDEX idx_cards_pool_category        ON cards_pool(category_id);
CREATE INDEX idx_cards_pool_view_count      ON cards_pool(view_count);
CREATE INDEX idx_cards_pool_last_updated    ON cards_pool(last_updated_at);

-- marketplace_listings: feed and my-listings queries
CREATE INDEX idx_listings_created_at        ON marketplace_listings(created_at DESC);
CREATE INDEX idx_listings_seller_id         ON marketplace_listings(seller_id);

-- p2p_trades: inbound / outbound views
CREATE INDEX idx_p2p_proposer_id            ON p2p_trades(proposer_id);
CREATE INDEX idx_p2p_recipient_id           ON p2p_trades(recipient_id);
CREATE INDEX idx_p2p_status                 ON p2p_trades(status);

-- ────────────────────────────────────────────────────────────
-- TRIGGER: auto-update p2p_trades.updated_at
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_p2p_trades_updated_at
  BEFORE UPDATE ON p2p_trades
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ────────────────────────────────────────────────────────────
-- TRIGGER: create user profile row on Supabase Auth signup
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO users (id, username)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'username', 'user_' || substr(NEW.id::text, 1, 8))
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ────────────────────────────────────────────────────────────
ALTER TABLE users               ENABLE ROW LEVEL SECURITY;
ALTER TABLE cards_pool          ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_collection     ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE p2p_trades          ENABLE ROW LEVEL SECURITY;
ALTER TABLE global_thresholds   ENABLE ROW LEVEL SECURITY;

-- users: read any profile, modify only own
CREATE POLICY "users_select_all"  ON users FOR SELECT USING (true);
CREATE POLICY "users_update_own"  ON users FOR UPDATE USING (auth.uid() = id);

-- cards_pool: public read, service role writes (Edge Functions use service key)
CREATE POLICY "cards_pool_select_all" ON cards_pool FOR SELECT USING (true);
CREATE POLICY "cards_pool_service_write" ON cards_pool
  FOR ALL USING (auth.role() = 'service_role');

-- user_collection: users manage only their own cards
CREATE POLICY "collection_select_own"  ON user_collection FOR SELECT  USING (auth.uid() = user_id);
CREATE POLICY "collection_insert_own"  ON user_collection FOR INSERT  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "collection_update_own"  ON user_collection FOR UPDATE  USING (auth.uid() = user_id);
CREATE POLICY "collection_delete_own"  ON user_collection FOR DELETE  USING (auth.uid() = user_id);

-- Allow viewing other users' collections (needed for P2P trade browsing)
CREATE POLICY "collection_select_for_trade" ON user_collection FOR SELECT USING (true);

-- marketplace_listings: anyone can read; only seller can insert/delete
CREATE POLICY "listings_select_all"    ON marketplace_listings FOR SELECT  USING (true);
CREATE POLICY "listings_insert_own"    ON marketplace_listings FOR INSERT  WITH CHECK (auth.uid() = seller_id);
CREATE POLICY "listings_delete_own"    ON marketplace_listings FOR DELETE  USING (auth.uid() = seller_id);

-- p2p_trades: proposer and recipient can see the trade
CREATE POLICY "trades_select_involved" ON p2p_trades FOR SELECT
  USING (auth.uid() = proposer_id OR auth.uid() = recipient_id);
CREATE POLICY "trades_insert_proposer" ON p2p_trades FOR INSERT
  WITH CHECK (auth.uid() = proposer_id);
CREATE POLICY "trades_update_involved" ON p2p_trades FOR UPDATE
  USING (auth.uid() = proposer_id OR auth.uid() = recipient_id);

-- global_thresholds: public read, service role writes
CREATE POLICY "thresholds_select_all"      ON global_thresholds FOR SELECT USING (true);
CREATE POLICY "thresholds_service_write"   ON global_thresholds
  FOR ALL USING (auth.role() = 'service_role');
