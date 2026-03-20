/**
 * TradingCard — Professional YouTube-themed trading card component.
 * Shows thumbnail, rarity art, all metadata, ATK/DEF stats.
 * Used in pack-opening, collection, and card detail views.
 */
import { View, Text, Image, StyleSheet, Dimensions } from 'react-native';

const { width: SW } = Dimensions.get('window');
export const CARD_W = Math.min(SW * 0.78, 360);
export const CARD_H = CARD_W * 1.48;

// ── Rarity config ─────────────────────────────────────────────────────────────
export const RARITY_CONFIG: Record<string, {
  label: string; color: string; bg: string;
  border: string; headerBg: string; awardLabel: string; awardColor: string;
}> = {
  N: {
    label: 'NORMAL',      color: '#9ca3af', bg: '#111318',
    border: '#374151',    headerBg: '#1f2937',
    awardLabel: 'Play',   awardColor: '#9ca3af',
  },
  R: {
    label: 'RARE',        color: '#60a5fa', bg: '#0d1628',
    border: '#1d4ed8',    headerBg: '#1e3a5f',
    awardLabel: 'Silver', awardColor: '#cbd5e1',
  },
  SR: {
    label: 'SUPER RARE',  color: '#c084fc', bg: '#150d26',
    border: '#7c3aed',    headerBg: '#2d1b4e',
    awardLabel: 'Gold',   awardColor: '#fbbf24',
  },
  UR: {
    label: 'ULTRA RARE',  color: '#fbbf24', bg: '#1a1200',
    border: '#d97706',    headerBg: '#3d2800',
    awardLabel: 'Diamond',awardColor: '#e0f2fe',
  },
  LM: {
    label: 'LOST MEDIA',  color: '#f87171', bg: '#1a0808',
    border: '#dc2626',    headerBg: '#3d0f0f',
    awardLabel: '404',    awardColor: '#f87171',
  },
};

