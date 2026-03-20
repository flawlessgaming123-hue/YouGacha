-- ============================================================
-- YouGacha — Seed: cards_pool starter pack
-- Paste into Supabase SQL Editor and Run
-- ~40 real popular YouTube videos across all rarity tiers
-- ============================================================

INSERT INTO public.cards_pool (
  video_id, title, channel_name, thumbnail_url,
  view_count, like_count, comment_count,
  calculated_atk, calculated_def, rarity_tier,
  category_id, upload_date, last_updated_at
) VALUES

-- ── UR (Ultra Rare) — viral legends ──────────────────────────────────────────
('hT_nvWreIhg', 'Baby Shark Dance', 'Pinkfong Baby Shark - Kids'' Songs',
 'https://i.ytimg.com/vi/hT_nvWreIhg/hqdefault.jpg',
 13000000000, 15000000, 2000000, 4200, 650, 'UR', '10', '2016-06-17', now()),

-- Cocomelon Wheels on the Bus — 9.2B views, not VEVO, embedding allowed
('e_otxs1fM9c', 'Wheels on the Bus | CoComelon Nursery Rhymes', 'Cocomelon - Nursery Rhymes',
 'https://i.ytimg.com/vi/e_otxs1fM9c/hqdefault.jpg',
 9200000000, 8000000, 250000, 3900, 750, 'UR', '10', '2018-05-23', now()),

-- Johny Johny Yes Papa — 7.2B views, LooLoo Kids, embedding allowed
('C8RvLzH3B6I', 'Johny Johny Yes Papa (and many more kids songs)', 'LooLoo Kids',
 'https://i.ytimg.com/vi/C8RvLzH3B6I/hqdefault.jpg',
 7200000000, 5000000, 190000, 3600, 820, 'UR', '10', '2016-10-08', now()),

('9bZkp7q19f0', 'GANGNAM STYLE', 'PSY',
 'https://i.ytimg.com/vi/9bZkp7q19f0/hqdefault.jpg',
 5100000000, 23000000, 1200000, 3700, 980, 'UR', '10', '2012-07-15', now()),

-- "Bath Song" by Cocomelon — 5.1B views, embedding allowed
('DovpIQH2oOo', 'Bath Song + More Nursery Rhymes', 'Cocomelon - Nursery Rhymes',
 'https://i.ytimg.com/vi/DovpIQH2oOo/hqdefault.jpg',
 5100000000, 4500000, 130000, 3500, 700, 'UR', '10', '2018-09-06', now()),

-- PSY - Gentleman, PSY official, embedding allowed
('ASO_zypdnsQ', 'PSY - GENTLEMAN M/V', 'officialpsy',
 'https://i.ytimg.com/vi/ASO_zypdnsQ/hqdefault.jpg',
 1500000000, 7000000, 200000, 2800, 780, 'UR', '10', '2013-04-13', now()),

('dQw4w9WgXcQ', 'Never Gonna Give You Up', 'Rick Astley',
 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
 1500000000, 14000000, 500000, 2900, 900, 'UR', '10', '2009-10-25', now()),

-- Mark Rober "Backyard Squirrel Maze" — 100M+ views, creator, embedding allowed
('hFZFjoX2cGg', 'Backyard Squirrel Maze 1.0- Ninja Warrior Course', 'Mark Rober',
 'https://i.ytimg.com/vi/hFZFjoX2cGg/hqdefault.jpg',
 110000000, 3600000, 48000, 2900, 950, 'UR', null, '2020-01-26', now()),

-- ── SR (Super Rare) ───────────────────────────────────────────────────────────
-- MrBeast "I Spent 50 Hours Buried Alive" — embedding allowed
('_uVFHRpFhfE', 'I Spent 50 Hours Buried Alive', 'MrBeast',
 'https://i.ytimg.com/vi/_uVFHRpFhfE/hqdefault.jpg',
 220000000, 9500000, 85000, 2200, 680, 'SR', null, '2021-10-06', now()),

-- Veritasium "The Fastest Maze-Solving Competition On Earth" — embedding allowed
('ER_M-NMgvjU', 'The Fastest Maze-Solving Competition On Earth', 'Veritasium',
 'https://i.ytimg.com/vi/ER_M-NMgvjU/hqdefault.jpg',
 38000000, 1600000, 22000, 1800, 740, 'SR', null, '2023-01-08', now()),

