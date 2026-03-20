-- ============================================================
-- YouGacha — Battle Log + Elo Rating
-- Migration: 005_battle_log.sql
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- Add elo_rating to users (default 1000, the standard ELO start)
-- ────────────────────────────────────────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS elo_rating INTEGER NOT NULL DEFAULT 1000;

CREATE INDEX IF NOT EXISTS idx_users_elo ON users(elo_rating DESC);

-- ────────────────────────────────────────────────────────────
-- battle_log
--
-- Immutable record of every completed Algorithm Clash match.
-- Used for: match history, leaderboards, anti-abuse analysis.
-- ────────────────────────────────────────────────────────────
CREATE TABLE battle_log (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id           UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id         UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  winner_id           UUID        REFERENCES users(id) ON DELETE SET NULL,
  player_score        SMALLINT    NOT NULL CHECK (player_score BETWEEN 0 AND 5),
  opponent_score      SMALLINT    NOT NULL CHECK (opponent_score BETWEEN 0 AND 5),
  rounds              JSONB       NOT NULL,
  player_elo_before   INTEGER     NOT NULL,
  opponent_elo_before INTEGER     NOT NULL,
  player_elo_after    INTEGER     NOT NULL,
  opponent_elo_after  INTEGER     NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_battle_log_player_id   ON battle_log(player_id);
CREATE INDEX idx_battle_log_opponent_id ON battle_log(opponent_id);
CREATE INDEX idx_battle_log_created     ON battle_log(created_at DESC);
CREATE INDEX idx_battle_log_winner_id   ON battle_log(winner_id);

ALTER TABLE battle_log ENABLE ROW LEVEL SECURITY;

-- Players can see their own battles
CREATE POLICY "battle_select_own" ON battle_log FOR SELECT
  USING (auth.uid() = player_id OR auth.uid() = opponent_id);

-- Service role inserts (edge function writes via service key)
CREATE POLICY "battle_service_insert" ON battle_log
  FOR INSERT WITH CHECK (auth.role() = 'service_role');
