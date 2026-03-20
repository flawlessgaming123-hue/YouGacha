/**
 * YouGacha — Cold-Start Seed Script
 *
 * Populates cards_pool with diverse YouTube videos.
 *
 * Usage:
 *   npx ts-node -P scripts/tsconfig.json scripts/seed-cards-pool.ts
 *
 * Required env vars (copy .env.example → .env and fill in):
 *   YOUTUBE_API_KEY           — YouTube Data API v3 key
 *   EXPO_PUBLIC_SUPABASE_URL  — your Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY — service role key (bypasses RLS)
 *
 * Optional:
 *   TARGET_COUNT  — target number of videos to seed (default: 5000)
 *   DELAY_MS      — ms delay between YouTube API calls (default: 250)
 *
 * Quota note: YouTube search costs 100 units/call; free tier = 10,000/day.
 * ~95 searches = ~4,750 videos per run. Script is fully idempotent
 * (upserts on video_id). Run twice on separate days to reach 10,000.
 */

import 'dotenv/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getRarityTier, calculateStats, isBotSuspected } from '../src/lib/card-stats';

// ─── Config ──────────────────────────────────────────────────────────────────

const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY ?? '';
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const TARGET_COUNT = parseInt(process.env.TARGET_COUNT ?? '5000', 10);
const DELAY_MS = parseInt(process.env.DELAY_MS ?? '250', 10);
const BATCH_SIZE = 50;

// ─── Search Terms (200+, diverse categories) ─────────────────────────────────

const SEARCH_TERMS: string[] = [
  // Gaming
  'minecraft gameplay', 'fortnite highlights', 'speedrun world record', 'pokemon battle',
  'zelda walkthrough', 'mario odyssey', 'call of duty warzone', 'gta v missions',
  'roblox funny moments', 'among us gameplay', 'valorant clips', 'apex legends ranked',
  'elden ring bosses', 'dark souls', 'cyberpunk 2077', 'halo infinite',
  'league of legends', 'dota 2', 'overwatch competitive', 'chess grandmaster',
  // Music
  'hip hop 2024', 'pop music hits', 'indie rock', 'jazz piano', 'classical orchestra',
  'lofi hip hop', 'rap freestyle', 'kpop dance', 'electronic music mix', 'r&b soul',
  'country music', 'heavy metal', 'punk rock', 'reggae vibes', 'blues guitar',
  'music video 2024', 'live concert', 'beatbox champion', 'a cappella group', 'folk music',
  'drum solo', 'guitar solo', 'piano cover', 'violin performance', 'street music',
  // Education
  'science explained', 'history documentary', 'math tutorial', 'coding for beginners',
  'python programming', 'javascript tutorial', 'machine learning explained', 'biology lecture',
  'chemistry experiment', 'physics problem', 'language learning tips', 'philosophy lecture',
  'economics explained', 'law explained', 'psychology facts', 'astronomy documentary',
  'diy electronics', 'how engines work', 'architecture explained', 'engineering marvel',
  // Entertainment & Comedy
  'stand up comedy', 'sketch comedy', 'funny fails compilation', 'prank gone wrong',
  'try not to laugh', 'meme review', 'reaction video', 'roast battle', 'improv comedy',
  'movie explained', 'film analysis', 'tv show recap', 'anime review', 'cartoon analysis',
  // Sports
  'football highlights 2024', 'basketball dunk compilation', 'soccer skills',
  'baseball home run', 'tennis rally', 'golf hole in one', 'cricket century',
  'boxing knockout', 'mma fight', 'swimming world record', 'marathon race',
  'cycling tour', 'skateboarding tricks', 'snowboarding freeride', 'surfing big wave',
  'gymnastics floor routine', 'wrestling match', 'track and field', 'archery competition',
  'parkour freerun',
  // Food & Cooking
  'gordon ramsay cooking', 'baking bread', 'sushi making', 'bbq ribs recipe',
  'street food tour', 'ramen recipe', 'pizza from scratch', 'cake decorating',
  'knife skills tutorial', 'fermentation guide', 'molecular gastronomy', 'food challenge',
  // Travel & Adventure
  'travel japan', 'explore europe', 'backpacking southeast asia', 'safari africa',
  'iceland road trip', 'new york city tour', 'paris walking tour', 'desert hiking',
  'mountain climbing', 'cave exploration', 'scuba diving reef', 'solo travel tips',
  // Tech & Science
  'artificial intelligence 2024', 'space exploration nasa', 'electric vehicles',
  'robotics engineering', 'quantum computing', 'renewable energy', 'tech review 2024',
  'smartphone comparison', 'laptop benchmark', 'gpu benchmark', '3d printing project',
  'drone footage', 'vr gaming', 'cybersecurity explained', 'blockchain technology',
  // Lifestyle & Wellness
  'morning routine', 'yoga for beginners', 'meditation guided', 'fitness workout',
  'home workout no equipment', 'diet and nutrition', 'mental health tips',
  'minimalist lifestyle', 'productivity tips', 'journaling habit',
  // Art & Creativity
  'oil painting tutorial', 'digital art speedpaint', 'sculpture timelapse',
  'calligraphy beginner', 'origami complex', 'street art documentary',
  'animation process', 'graphic design tips', 'photography composition',
  'film making tutorial',
  // Kids & Family
  'nursery rhymes', 'kids science experiment', 'lego build', 'toy unboxing',
  'children story read aloud', 'animal facts for kids',
  // Nature & Animals
  'wildlife documentary', 'deep sea creatures', 'bird watching', 'dog training tips',
  'cat compilation', 'ocean exploration', 'rainforest sounds', 'northern lights',
  // Vintage & Retro
  '80s music hits', '90s nostalgia', 'retro gaming', 'vintage car restoration',
  'classic film review', 'old school hip hop', 'throwback commercials',
  // Business & Finance
  'stock market explained', 'cryptocurrency bitcoin', 'startup story',
  'entrepreneurship advice', 'real estate investing', 'personal finance tips',
  // Misc high-volume
  'best of 2024', 'viral video', 'world record attempt', 'unboxing surprise',
  'satisfying video', 'asmr relaxing', 'timelapse city', 'behind the scenes',
  'interview celebrity', 'press conference',
];