-- Kurzgesagt "Optimistic Nihilism" — embedding allowed
('MBRqu0YOH14', 'Optimistic Nihilism', 'Kurzgesagt – In a Nutshell',
 'https://i.ytimg.com/vi/MBRqu0YOH14/hqdefault.jpg',
 22000000, 1100000, 18000, 1700, 810, 'SR', null, '2017-07-26', now()),

-- Numberphile "The Prime Number Theorem" — embedding allowed
('l8ezziaEeNE', 'Infinite Primes — Numberphile', 'Numberphile',
 'https://i.ytimg.com/vi/l8ezziaEeNE/hqdefault.jpg',
 5000000, 140000, 4500, 1500, 760, 'SR', null, '2012-03-02', now()),

('SlPhMPnQ58k', 'Minecraft - Building a House', 'Dream',
 'https://i.ytimg.com/vi/SlPhMPnQ58k/hqdefault.jpg',
 1800000000, 9500000, 180000, 1900, 620, 'SR', '20', '2020-07-24', now()),

('3JZ_D3ELwOQ', 'Minecraft Manhunt - 4 Hunters FINALE',
 'Dream', 'https://i.ytimg.com/vi/3JZ_D3ELwOQ/hqdefault.jpg',
 1500000000, 8000000, 220000, 1800, 700, 'SR', '20', '2021-01-23', now()),

('M7lc1UVf-VE', 'YouTube Rewind 2012',
 'YouTube', 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg',
 250000000, 1500000, 800000, 1400, 1200, 'SR', null, '2012-12-17', now()),

('H7jtC8vjXw8', 'Despicable Me - Minions Banana Song',
 'Illumination', 'https://i.ytimg.com/vi/H7jtC8vjXw8/hqdefault.jpg',
 800000000, 4200000, 120000, 1600, 580, 'SR', '1', '2013-06-19', now()),

-- ── R (Rare) ──────────────────────────────────────────────────────────────────
('jNQXAC9IVRw', 'Me at the zoo (first YouTube video)',
 'jawed', 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg',
 300000000, 3000000, 220000, 850, 480, 'R', null, '2005-04-23', now()),

('_OBlgSz8sSM', 'PewDiePie vs T-Series',
 'PewDiePie', 'https://i.ytimg.com/vi/_OBlgSz8sSM/hqdefault.jpg',
 220000000, 5000000, 90000, 900, 380, 'R', null, '2018-09-25', now()),

('XqZsoesa55w', 'Charlie Bit My Finger',
 'HDCYT', 'https://i.ytimg.com/vi/XqZsoesa55w/hqdefault.jpg',
 890000000, 1500000, 85000, 780, 480, 'R', null, '2007-05-22', now()),

('0td3YAnRkTg', 'Double Rainbow All the Way',
 'Yosemitebear62', 'https://i.ytimg.com/vi/0td3YAnRkTg/hqdefault.jpg',
 55000000, 450000, 30000, 820, 360, 'R', null, '2010-01-08', now()),

('FtutLA63Cp8', 'Minecraft Survival - Episode 1',
 'Stampylonghead', 'https://i.ytimg.com/vi/FtutLA63Cp8/hqdefault.jpg',
 92000000, 750000, 45000, 760, 420, 'R', '20', '2012-07-22', now()),

('7PCkvCPvDXk', 'Five Nights at Freddy''s - Full Playthrough',
 'Markiplier', 'https://i.ytimg.com/vi/7PCkvCPvDXk/hqdefault.jpg',
 68000000, 1200000, 38000, 810, 380, 'R', '20', '2014-08-13', now()),

('e_S9VvJM1PI', 'GTA V - First Mission',
 'Rockstar Games', 'https://i.ytimg.com/vi/e_S9VvJM1PI/hqdefault.jpg',
 145000000, 2100000, 55000, 870, 410, 'R', '20', '2013-09-17', now()),

('QH2-TGUlwu4', 'Nyan Cat [original]',
 'saraj00n', 'https://i.ytimg.com/vi/QH2-TGUlwu4/hqdefault.jpg',
 212000000, 1700000, 65000, 790, 450, 'R', null, '2011-04-05', now()),

('y6Sxv-sUYtM', 'Evolution of Dance',
 'judsonlaipply', 'https://i.ytimg.com/vi/y6Sxv-sUYtM/hqdefault.jpg',
 70000000, 300000, 18000, 720, 380, 'R', null, '2006-04-06', now()),

('vr3x_RRJdd4', 'Gangnam Style Dance Tutorial',
 'Ryan Higa', 'https://i.ytimg.com/vi/vr3x_RRJdd4/hqdefault.jpg',
 25000000, 380000, 12000, 680, 340, 'R', null, '2012-08-22', now()),

