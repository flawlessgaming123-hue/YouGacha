-- ============================================================
-- YouGacha — Daily Missions
-- Migration: 007_daily_missions.sql
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- mission_definitions — static catalog of all missions
-- ────────────────────────────────────────────────────────────
CREATE TABLE mission_definitions (
  id          TEXT        PRIMARY KEY,  -- e.g. 'open_pack', 'burn_cards', 'win_pvp'
  tier        SMALLINT    NOT NULL CHECK (tier BETWEEN 1 AND 3),
  description TEXT        NOT NULL,
  reward_type TEXT        NOT NULL,    -- 'coins', 'daily_packs', 'discovery_tickets'
  reward_qty  INTEGER     NOT NULL
);

INSERT INTO mission_definitions (id, tier, description, reward_type, reward_qty) VALUES
  ('open_pack',   1, 'Open 1 Pack',        'coins',              2),
  ('burn_cards',  2, 'Burn 3 Cards',        'daily_packs',        1),
  ('win_pvp',     3, 'Win 1 PvP Match',     'discovery_tickets',  1);

-- ────────────────────────────────────────────────────────────
-- daily_missions — per-user completion tracking
-- ────────────────────────────────────────────────────────────
CREATE TABLE daily_missions (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_id   TEXT        NOT NULL REFERENCES mission_definitions(id),
  mission_date DATE        NOT NULL DEFAULT CURRENT_DATE,
  completed_at TIMESTAMPTZ,
  reward_claimed BOOLEAN   NOT NULL DEFAULT FALSE,
  UNIQUE (user_id, mission_id, mission_date)  -- one entry per user per mission per day
);

CREATE INDEX idx_daily_missions_user_date ON daily_missions(user_id, mission_date);

ALTER TABLE daily_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE mission_definitions ENABLE ROW LEVEL SECURITY;

-- Users can read all mission definitions
CREATE POLICY "mission_defs_select_all" ON mission_definitions FOR SELECT USING (true);

-- Users can read/update their own daily missions
CREATE POLICY "daily_missions_select_own" ON daily_missions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "daily_missions_service_write" ON daily_missions
  FOR ALL USING (auth.role() = 'service_role');

-- ────────────────────────────────────────────────────────────
-- get_or_create_daily_missions(p_user_id)
--
-- Returns today's mission rows for the user, creating them
-- if they don't exist yet (called on app launch / missions panel open).
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_or_create_daily_missions(p_user_id UUID)
RETURNS TABLE (
  mission_id TEXT,
  tier SMALLINT,
  description TEXT,
  reward_type TEXT,
  reward_qty INTEGER,
  completed_at TIMESTAMPTZ,
  reward_claimed BOOLEAN
)
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  -- Ensure rows exist for today
  INSERT INTO daily_missions (user_id, mission_id, mission_date)
  SELECT p_user_id, md.id, CURRENT_DATE
  FROM mission_definitions md
  ON CONFLICT (user_id, mission_id, mission_date) DO NOTHING;

  -- Return today's status
  RETURN QUERY
  SELECT
    md.id,
    md.tier,
    md.description,
    md.reward_type,
    md.reward_qty,
    dm.completed_at,
    dm.reward_claimed
  FROM mission_definitions md
  JOIN daily_missions dm ON dm.mission_id = md.id
    AND dm.user_id = p_user_id
    AND dm.mission_date = CURRENT_DATE
  ORDER BY md.tier;
END;
$$;

GRANT EXECUTE ON FUNCTION get_or_create_daily_missions(UUID) TO authenticated, service_role;
