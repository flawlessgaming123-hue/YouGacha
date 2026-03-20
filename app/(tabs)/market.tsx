import { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  Alert,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useGameAudio } from '@/hooks/useGameAudio';

const PAGE_SIZE = 20;

const RARITY_COLORS: Record<string, string> = {
  N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

type MarketTab = 'market' | 'my_listings';
type RarityFilter = 'ALL' | 'N' | 'R' | 'SR' | 'UR' | 'LM';

interface Listing {
  id: string;
  price_in_coins: number;
  created_at: string;
  seller_id: string;
  collection_id: string;
  seller_username?: string;
  video_id: string;
  title: string;
  thumbnail_url: string;
  rarity_tier: string;
  calculated_atk: number;
  calculated_def: number;
}

function ListingCard({
  listing,
  isOwn,
  onBuy,
  onCancel,
}: {
  listing: Listing;
  isOwn: boolean;
  onBuy: () => void;
  onCancel: () => void;
}) {
  const color = RARITY_COLORS[listing.rarity_tier] ?? '#888';
  return (
    <View style={[styles.listingCard, { borderColor: color }]}>
      <Image source={{ uri: listing.thumbnail_url }} style={styles.listingThumb} resizeMode="cover" />
      <View style={styles.listingInfo}>
        <View style={[styles.rarityBadge, { backgroundColor: color }]}>
          <Text style={styles.rarityText}>{listing.rarity_tier}</Text>
        </View>
        <Text style={styles.listingTitle} numberOfLines={2}>{listing.title}</Text>
        <Text style={styles.listingSeller}>by {listing.seller_username ?? 'Unknown'}</Text>
        <View style={styles.statsRow}>
          <Text style={styles.stat}>ATK {listing.calculated_atk}</Text>
          <Text style={styles.stat}>DEF {listing.calculated_def}</Text>
        </View>
      </View>
      <View style={styles.listingAction}>
        <Text style={styles.price}>{listing.price_in_coins.toLocaleString()}</Text>
        <Text style={styles.priceUnit}>coins</Text>
        {isOwn ? (
          <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.buyBtn, { backgroundColor: color }]} onPress={onBuy}>
            <Text style={styles.buyBtnText}>Buy</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

export default function MarketScreen() {
  const { user } = useAuthStore();
  const [tab, setTab] = useState<MarketTab>('market');
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>('ALL');
  const queryClient = useQueryClient();
  const audio = useGameAudio();

  // ── Market feed ────────────────────────────────────────────────────────
  const {
    data: marketData,
    fetchNextPage: fetchNextMarket,
    hasNextPage: hasNextMarket,
    isFetchingNextPage: fetchingMarket,
    isLoading: loadingMarket,
  } = useInfiniteQuery({
    queryKey: ['market', rarityFilter],
    queryFn: async ({ pageParam }) => {
      let q = supabase
        .from('marketplace_listings')
        .select(`
          id, price_in_coins, created_at, seller_id, collection_id,
          user_collection!inner (
            video_id,
            cards_pool!inner (
              video_id, title, thumbnail_url, rarity_tier, calculated_atk, calculated_def
            )
          ),
          users!seller_id (username)
        `)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);

      if (rarityFilter !== 'ALL') {
        q = q.eq('user_collection.cards_pool.rarity_tier', rarityFilter);
      }
      if (pageParam) q = q.lt('created_at', pageParam as string);

      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map((row: any) => ({
        id: row.id as string,
        price_in_coins: row.price_in_coins as number,
        created_at: row.created_at as string,
        seller_id: row.seller_id as string,
        collection_id: row.collection_id as string,
        seller_username: row.users?.username as string | undefined,
        video_id: row.user_collection.cards_pool.video_id as string,
        title: row.user_collection.cards_pool.title as string,
        thumbnail_url: row.user_collection.cards_pool.thumbnail_url as string,
        rarity_tier: row.user_collection.cards_pool.rarity_tier as string,
        calculated_atk: row.user_collection.cards_pool.calculated_atk as number,
        calculated_def: row.user_collection.cards_pool.calculated_def as number,
      })) as Listing[];
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.length < PAGE_SIZE ? undefined : last[last.length - 1]?.created_at,
    enabled: tab === 'market',
  });

  // ── My listings ────────────────────────────────────────────────────────
  const {
    data: myListingsData,
    isLoading: loadingMine,
    refetch: refetchMine,
  } = useInfiniteQuery({
    queryKey: ['my_listings', user?.id],
    queryFn: async ({ pageParam }) => {
      let q = supabase
        .from('marketplace_listings')
        .select(`
          id, price_in_coins, created_at, seller_id, collection_id,
          user_collection!inner (
            video_id,
            cards_pool!inner (
              video_id, title, thumbnail_url, rarity_tier, calculated_atk, calculated_def
            )
          )
        `)
        .eq('seller_id', user!.id)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);

      if (pageParam) q = q.lt('created_at', pageParam as string);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map((row: any) => ({
        id: row.id as string,
        price_in_coins: row.price_in_coins as number,
        created_at: row.created_at as string,
        seller_id: row.seller_id as string,
        collection_id: row.collection_id as string,
        video_id: row.user_collection.cards_pool.video_id as string,
        title: row.user_collection.cards_pool.title as string,
        thumbnail_url: row.user_collection.cards_pool.thumbnail_url as string,
        rarity_tier: row.user_collection.cards_pool.rarity_tier as string,
        calculated_atk: row.user_collection.cards_pool.calculated_atk as number,
        calculated_def: row.user_collection.cards_pool.calculated_def as number,
      })) as Listing[];
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.length < PAGE_SIZE ? undefined : last[last.length - 1]?.created_at,
    enabled: tab === 'my_listings' && !!user,
  });

  // ── Buy mutation (uses purchase_listing RPC with FOR UPDATE NOWAIT) ──
  const buyMutation = useMutation({
    mutationFn: async (listingId: string) => {
      const { data, error } = await supabase.rpc('purchase_listing', {
        p_listing_id: listingId,
        p_buyer_id: user!.id,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['market'] });
      queryClient.invalidateQueries({ queryKey: ['user', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['collection', user?.id] });
      audio.playCoinChime();
      Alert.alert('Purchased!', 'Card added to your collection.');
    },
    onError: (e: Error) => {
      const msg = e.message.includes('listing_already_purchased')
        ? 'Someone else just bought this card.'
        : e.message.includes('insufficient_coins')
        ? 'Not enough coins.'
        : e.message;
      Alert.alert('Purchase Failed', msg);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (listingId: string) => {
      const { error } = await supabase
        .from('marketplace_listings')
        .delete()
        .eq('id', listingId)
        .eq('seller_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my_listings', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['collection', user?.id] });
    },
    onError: (e: Error) => Alert.alert('Error', e.message),
  });

  function handleBuy(listing: Listing) {
    Alert.alert(
      'Confirm Purchase',
      `Buy "${listing.title}" for ${listing.price_in_coins.toLocaleString()} coins?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Buy', onPress: () => buyMutation.mutate(listing.id) },
      ],
    );
  }

  function handleCancel(listingId: string) {
    Alert.alert(
      'Cancel Listing',
      'Remove this listing? The card will return to your collection.',
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Cancel Listing', style: 'destructive', onPress: () => cancelMutation.mutate(listingId) },
      ],
    );
  }

  const RARITIES: RarityFilter[] = ['ALL', 'N', 'R', 'SR', 'UR', 'LM'];
  const marketListings = marketData?.pages.flat() ?? [];
  const myListings = myListingsData?.pages.flat() ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.header}>Marketplace</Text>

      {/* Tab switcher */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, tab === 'market' && styles.tabActive]}
          onPress={() => setTab('market')}
        >
          <Text style={[styles.tabText, tab === 'market' && styles.tabTextActive]}>Market</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, tab === 'my_listings' && styles.tabActive]}
          onPress={() => setTab('my_listings')}
        >
          <Text style={[styles.tabText, tab === 'my_listings' && styles.tabTextActive]}>
            My Listings {myListings.length > 0 ? `(${myListings.length})` : ''}
          </Text>
        </TouchableOpacity>
      </View>

      {tab === 'market' && (
        <View style={styles.filterBar}>
          {RARITIES.map((r) => (
            <TouchableOpacity
              key={r}
              style={[styles.filterChip, rarityFilter === r && styles.filterChipActive]}
              onPress={() => setRarityFilter(r)}
            >
              <Text style={[styles.filterText, rarityFilter === r && styles.filterTextActive]}>{r}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {(tab === 'market' && loadingMarket) || (tab === 'my_listings' && loadingMine) ? (
        <ActivityIndicator color="#34d399" style={{ marginTop: 40 }} />
      ) : (
        <FlashList
          data={tab === 'market' ? marketListings : myListings}
          estimatedItemSize={100}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          onEndReached={() => {
            if (tab === 'market' && hasNextMarket && !fetchingMarket) fetchNextMarket();
          }}
          onEndReachedThreshold={0.3}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                {tab === 'market' ? 'No listings yet.' : 'You have no active listings.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <ListingCard
              listing={item}
              isOwn={item.seller_id === user?.id}
              onBuy={() => handleBuy(item)}
              onCancel={() => handleCancel(item.id)}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  header: { color: '#34d399', fontSize: 28, fontWeight: '900', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },

  tabBar: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, marginBottom: 10 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: '#1a1a2e', borderWidth: 1, borderColor: '#2a2a4a' },
  tabActive: { backgroundColor: '#34d399', borderColor: '#34d399' },
  tabText: { color: '#888', fontWeight: '600', fontSize: 13 },
  tabTextActive: { color: '#000' },

  filterBar: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, marginBottom: 10 },
  filterChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#1a1a2e', borderWidth: 1, borderColor: '#2a2a4a' },
  filterChipActive: { backgroundColor: '#34d399', borderColor: '#34d399' },
  filterText: { color: '#888', fontSize: 11, fontWeight: '600' },
  filterTextActive: { color: '#000' },

  list: { padding: 12 },

  listingCard: {
    flexDirection: 'row',
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    overflow: 'hidden',
  },
  listingThumb: { width: 80, height: 80 },
  listingInfo: { flex: 1, padding: 10 },
  rarityBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: 'flex-start', marginBottom: 4 },
  rarityText: { color: '#fff', fontWeight: '800', fontSize: 10 },
  listingTitle: { color: '#fff', fontSize: 12, fontWeight: '600', lineHeight: 16 },
  listingSeller: { color: '#666', fontSize: 10, marginTop: 2 },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  stat: { color: '#f5c542', fontSize: 10, fontWeight: '700', fontFamily: 'monospace' },

  listingAction: { padding: 10, alignItems: 'center', justifyContent: 'center', gap: 6 },
  price: { color: '#f5c542', fontWeight: '900', fontSize: 16 },
  priceUnit: { color: '#888', fontSize: 10 },
  buyBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  buyBtnText: { color: '#000', fontWeight: '700', fontSize: 12 },
  cancelBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#ef4444' },
  cancelBtnText: { color: '#ef4444', fontSize: 12, fontWeight: '600' },

  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: '#666', fontSize: 15 },
});
