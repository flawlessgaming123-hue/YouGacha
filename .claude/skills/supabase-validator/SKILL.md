---
name: supabase-validator
description: Validate Supabase Edge Functions and schema against the YouGacha spec. Use when building or reviewing mintCard, pullPack, appraiseCard, handleBattle, or any schema migration.
allowed-tools: Read, Grep, Glob, Bash, Edit, Write
---

# Supabase Validator

You are validating that YouGacha's Supabase backend matches the spec exactly.

## Steps

1. **Read the relevant Edge Function** from `supabase/functions/<name>/index.ts`.
   Also read the schema at `supabase/migrations/`.

2. **For mintCard** — validate:
   - YouTube URL is parsed to extract `video_id` correctly (handles all URL formats: youtu.be, watch?v=, shorts/)
   - YouTube Data API v3 called for `snippet` + `statistics` parts
   - Bot detection: REJECT if `viewCount > 100000 AND commentCount === 0`
   - Bot detection: REJECT if `likeCount < 10`
   - Upsert into `cards_pool` on conflict `video_id`
   - First minter gets `is_first_edition = true` in `user_collection`
   - `discovery_tickets` decremented atomically
   - API key sourced from `Deno.env.get('YOUTUBE_API_KEY')` — never hardcoded

3. **For pullPack** — validate:
   - `daily_packs > 0` checked before any DB writes
   - `daily_packs` decremented atomically (not a race condition)
   - RNG uses crypto-grade randomness (not `Math.random()`)
   - Banner probabilities match spec: N=50%, R=30%, SR=15%, UR=4%, LM=1%
   - Cards sorted rarity ascending (rarest at index 9)
   - Exactly 10 cards returned

4. **For appraiseCard** — validate:
   - Ownership verified: `collection_id` belongs to `user_id`
   - Cost deducted atomically before API call
   - YouTube 404/403/private → `rarity_tier = 'LM'` in `cards_pool`
   - Global cascade: update `cards_pool` (not just the individual card)
   - `last_updated_at` timestamp updated on `cards_pool`

5. **For handleBattle** — validate:
   - All win condition logic is server-side (client cannot influence outcome)
   - Win conditions: Category Jitsu, Time Machine, Viral Race, Ratio Check
   - Foil +10% bonus applied during stat comparisons
   - Elo update formula: standard Elo (K=32 suggested)
   - No single win condition can appear more than 3 times in one match (fairness)

6. **For schema** — validate:
   - All 6 tables present with correct columns and types
   - `marketplace_listings` has a `FOR UPDATE` locking RPC function
   - RLS enabled on all tables
   - `global_thresholds` has exactly 4 rows (N, R, SR, UR cutoffs)
   - Proper foreign key constraints between `user_collection` and `cards_pool`

7. **Output a validation report**:
   - Table of each function/schema element: PASS or FAIL
   - For FAILs: exact spec requirement vs current implementation
   - Minimal fix recommendation

## Important

- Never change code without explicit user instruction — this skill only validates and reports
- YouTube API key must NEVER appear in client-side code — flag immediately if found