// ── Award SVG per rarity (data-URI) ──────────────────────────────────────────
function awardSVG(rarity: string): string {
  const c = RARITY_CONFIG[rarity] ?? RARITY_CONFIG['N']!;
  const col = c.awardColor;

  if (rarity === 'N') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60">
    <circle cx="30" cy="30" r="28" fill="#1f2937" stroke="${col}" stroke-width="2"/>
    <polygon points="24,18 24,42 46,30" fill="${col}" opacity="0.9"/>
  </svg>`;

  if (rarity === 'R') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60">
    <polygon points="30,2 57,16 57,44 30,58 3,44 3,16" fill="#1e293b" stroke="${col}" stroke-width="2"/>
    <polygon points="30,2 57,16 57,44 30,58 3,44 3,16" fill="url(#sg)" opacity="0.3"/>
    <defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="white" stop-opacity="0.4"/>
      <stop offset="100%" stop-color="${col}" stop-opacity="0"/>
    </linearGradient></defs>
    <polygon points="24,18 24,42 46,30" fill="${col}"/>
  </svg>`;

  if (rarity === 'SR') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60">
    <defs>
      <linearGradient id="gg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fbbf24"/>
        <stop offset="100%" stop-color="#92400e"/>
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="54" height="54" rx="8" fill="#1a1000" stroke="url(#gg)" stroke-width="2.5"/>
    <rect x="3" y="3" width="54" height="54" rx="8" fill="url(#gg)" opacity="0.12"/>
    <polygon points="24,17 24,43 47,30" fill="url(#gg)"/>
    <circle cx="30" cy="8"  r="3" fill="#fbbf24"/>
    <circle cx="52" cy="30" r="3" fill="#fbbf24"/>
    <circle cx="30" cy="52" r="3" fill="#fbbf24"/>
    <circle cx="8"  cy="30" r="3" fill="#fbbf24"/>
  </svg>`;

  if (rarity === 'UR') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60">
    <defs>
      <linearGradient id="dg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%"   stop-color="#e0f2fe"/>
        <stop offset="50%"  stop-color="#7dd3fc"/>
        <stop offset="100%" stop-color="#0ea5e9"/>
      </linearGradient>
    </defs>
    <!-- Diamond shape -->
    <polygon points="30,2 58,22 30,58 2,22" fill="#0c1a2e" stroke="url(#dg)" stroke-width="2"/>
    <polygon points="30,2 58,22 30,58 2,22" fill="url(#dg)" opacity="0.15"/>
    <!-- Inner facets -->
    <line x1="30" y1="2"  x2="2"  y2="22" stroke="white" stroke-width="0.5" opacity="0.4"/>
    <line x1="30" y1="2"  x2="58" y2="22" stroke="white" stroke-width="0.5" opacity="0.4"/>
    <line x1="2"  y1="22" x2="58" y2="22" stroke="white" stroke-width="0.5" opacity="0.4"/>
    <polygon points="24,18 24,43 47,30" fill="url(#dg)"/>
  </svg>`;

  // LM — glitched/broken
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60">
    <rect x="3" y="3" width="54" height="54" rx="4" fill="#1a0808" stroke="#dc2626" stroke-width="2"/>
    <!-- Glitch lines -->
    <rect x="3"  y="18" width="30" height="4" fill="#dc2626" opacity="0.5"/>
    <rect x="20" y="28" width="37" height="3" fill="#dc2626" opacity="0.4"/>
    <rect x="3"  y="40" width="22" height="3" fill="#dc2626" opacity="0.5"/>
    <!-- Broken play -->
    <polygon points="22,16 22,38 42,27" fill="#dc2626" opacity="0.7"/>
    <rect x="30" y="16" width="14" height="4"  fill="#1a0808" opacity="0.8"/>
    <rect x="22" y="31" width="8"  height="7"  fill="#1a0808" opacity="0.8"/>
    <!-- 404 text -->
    <text x="30" y="54" text-anchor="middle" font-family="monospace" font-size="8" fill="#f87171">404</text>
  </svg>`;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function formatViews(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000)     return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)         return `${(n / 1_000).toFixed(0)}K`;
  return `${n}`;
}

function uploadYear(dateStr?: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).getFullYear().toString();
}

// ── Card component ────────────────────────────────────────────────────────────
interface TradingCardProps {
  videoId: string;
  title: string;
  channelName?: string;
  thumbnailUrl: string;
  rarityTier: string;
  atk: number;
  def: number;
  viewCount?: number;
  uploadDate?: string | null;
  isFirstEdition?: boolean;
  isFoil?: boolean;
  width?: number;
  height?: number;
}

export default function TradingCard({
  videoId, title, channelName, thumbnailUrl,
  rarityTier, atk, def, viewCount, uploadDate,
  isFirstEdition, isFoil,
  width = CARD_W, height = CARD_H,
}: TradingCardProps) {
  const cfg   = RARITY_CONFIG[rarityTier] ?? RARITY_CONFIG['N']!;
  const bst   = atk + def;
  const svg   = awardSVG(rarityTier);
  const imgUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const scale = width / CARD_W;

  return (
    <View style={[styles.card, {
      width, height,
      backgroundColor: cfg.bg,
      borderColor: cfg.border,
      shadowColor: cfg.color,
    }]}>

      {/* ── Header band ── */}
      <View style={[styles.header, { backgroundColor: cfg.headerBg }]}>
        <Text style={[styles.rarityLabel, { color: cfg.color, fontSize: 9 * scale }]}>
          {cfg.label}
        </Text>
        <Text style={[styles.bstLabel, { color: cfg.color, fontSize: 9 * scale }]}>
          BST {bst}
        </Text>
      </View>

      {/* ── Title ── */}
      <View style={styles.titleRow}>
        {isFirstEdition && (
          <View style={[styles.editionBadge, { borderColor: cfg.color }]}>
            <Text style={[styles.editionText, { color: cfg.color, fontSize: 7 * scale }]}>1st Ed.</Text>
          </View>
        )}
        {isFoil && (
          <View style={[styles.foilBadge]}>
            <Text style={[styles.foilText, { fontSize: 7 * scale }]}>✦ FOIL</Text>
          </View>
        )}
        <Text style={[styles.title, { color: '#f0f0f0', fontSize: 13 * scale }]} numberOfLines={1}>
          {title}
        </Text>
      </View>

      {/* ── Art frame ── */}
      <View style={[styles.artFrame, { borderColor: cfg.border }]}>
        <Image source={{ uri: thumbnailUrl }} style={styles.thumbnail} resizeMode="cover" />
        {/* Award badge overlay */}
        <View style={styles.awardBadge}>
          <Image source={{ uri: imgUri }} style={styles.awardIcon} resizeMode="contain" />
        </View>
      </View>

      {/* ── Type line ── */}
      <View style={[styles.typeLine, { backgroundColor: cfg.headerBg }]}>
        <Text style={[styles.typeText, { color: cfg.color, fontSize: 8 * scale }]} numberOfLines={1}>
          {channelName ?? '—'}
        </Text>
        <Text style={[styles.typeText, { color: cfg.color + 'aa', fontSize: 8 * scale }]}>
          #{videoId}
        </Text>
      </View>

      {/* ── Stats ── */}
      <View style={styles.statsRow}>
        <View style={[styles.statBox, { borderColor: '#f59e0b' }]}>
          <Text style={[styles.statLabel, { fontSize: 8 * scale }]}>ATK</Text>
          <Text style={[styles.statValue, { color: '#f59e0b', fontSize: 20 * scale }]}>{atk}</Text>
        </View>
        <View style={[styles.statBox, { borderColor: '#60a5fa' }]}>
          <Text style={[styles.statLabel, { fontSize: 8 * scale }]}>DEF</Text>
          <Text style={[styles.statValue, { color: '#60a5fa', fontSize: 20 * scale }]}>{def}</Text>
        </View>
      </View>

      {/* ── Metadata bar ── */}
      <View style={styles.metaBar}>
        <View style={styles.metaItem}>
          <Text style={[styles.metaLabel, { fontSize: 7 * scale }]}>VIEWS</Text>
          <Text style={[styles.metaValue, { color: cfg.color, fontSize: 9 * scale }]}>
            {viewCount != null ? formatViews(viewCount) : '—'}
          </Text>
        </View>
        <View style={styles.metaSep} />
        <View style={styles.metaItem}>
          <Text style={[styles.metaLabel, { fontSize: 7 * scale }]}>YEAR</Text>
          <Text style={[styles.metaValue, { color: cfg.color, fontSize: 9 * scale }]}>
            {uploadYear(uploadDate)}
          </Text>
        </View>
        <View style={styles.metaSep} />
        <View style={styles.metaItem}>
          <Text style={[styles.metaLabel, { fontSize: 7 * scale }]}>AWARD</Text>
          <Text style={[styles.metaValue, { color: cfg.awardColor, fontSize: 9 * scale }]}>
            {cfg.awardLabel}
          </Text>
        </View>
      </View>

      {/* ── Footer ── */}
      <View style={[styles.footer, { borderTopColor: cfg.border + '55' }]}>
        <Text style={[styles.footerText, { fontSize: 7 * scale }]}>YouGacha · YouTube Trading Cards</Text>
        <Text style={[styles.footerText, { fontSize: 7 * scale, color: cfg.color + '88' }]}>
          {rarityTier} · {isFirstEdition ? '1st Ed.' : 'Std.'}
        </Text>
      </View>

      {/* ── Rarity glow border overlay ── */}
      <View style={[StyleSheet.absoluteFill, styles.glowBorder, { borderColor: cfg.color + '33' }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16, borderWidth: 1.5, overflow: 'hidden',
    shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 12,
    elevation: 8,
  },
  glowBorder: { borderRadius: 16, borderWidth: 4, pointerEvents: 'none' },

  header: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: 10, paddingVertical: 5,
  },
  rarityLabel: { fontWeight: '900', letterSpacing: 1.5 },
  bstLabel:    { fontWeight: '700', letterSpacing: 0.5 },

  titleRow: {
    paddingHorizontal: 10, paddingVertical: 5,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  title: { fontWeight: '800', flex: 1 },
  editionBadge: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  editionText:  { fontWeight: '800' },
  foilBadge:    { backgroundColor: '#7c3aed', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  foilText:     { color: '#fff', fontWeight: '800' },

  artFrame: {
    marginHorizontal: 8, borderWidth: 1.5, borderRadius: 6, overflow: 'hidden',
  },
  thumbnail: { width: '100%', aspectRatio: 16 / 9 },
  awardBadge: {
    position: 'absolute', bottom: 6, right: 6,
    width: 36, height: 36,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 18,
    padding: 2,
  },
  awardIcon: { width: '100%', height: '100%' },

  typeLine: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: 10, paddingVertical: 4, marginTop: 2,
  },
  typeText: { fontWeight: '600', letterSpacing: 0.3 },

  statsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 8, paddingTop: 6 },
  statBox: {
    flex: 1, borderWidth: 1.5, borderRadius: 8,
    paddingVertical: 6, alignItems: 'center',
  },
  statLabel: { color: '#666', fontWeight: '700', letterSpacing: 1 },
  statValue: { fontWeight: '900', fontFamily: 'monospace' },

  metaBar: {
    flexDirection: 'row', paddingHorizontal: 8, paddingTop: 8, gap: 0,
  },
  metaItem: { flex: 1, alignItems: 'center', gap: 2 },
  metaSep:  { width: 1, backgroundColor: '#ffffff11', marginVertical: 2 },
  metaLabel: { color: '#555', fontWeight: '700', letterSpacing: 1 },
  metaValue: { fontWeight: '800' },

  footer: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: 10, paddingVertical: 5,
    borderTopWidth: 1, marginTop: 'auto',
  },
  footerText: { color: '#444' },
});