// ─── Types ───────────────────────────────────────────────────────────────────

interface YouTubeSearchItem {
  id: { videoId: string };
}

interface YouTubeVideoStats {
  id: string;
  snippet: {
    title: string;
    channelTitle: string;
    categoryId: string;
    publishedAt: string;
    thumbnails: { high?: { url: string }; medium?: { url: string }; default?: { url: string } };
  };
  statistics: {
    viewCount?: string;
    likeCount?: string;
    commentCount?: string;
  };
}

interface CardPoolRow {
  video_id: string;
  title: string;
  channel_name: string;
  thumbnail_url: string;
  view_count: number;
  like_count: number;
  comment_count: number;
  calculated_atk: number;
  calculated_def: number;
  rarity_tier: string;
  category_id: string | null;
  upload_date: string | null;
}

// ─── YouTube API helpers ──────────────────────────────────────────────────────

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function searchVideos(
  query: string,
): Promise<YouTubeSearchItem[]> {
  const params = new URLSearchParams({
    part: 'id',
    q: query,
    type: 'video',
    maxResults: '50',
    key: YOUTUBE_API_KEY,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
  if (!res.ok) throw new Error(`Search failed (${res.status}): ${await res.text()}`);
  const data = await res.json() as { items?: YouTubeSearchItem[] };
  return data.items ?? [];
}

async function fetchVideoStats(videoIds: string[]): Promise<YouTubeVideoStats[]> {
  if (videoIds.length === 0) return [];
  const params = new URLSearchParams({
    part: 'snippet,statistics',
    id: videoIds.join(','),
    key: YOUTUBE_API_KEY,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
  if (!res.ok) throw new Error(`Videos fetch failed (${res.status}): ${await res.text()}`);
  const data = await res.json() as { items?: YouTubeVideoStats[] };
  return data.items ?? [];
}

// ─── Supabase helpers ─────────────────────────────────────────────────────────

async function getThresholds(
  db: SupabaseClient,
): Promise<{ N: number; R: number; SR: number; UR: number }> {
  const { data, error } = await db.from('global_thresholds').select('tier, min_view_count');
  if (error) throw new Error(`Failed to fetch thresholds: ${error.message}`);
  const map: Record<string, number> = {};
  for (const row of data ?? []) map[row.tier as string] = row.min_view_count as number;
  return { N: map['N'] ?? 0, R: map['R'] ?? 10_000, SR: map['SR'] ?? 500_000, UR: map['UR'] ?? 5_000_000 };
}

async function upsertBatch(db: SupabaseClient, rows: CardPoolRow[]): Promise<number> {
  const { error } = await db
    .from('cards_pool')
    .upsert(rows, { onConflict: 'video_id', ignoreDuplicates: false });
  if (error) throw new Error(`Upsert failed: ${error.message}`);
  return rows.length;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  if (!YOUTUBE_API_KEY || !SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    throw new Error(
      'Missing env vars. Ensure YOUTUBE_API_KEY, EXPO_PUBLIC_SUPABASE_URL, ' +
        'and SUPABASE_SERVICE_ROLE_KEY are set in your .env file.',
    );
  }

  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  console.log(`\n🎴 YouGacha Seed Script`);
  console.log(`Target: ${TARGET_COUNT} videos | Delay: ${DELAY_MS}ms between API calls\n`);

  const thresholds = await getThresholds(db);
  console.log(`📊 Rarity thresholds: N<${thresholds.R} R<${thresholds.SR} SR<${thresholds.UR} UR≥${thresholds.UR}\n`);

  const seenVideoIds = new Set<string>();
  const pendingRows: CardPoolRow[] = [];
  let totalInserted = 0;
  let totalSkipped = 0;
  let termIndex = 0;

  const shuffledTerms = [...SEARCH_TERMS].sort(() => Math.random() - 0.5);

  while (totalInserted + pendingRows.length < TARGET_COUNT && termIndex < shuffledTerms.length) {
    const term = shuffledTerms[termIndex++] as string;

    process.stdout.write(`  🔍 "${term}" ... `);

    let searchItems: YouTubeSearchItem[];
    try {
      searchItems = await searchVideos(term);
    } catch (err) {
      console.warn(`SKIP (search error): ${err}`);
      await sleep(DELAY_MS * 2);
      continue;
    }

    const newIds = searchItems
      .map((i) => i.id.videoId)
      .filter((id) => id && !seenVideoIds.has(id));

    newIds.forEach((id) => seenVideoIds.add(id));

    if (newIds.length === 0) {
      console.log(`0 new`);
      await sleep(DELAY_MS);
      continue;
    }

    let statItems: YouTubeVideoStats[];
    try {
      statItems = await fetchVideoStats(newIds);
    } catch (err) {
      console.warn(`SKIP (stats error): ${err}`);
      await sleep(DELAY_MS * 2);
      continue;
    }

    let batchNew = 0;
    for (const video of statItems) {
      const viewCount = parseInt(video.statistics.viewCount ?? '0', 10);
      const likeCount = parseInt(video.statistics.likeCount ?? '0', 10);
      const commentCount = parseInt(video.statistics.commentCount ?? '0', 10);

      if (isBotSuspected(viewCount, likeCount, commentCount)) {
        totalSkipped++;
        continue;
      }

      const rarity = getRarityTier(viewCount, thresholds);
      const { atk, def } = calculateStats(video.id, viewCount, likeCount, commentCount, rarity);
      const t = video.snippet.thumbnails;
      const thumbnail = t.high?.url ?? t.medium?.url ?? t.default?.url ?? '';

      pendingRows.push({
        video_id: video.id,
        title: video.snippet.title.slice(0, 255),
        channel_name: video.snippet.channelTitle.slice(0, 100),
        thumbnail_url: thumbnail,
        view_count: viewCount,
        like_count: likeCount,
        comment_count: commentCount,
        calculated_atk: atk,
        calculated_def: def,
        rarity_tier: rarity,
        category_id: video.snippet.categoryId ?? null,
        upload_date: video.snippet.publishedAt ?? null,
      });
      batchNew++;
    }

    console.log(`+${batchNew} videos (${totalSkipped} flagged as bots so far)`);

    while (pendingRows.length >= BATCH_SIZE) {
      const batch = pendingRows.splice(0, BATCH_SIZE);
      totalInserted += await upsertBatch(db, batch);
      process.stdout.write(`  💾 Inserted ${totalInserted} total\r`);
    }

    await sleep(DELAY_MS);
    if (totalInserted >= TARGET_COUNT) break;
  }

  // Flush remainder
  for (let i = 0; i < pendingRows.length; i += BATCH_SIZE) {
    totalInserted += await upsertBatch(db, pendingRows.slice(i, i + BATCH_SIZE));
  }

  console.log(`\n\n✅ Done!`);
  console.log(`   Inserted / updated : ${totalInserted}`);
  console.log(`   Bot-flagged skipped : ${totalSkipped}`);
  console.log(`   Search terms used   : ${termIndex} / ${SEARCH_TERMS.length}`);
  console.log(`\nRun again to continue seeding (script is idempotent).\n`);
}

main().catch((err) => {
  console.error('\n❌ Seed script failed:', err);
  process.exit(1);
});