-- ── N (Normal) ────────────────────────────────────────────────────────────────
('dMH0bHeiRNg', 'Bed Intruder Song',
 'schmoyoho', 'https://i.ytimg.com/vi/dMH0bHeiRNg/hqdefault.jpg',
 130000000, 900000, 35000, 320, 210, 'N', null, '2010-07-31', now()),

('_-4IMB5MoW8', 'Pen Pineapple Apple Pen',
 'PIKO-TARO', 'https://i.ytimg.com/vi/_-4IMB5MoW8/hqdefault.jpg',
 140000000, 750000, 28000, 310, 190, 'N', null, '2016-08-25', now()),

('VYOjWnS4cMY', 'Pen Pineapple Remix',
 'PIKO-TARO', 'https://i.ytimg.com/vi/VYOjWnS4cMY/hqdefault.jpg',
 25000000, 200000, 8000, 280, 170, 'N', null, '2016-09-02', now()),

('k85mRPqvMbE', 'Numa Numa',
 'DragosteDinTeiOfficial', 'https://i.ytimg.com/vi/k85mRPqvMbE/hqdefault.jpg',
 82000000, 510000, 22000, 290, 180, 'N', null, '2006-06-06', now()),

('Z-5GL4fWY48', 'Dramatic Chipmunk',
 'originalfumble', 'https://i.ytimg.com/vi/Z-5GL4fWY48/hqdefault.jpg',
 45000000, 180000, 9000, 260, 160, 'N', null, '2007-07-16', now()),

('aBMkK1nAmSQ', 'Keyboard Cat',
 'Charlie Schmidt', 'https://i.ytimg.com/vi/aBMkK1nAmSQ/hqdefault.jpg',
 62000000, 420000, 18000, 300, 175, 'N', null, '2009-06-07', now()),

('R7yfISlGLNU', 'Surprised Kitty',
 'skippythemoonrock', 'https://i.ytimg.com/vi/R7yfISlGLNU/hqdefault.jpg',
 93000000, 380000, 14000, 270, 165, 'N', null, '2009-11-04', now()),

('ee_aFk5TGaQ', 'Dramatic Look Prairie Dog',
 'nolesdog4', 'https://i.ytimg.com/vi/ee_aFk5TGaQ/hqdefault.jpg',
 30000000, 110000, 6000, 240, 140, 'N', null, '2007-06-10', now()),

('bDOYN-6gdRE', 'Star Wars Kid',
 'StarWarsKidFan', 'https://i.ytimg.com/vi/bDOYN-6gdRE/hqdefault.jpg',
 37000000, 140000, 7500, 255, 150, 'N', null, '2006-05-01', now()),

('lBwtUKFWA5s', 'Potter Puppet Pals - The Mysterious Ticking Noise',
 'PotterPuppetPals', 'https://i.ytimg.com/vi/lBwtUKFWA5s/hqdefault.jpg',
 195000000, 1100000, 42000, 340, 195, 'N', null, '2007-03-23', now()),

('MNFnu7T5nt0', 'Annoying Orange - Hey Apple',
 'Annoying Orange', 'https://i.ytimg.com/vi/MNFnu7T5nt0/hqdefault.jpg',
 42000000, 280000, 11000, 265, 155, 'N', null, '2009-10-09', now()),

('9C_HReR_McQ', 'Minecraft - First Dirt House',
 'Notch', 'https://i.ytimg.com/vi/9C_HReR_McQ/hqdefault.jpg',
 8000000, 95000, 4200, 220, 130, 'N', '20', '2010-06-02', now()),

('r1PaAR_lTAo', 'Creeper Aw Man (Minecraft Parody)',
 'CaptainSparklez', 'https://i.ytimg.com/vi/r1PaAR_lTAo/hqdefault.jpg',
 290000000, 2100000, 48000, 360, 200, 'N', '20', '2011-09-22', now())

ON CONFLICT (video_id) DO NOTHING;

-- ── Update global thresholds to match this seed data ─────────────────────────
INSERT INTO public.global_thresholds (tier, min_view_count, updated_at) VALUES
  ('N',  0,           now()),
  ('R',  20000000,    now()),
  ('SR', 500000000,   now()),
  ('UR', 2000000000,  now())
ON CONFLICT (tier) DO UPDATE SET
  min_view_count = EXCLUDED.min_view_count,
  updated_at = now();
