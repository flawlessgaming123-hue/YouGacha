import { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  interpolate,
} from 'react-native-reanimated';
import { useInfiniteQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';

const { width: W } = Dimensions.get('window');
const CARD_W = (W - 48) / 2;

const RARITY_COLORS: Record<string, string> = {
  N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

type SortKey = 'acquired_at' | 'rarity' | 'view_count' | 'calculated_atk' | 'calculated_def';

const PAGE_SIZE = 20;

interface CollectionRow {
  id: string;
  acquired_at: string;
  is_first_edition: boolean;
  is_foil: boolean;
  cards_pool: {
    video_id: string;
    title: string;
    thumbnail_url: string;
    view_count: number;
    calculated_atk: number;
    calculated_def: number;
    rarity_tier: string;
  };
}

function FoilShimmer() {
  const shimmer = useSharedValue(0);
  shimmer.value = withRepeat(
    withSequence(withTiming(1, { duration: 1200 }), withTiming(0, { duration: 1200 })),
    -1,
    true,
  );
  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(shimmer.value, [0, 1], [0, 0.35]),
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.foilOverlay, shimmerStyle]}
    />
  );
}

function CollectionCard({ item, onPress }: { item: CollectionRow; onPress: () => void }) {
  const pool = item.cards_pool;
  const color = RARITY_COLORS[pool.rarity_tier] ?? '#888';

  return (
    <TouchableOpacity style={[styles.card, { borderColor: color }]} onPress={onPress} activeOpacity={0.85}>
      <View style={[styles.rarityBar, { backgroundColor: color }]} />

      <Image source={{ uri: pool.thumbnail_url }} style={styles.thumbnail} resizeMode="cover" />

      {item.is_foil && <FoilShimmer />}

      <View style={styles.badgeRow}>
        <View style={[styles.rarityBadge, { backgroundColor: color }]}>
          <Text style={styles.rarityText}>{pool.rarity_tier}</Text>
        </View>
        {item.is_first_edition && (
          <View style={styles.firstEdBadge}>
            <Text style={styles.firstEdText}>1st</Text>
          </View>
        )}
        {item.is_foil && (
          <View style={styles.foilBadge}>
            <Text style={styles.foilText}>✦</Text>
          </View>
        )}
      </View>

      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>{pool.title}</Text>
        <View style={styles.statsRow}>
          <Text style={styles.stat}>ATK {pool.calculated_atk}</Text>
          <Text style={styles.stat}>DEF {pool.calculated_def}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'acquired_at', label: 'Date' },
  { key: 'rarity', label: 'Rarity' },
  { key: 'calculated_atk', label: 'ATK' },
  { key: 'calculated_def', label: 'DEF' },
  { key: 'view_count', label: 'Views' },
];

const RARITY_ORDER: Record<string, number> = { N: 0, R: 1, SR: 2, UR: 3, LM: 4 };

