-- ============================================================
-- 008_elements.sql — Card-Jitsu element system
--
-- Adds `element` column to cards_pool.
-- Elements drive the Card-Jitsu battle triangle:
--   FLAME (Gaming)  beats  FROST (Education)
--   FROST (Education) beats FLOW (Music/Entertainment)
--   FLOW  (Music/Ent)  beats  FLAME (Gaming)
--   VIRAL (uncategorised) loses to all three; VIRAL vs VIRAL → BST decides
-- ============================================================

ALTER TABLE public.cards_pool
  ADD COLUMN IF NOT EXISTS element TEXT NOT NULL DEFAULT 'VIRAL'
  CONSTRAINT cards_pool_element_check CHECK (element IN ('FLAME', 'FROST', 'FLOW', 'VIRAL'));

-- Back-fill from YouTube category_id
-- 20              = Gaming                    → FLAME
-- 27, 28, 26      = Education / Science / How-to → FROST
-- 10, 24, 1, 2    = Music / Entertainment / Film → FLOW
-- null / anything else                        → VIRAL
UPDATE public.cards_pool SET element =
  CASE
    WHEN category_id = '20'                   THEN 'FLAME'
    WHEN category_id IN ('27', '28', '26')    THEN 'FROST'
    WHEN category_id IN ('10', '24', '1', '2') THEN 'FLOW'
    ELSE 'VIRAL'
  END;

-- Expose element through the existing random-card RPC result
-- (no RPC change needed — SELECT * already returns all columns)

COMMENT ON COLUMN public.cards_pool.element IS
  'Card-Jitsu battle element: FLAME | FROST | FLOW | VIRAL';
