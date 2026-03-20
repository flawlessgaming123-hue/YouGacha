/**
 * P2PTradeHub — embedded inside the Market tab as a third tab.
 * Shows inbound trade offers (accept/decline) and allows creating new trade proposals.
 */
import { useState } from 'react';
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
import { FlashList } from '@shopify/flash-list';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';

const RARITY_COLORS: Record<string, string> = {
  N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

interface TradeCard {
  collection_id: string;
  video_id: string;
  title: string;
  thumbnail_url: string;
  rarity_tier: string;
}

interface TradeOffer {
  id: string;
  initiator_id: string;
  recipient_id: string;
  initiator_collection_id: string;
  recipient_collection_id: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  created_at: string;
  initiator_card?: TradeCard;
  recipient_card?: TradeCard;
  initiator_username?: string;
}

function TradeOfferCard({
  offer,
  currentUserId,
  onAccept,
  onDecline,
}: {
  offer: TradeOffer;
  currentUserId: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const isInbound = offer.recipient_id === currentUserId;
  const theirCard = isInbound ? offer.initiator_card : offer.recipient_card;
  const myCard = isInbound ? offer.recipient_card : offer.initiator_card;
  const theirColor = RARITY_COLORS[theirCard?.rarity_tier ?? 'N'] ?? '#888';
  const myColor = RARITY_COLORS[myCard?.rarity_tier ?? 'N'] ?? '#888';

  return (
    <View style={styles.offerCard}>
      <View style={styles.offerHeader}>
        <Text style={styles.offerLabel}>
          {isInbound ? `From: ${offer.initiator_username ?? 'Unknown'}` : 'Outgoing Offer'}
        </Text>
        <View style={[styles.statusPill, offer.status === 'pending' && styles.statusPending]}>
          <Text style={styles.statusText}>{offer.status}</Text>
        </View>
      </View>

      <View style={styles.offerBody}>
        <View style={styles.offerSide}>
          <Text style={styles.offerSideLabel}>They offer</Text>
          <View style={[styles.cardPreview, { borderColor: theirColor }]}>
            {theirCard?.thumbnail_url ? (
              <Image source={{ uri: theirCard.thumbnail_url }} style={styles.previewThumb} />
            ) : null}
            <View style={[styles.miniRarity, { backgroundColor: theirColor }]}>
              <Text style={styles.miniRarityText}>{theirCard?.rarity_tier}</Text>
            </View>
            <Text style={styles.previewTitle} numberOfLines={2}>{theirCard?.title ?? '—'}</Text>
          </View>
        </View>

        <Text style={styles.offerArrow}>⇄</Text>

        <View style={styles.offerSide}>
          <Text style={styles.offerSideLabel}>For your</Text>
          <View style={[styles.cardPreview, { borderColor: myColor }]}>
            {myCard?.thumbnail_url ? (
              <Image source={{ uri: myCard.thumbnail_url }} style={styles.previewThumb} />
            ) : null}
            <View style={[styles.miniRarity, { backgroundColor: myColor }]}>
              <Text style={styles.miniRarityText}>{myCard?.rarity_tier}</Text>
            </View>
            <Text style={styles.previewTitle} numberOfLines={2}>{myCard?.title ?? '—'}</Text>
          </View>
        </View>
      </View>

      {isInbound && offer.status === 'pending' && (
        <View style={styles.offerActions}>
          <TouchableOpacity style={styles.acceptBtn} onPress={onAccept}>
            <Text style={styles.acceptBtnText}>Accept</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.declineBtn} onPress={onDecline}>
            <Text style={styles.declineBtnText}>Decline</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

export default function P2PTradeHub() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const { data: trades, isLoading } = useQuery({
    queryKey: ['trades', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('p2p_trades')
        .select(`
          id, initiator_id, recipient_id,
          initiator_collection_id, recipient_collection_id,
          status, created_at,
          initiator_col:user_collection!initiator_collection_id (
            video_id,
            cards_pool!inner ( title, thumbnail_url, rarity_tier )
          ),
          recipient_col:user_collection!recipient_collection_id (
            video_id,
            cards_pool!inner ( title, thumbnail_url, rarity_tier )
          ),
          initiator:users!initiator_id ( username )
        `)
        .or(`initiator_id.eq.${user!.id},recipient_id.eq.${user!.id}`)
        .in('status', ['pending'])
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;

      return (data ?? []).map((row: any) => ({
        id: row.id as string,
        initiator_id: row.initiator_id as string,
        recipient_id: row.recipient_id as string,
        initiator_collection_id: row.initiator_collection_id as string,
        recipient_collection_id: row.recipient_collection_id as string,
        status: row.status as TradeOffer['status'],
        created_at: row.created_at as string,
        initiator_username: row.initiator?.username as string | undefined,
        initiator_card: row.initiator_col ? {
          collection_id: row.initiator_collection_id as string,
          video_id: row.initiator_col.video_id as string,
          title: row.initiator_col.cards_pool.title as string,
          thumbnail_url: row.initiator_col.cards_pool.thumbnail_url as string,
          rarity_tier: row.initiator_col.cards_pool.rarity_tier as string,
        } : undefined,
        recipient_card: row.recipient_col ? {
          collection_id: row.recipient_collection_id as string,
          video_id: row.recipient_col.video_id as string,
          title: row.recipient_col.cards_pool.title as string,
          thumbnail_url: row.recipient_col.cards_pool.thumbnail_url as string,
          rarity_tier: row.recipient_col.cards_pool.rarity_tier as string,
        } : undefined,
      })) as TradeOffer[];
    },
    enabled: !!user,
  });

  const acceptMutation = useMutation({
    mutationFn: async (tradeId: string) => {
      const { error } = await supabase.rpc('accept_trade', {
        p_trade_id: tradeId,
        p_user_id: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trades', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['collection', user?.id] });
      Alert.alert('Trade Accepted', 'Cards have been swapped!');
    },
    onError: (e: Error) => Alert.alert('Trade Failed', e.message),
  });

  const declineMutation = useMutation({
    mutationFn: async (tradeId: string) => {
      const { error } = await supabase
        .from('p2p_trades')
        .update({ status: 'declined' })
        .eq('id', tradeId)
        .eq('recipient_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trades', user?.id] });
    },
    onError: (e: Error) => Alert.alert('Error', e.message),
  });

  const pendingInbound = (trades ?? []).filter(
    (t) => t.recipient_id === user?.id && t.status === 'pending',
  );

  if (isLoading) return <ActivityIndicator color="#34d399" style={{ marginTop: 40 }} />;

  return (
    <View style={styles.container}>
      {pendingInbound.length > 0 && (
        <View style={styles.inboundBanner}>
          <Text style={styles.inboundBannerText}>
            {pendingInbound.length} pending trade offer{pendingInbound.length > 1 ? 's' : ''}
          </Text>
        </View>
      )}

      <FlashList
        data={trades ?? []}
        estimatedItemSize={200}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No active trade offers.</Text>
            <Text style={styles.emptyHint}>Open a card from your collection to propose a trade.</Text>
          </View>
        }
        renderItem={({ item }) => (
          <TradeOfferCard
            offer={item}
            currentUserId={user?.id ?? ''}
            onAccept={() =>
              Alert.alert('Accept Trade', 'Swap cards with this offer?', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Accept', onPress: () => acceptMutation.mutate(item.id) },
              ])
            }
            onDecline={() => declineMutation.mutate(item.id)}
          />
        )}
      />
    </View>
  );
}

export function usePendingTradeCount(userId: string | undefined): number {
  const { data } = useQuery({
    queryKey: ['trade_count', userId],
    queryFn: async () => {
      const { count } = await supabase
        .from('p2p_trades')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', userId!)
        .eq('status', 'pending');
      return count ?? 0;
    },
    enabled: !!userId,
    refetchInterval: 30_000, // poll every 30s
  });
  return data ?? 0;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  list: { padding: 12 },

  inboundBanner: {
    backgroundColor: '#34d39922',
    borderColor: '#34d399',
    borderWidth: 1,
    borderRadius: 8,
    marginHorizontal: 12,
    marginTop: 8,
    padding: 10,
  },
  inboundBannerText: { color: '#34d399', fontWeight: '700', fontSize: 13 },

  offerCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2a2a4a',
    marginBottom: 12,
    overflow: 'hidden',
  },
  offerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#2a2a4a',
  },
  offerLabel: { color: '#fff', fontWeight: '600', fontSize: 13 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: '#333' },
  statusPending: { backgroundColor: '#f5c54222' },
  statusText: { color: '#f5c542', fontSize: 11, fontWeight: '600' },

  offerBody: {
    flexDirection: 'row',
    padding: 12,
    gap: 8,
    alignItems: 'center',
  },
  offerSide: { flex: 1, alignItems: 'center' },
  offerSideLabel: { color: '#666', fontSize: 11, marginBottom: 6 },
  offerArrow: { color: '#888', fontSize: 22, fontWeight: '300' },

  cardPreview: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    width: '100%',
  },
  previewThumb: { width: '100%', aspectRatio: 16 / 9 },
  miniRarity: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    margin: 6,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  miniRarityText: { color: '#fff', fontWeight: '800', fontSize: 10 },
  previewTitle: { color: '#fff', fontSize: 11, padding: 6, paddingTop: 0, lineHeight: 15 },

  offerActions: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#2a2a4a',
  },
  acceptBtn: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: '#34d399',
    alignItems: 'center',
  },
  acceptBtnText: { color: '#000', fontWeight: '700', fontSize: 14 },
  declineBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderLeftWidth: 1,
    borderLeftColor: '#2a2a4a',
  },
  declineBtnText: { color: '#ef4444', fontWeight: '600', fontSize: 14 },

  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: '#666', fontSize: 15 },
  emptyHint: { color: '#444', fontSize: 12, marginTop: 6, textAlign: 'center' },
});