export default function CollectionScreen() {
  const { user } = useAuthStore();
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('acquired_at');

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteQuery({
    queryKey: ['collection', user?.id, sortKey, search],
    queryFn: async ({ pageParam }) => {
      let query = supabase
        .from('user_collection')
        .select(`
          id, acquired_at, is_first_edition, is_foil,
          cards_pool!inner (
            video_id, title, thumbnail_url, view_count,
            calculated_atk, calculated_def, rarity_tier
          )
        `)
        .eq('user_id', user!.id)
        .limit(PAGE_SIZE);

      if (search) {
        query = query.ilike('cards_pool.title', `%${search}%`);
      }

      if (pageParam) {
        query = query.lt('acquired_at', pageParam as string);
      }

      const { data: rows, error } = await query.order('acquired_at', { ascending: false });
      if (error) throw error;
      return rows as CollectionRow[];
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => {
      if (lastPage.length < PAGE_SIZE) return undefined;
      return lastPage[lastPage.length - 1]?.acquired_at ?? undefined;
    },
    enabled: !!user,
  });

  const allCards = (data?.pages.flat() ?? []).sort((a, b) => {
    switch (sortKey) {
      case 'rarity':
        return (RARITY_ORDER[b.cards_pool.rarity_tier] ?? 0) - (RARITY_ORDER[a.cards_pool.rarity_tier] ?? 0);
      case 'calculated_atk':
        return b.cards_pool.calculated_atk - a.cards_pool.calculated_atk;
      case 'calculated_def':
        return b.cards_pool.calculated_def - a.cards_pool.calculated_def;
      case 'view_count':
        return b.cards_pool.view_count - a.cards_pool.view_count;
      default:
        return new Date(b.acquired_at).getTime() - new Date(a.acquired_at).getTime();
    }
  });

  const handleEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.header}>Collection</Text>
      <Text style={styles.subheader}>{allCards.length} cards</Text>

      <TextInput
        style={styles.searchBar}
        placeholder="Search by title..."
        placeholderTextColor="#555"
        value={search}
        onChangeText={setSearch}
        returnKeyType="search"
      />

      {/* Sort bar */}
      <View style={styles.sortBar}>
        {SORT_OPTIONS.map((opt) => (
          <TouchableOpacity
            key={opt.key}
            style={[styles.sortChip, sortKey === opt.key && styles.sortChipActive]}
            onPress={() => setSortKey(opt.key)}
          >
            <Text style={[styles.sortChipText, sortKey === opt.key && styles.sortChipTextActive]}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {isLoading ? (
        <ActivityIndicator color="#a78bfa" style={{ marginTop: 40 }} />
      ) : (
        <FlashList
          data={allCards}
          numColumns={2}
          estimatedItemSize={CARD_W * 1.6}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.grid}
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.3}
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color="#a78bfa" style={{ paddingVertical: 16 }} /> : null}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No cards yet.</Text>
              <Text style={styles.emptyHint}>Open some packs to start your collection!</Text>
            </View>
          }
          renderItem={({ item }) => (
            <CollectionCard item={item} onPress={() => { /* opens CardDetailModal */ }} />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  header: { color: '#a78bfa', fontSize: 28, fontWeight: '900', paddingHorizontal: 16, paddingTop: 8 },
  subheader: { color: '#666', fontSize: 12, paddingHorizontal: 16, marginBottom: 10 },

  searchBar: {
    backgroundColor: '#1a1a2e',
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    marginHorizontal: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#2a2a4a',
  },

  sortBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  sortChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#1a1a2e',
    borderWidth: 1,
    borderColor: '#2a2a4a',
  },
  sortChipActive: { backgroundColor: '#a78bfa', borderColor: '#a78bfa' },
  sortChipText: { color: '#888', fontSize: 12, fontWeight: '600' },
  sortChipTextActive: { color: '#000' },

  grid: { padding: 8 },

  card: {
    margin: 8,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#1a1a2e',
    borderWidth: 1,
    width: CARD_W,
  },
  rarityBar: { height: 3, width: '100%' },
  thumbnail: { width: CARD_W, height: CARD_W * 0.56 },
  foilOverlay: {
    backgroundColor: '#fff',
    borderRadius: 14,
  },

  badgeRow: {
    flexDirection: 'row',
    gap: 4,
    padding: 6,
    paddingBottom: 0,
  },
  rarityBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  rarityText: { color: '#fff', fontWeight: '800', fontSize: 10 },
  firstEdBadge: { backgroundColor: '#f5c542', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  firstEdText: { color: '#000', fontWeight: '800', fontSize: 10 },
  foilBadge: { backgroundColor: '#8b5cf6', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  foilText: { color: '#fff', fontSize: 10 },

  info: { padding: 8 },
  title: { color: '#fff', fontWeight: '600', fontSize: 11, lineHeight: 16 },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  stat: { color: '#f5c542', fontWeight: '700', fontSize: 10, fontFamily: 'monospace' },

  empty: { flex: 1, alignItems: 'center', paddingTop: 60 },
  emptyText: { color: '#666', fontSize: 16, fontWeight: '600' },
  emptyHint: { color: '#444', fontSize: 13, marginTop: 6 },
});
