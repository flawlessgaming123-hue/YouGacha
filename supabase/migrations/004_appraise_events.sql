-- ============================================================
-- YouGacha — Appraisal Events Log
-- Migration: 004_appraise_events.sql
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- appraisal_events
--
-- Immutable audit log of every appraisal. Used for:
--   - Displaying appraisal history on the card detail screen
--   - Anti-abuse monitoring (repeated appraisals to bomb rivals)
--   - Future: appraisal leaderboard / achievements
-- ────────────────────────────────────────────────────────────
CREATE TABLE appraisal_events (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id        TEXT        NOT NULL REFERENCES cards_pool(video_id),
  old_rarity      TEXT        NOT NULL,
  new_rarity      TEXT        NOT NULL,
  old_view_count  BIGINT      NOT NULL,
  new_view_count  BIGINT      NOT NULL,
  old_atk         INTEGER     NOT NULL,
  new_atk         INTEGER     NOT NULL,
  old_def         INTEGER     NOT NULL,
  new_def         INTEGER     NOT NULL,
  coins_spent     INTEGER     NOT NULL,
  was_lost_media  BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_appraisal_events_user_id  ON appraisal_events(user_id);
CREATE INDEX idx_appraisal_events_video_id ON appraisal_events(video_id);
CREATE INDEX idx_appraisal_events_created  ON appraisal_events(created_at DESC);

ALTER TABLE appraisal_events ENABLE ROW LEVEL SECURITY;

-- Anyone can read appraisal history (public transparency of market moves)
CREATE POLICY "appraisal_select_all" ON appraisal_events FOR SELECT USING (true);
-- Only service role can insert (edge function writes via service key)
CREATE POLICY "appraisal_service_insert" ON appraisal_events
  FOR INSERT WITH CHECK (auth.role() = 'service_role');
