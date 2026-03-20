# YouGacha — Project Rules

These rules are loaded into every Claude Code session automatically.
Ralph iterations, skills, and agent teams all inherit them.

## Project Overview

YouGacha is a cross-platform mobile app (iOS/Android) built with React Native + Expo where
users collect random YouTube videos as trading cards. Card rarities and stats evolve based on
real-world YouTube view counts. Features a live marketplace, P2P trading, and PvP "Algorithm Clash".

**Reference:** https://wikigacha.com — the core gameplay loop, pack-opening UX, and animations
are a direct port of this site, replacing Wikipedia articles with YouTube videos.

## Tech Stack

- **Frontend:** React Native + Expo (Managed Workflow), TypeScript, Expo Router
- **Animations:** react-native-reanimated, moti, expo-haptics, expo-av
- **Backend:** Supabase (PostgreSQL, Edge Functions, Auth, Cron Jobs)
- **State:** Zustand (UI state), React Query / TanStack Query (server state)

## Architecture

```
YouTube Data API v3
        │ (server-side only — key lives in Supabase secrets)
        ▼
Supabase Edge Functions
  ├── mintCard        — validate URL + bot detection, add to cards_pool
  ├── pullPack        — RNG gacha, returns N cards based on banner
  ├── appraiseCard    — re-mint: fetch live YT data, update cards_pool, cascade to owners
  └── handleBattle    — server-side Algorithm Clash PvP logic
        │
        ▼
PostgreSQL (Supabase)
  ├── users               — id, username, elo_rating, daily_packs, discovery_tickets, coins
  ├── cards_pool          — video_id (PK), title, thumbnail_url, view_count,
  │                         calculated_atk, calculated_def, rarity_tier,
  │                         last_updated_at, category_id, upload_date
  ├── user_collection     — id, user_id, video_id, acquired_at, is_first_edition, is_foil
  ├── marketplace_listings — id, seller_id, collection_id, price_in_coins, created_at
  ├── p2p_trades          — active direct trade offers between two users
  └── global_thresholds   — view-count cutoffs for N/R/SR/UR tiers (percentile-based)
        │
        ▼
Expo App (React Native)
  ├── app/(tabs)/index      — Gacha Hub (banners + pack opening)
  ├── app/(tabs)/collection — Collection grid
  ├── app/(tabs)/market     — Global Marketplace + P2P Trade Hub
  ├── app/(tabs)/battle     — Algorithm Clash PvP queue
  ├── app/(tabs)/discover   — Discovery tab (mint new videos)
  └── app/pack-opening      — Pack opening sequence (full screen)
```

## Rarity Tiers (Relative, Anti-Inflation)

Percentiles recalculate weekly via Cron against the *entire* cards_pool view_count distribution:

| Tier | Percentile | BST Range | Analogy |
|------|-----------|-----------|---------|
| N (Normal) | Bottom 50% | 100–500 | Penny Stocks |
| R (Rare) | 51st–85th | 501–1200 | |
| SR (Super Rare) | 86th–98th | 1201–2500 | |
| UR (Ultra Rare) | Top 2% | 2501–5000 | Blue Chips |
| LM (Lost Media) | 404 on appraise | Wildcard | Glitched visual |

ATK/DEF split: high likeCount/views ratio → skews ATK; high commentCount → skews DEF.
PRNG seeded by video_id string — stats are deterministic per video.

## Workflow

When working on prd.json stories, follow this order:

1. Read prd.json and pick the first story where `passes` is `false`
2. Implement the story (code, tests, docs as needed)
3. Run tests — the story only passes if tests pass
4. Update prd.json: set `status` to `"done"` and `passes` to `true`
5. Commit with message format: `feat(US-XXX): short description`
6. Move to the next story

## Skills Available

- `/card-economy` — validate rarity tier calculations, BST formulas, and ATK/DEF splits against spec
- `/supabase-validator` — check Edge Function logic and schema against YouGacha spec

Claude will auto-invoke these when relevant based on their descriptions.

## Hard Rules (never violate)

- NEVER commit `.env`, API keys, or secrets — the PreToolUse hook will block this
- NEVER call the YouTube Data API v3 from the client — server/Edge Function only
- NEVER execute real payments without explicit human approval in chat
- NEVER skip row-level locking (`SELECT ... FOR UPDATE`) on marketplace purchase transactions
- Always run tests before marking a story as done
- Keep each commit focused on one story

## Code Standards

- TypeScript strict mode (`"strict": true`) on all files
- Screens in `src/app/` (Expo Router file-based routing)
- Components in `src/components/`, hooks in `src/hooks/`, stores in `src/stores/`
- Supabase Edge Functions in `supabase/functions/`
- Tests in `__tests__/` using Jest + React Native Testing Library
- Format with prettier, lint with eslint (expo preset)
- Async/await throughout — no raw Promise chains
- All prices/coins stored as integers (no floats for currency)
