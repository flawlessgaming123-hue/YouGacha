---
name: card-economy
description: Validate that YouGacha card economy mechanics are correctly implemented. Use when working on rarity tiers, BST/ATK/DEF stat formulas, global_thresholds, appraisal logic, or the Forge system.
allowed-tools: Read, Grep, Glob, Bash, Edit, Write
---

# Card Economy Validator

You are validating that YouGacha's economy mechanics match the spec exactly.

## Steps

1. **Read the relevant source files** — locate the stat calculation code (Edge Functions or
   shared lib). Look in `supabase/functions/`, `src/lib/`, and any shared `utils/`.

2. **Validate BST formula** against spec:
   - PRNG must be seeded by `video_id` string (deterministic — same video_id always = same stats)
   - BST ranges: N=100–500, R=501–1200, SR=1201–2500, UR=2501–5000, LM=wildcard
   - Confirm the seeded PRNG distributes evenly within each range

3. **Validate ATK/DEF split** against spec:
   - `likeCount / viewCount` ratio → higher = more ATK-heavy
   - `commentCount` (absolute) → higher = more DEF-heavy
   - Split must be calculated as a ratio, not absolute values

4. **Validate rarity tier assignment** against `global_thresholds`:
   - N: view_count < p50 threshold
   - R: p50 ≤ view_count < p85 threshold
   - SR: p85 ≤ view_count < p98 threshold
   - UR: view_count ≥ p98 threshold
   - LM: rarity_tier = 'LM' only when YouTube API returns 404/private

5. **Validate the Forge rules**:
   - Exactly 5 standard (non-foil) copies required — no more, no fewer to trigger
   - Result is 1 foil copy: `is_foil = true`, stats = original * 1.10 (10% boost)
   - Foil cards cannot be forged again (check for `is_foil = true` guard)
   - 4 copies deleted, 1 updated to foil — confirm this is atomic (single transaction)

6. **Check economy sinks** (ways coins leave the system):
   - Marketplace purchases transfer coins between users (not creation/destruction) ✓
   - Appraisal costs coins (destruction) ✓
   - Burning cards creates coins (creation) — confirm burn rate is balanced

7. **Output a validation report**:
   - List each mechanic checked: PASS or FAIL
   - For any FAIL: quote the spec requirement and the current code deviation
   - Suggest the minimal fix needed

## Important

- Never change code without explicit user instruction — this skill only validates and reports
- Reference CLAUDE.md rarity table as the source of truth
