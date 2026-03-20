import { useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';

const RARITY_COLORS: Record<string, string> = {
  N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

const BURN_VALUES: Record<string, number> = {
  N: 10, R: 50, SR: 200, UR: 800, LM: 500,
};

export interface CardDetail {
  collection_id: string;
  video_id: string;
  title: string;
  channel_title: string;
  thumbnail_url: string;
  view_count: number;
  like_count: number;
  comment_count: number;
  calculated_atk: number;
  calculated_def: number;
  rarity_tier: string;
  category_id: string | null;
  published_at: string | null;
  is_first_edition: boolean;
  is_foil: boolean;
  acquired_at: string;
  // How many standard copies the user has (for forge check)
  standard_copies?: number;
}

interface Props {
  card: CardDetail | null;
  onClose: () => void;
  onListOnMarket?: (card: CardDetail) => void;
  onInitiateTrade?: (card: CardDetail) => void;
}

function StatBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = Math.min(value / max, 1);
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <View style={styles.statBarTrack}>
        <View style={[styles.statBarFill, { width: `${pct * 100}%` }]} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function RarityAura({ color, active }: { color: string; active: boolean }) {
  const glowOpacity = useSharedValue(0.4);

  useEffect(() => {
    if (!active) return;
    glowOpacity.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 700 }),
        withTiming(0.4, { duration: 700 }),
      ),
      -1,
      true,
    );
  }, [active, color, glowOpacity]);

  const style = useAnimatedStyle(() => ({
    borderColor: color,
    borderWidth: 2,
    opacity: glowOpacity.value,
    borderRadius: 10,
    ...StyleSheet.absoluteFillObject,
  }));

  if (!active) return null;
  return <Animated.View style={style} pointerEvents="none" />;
}

export default function CardDetailModal({ card, onClose, onListOnMarket, onInitiateTrade }: Props) {
  const sheetRef = useRef<BottomSheet>(null);
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const color = card ? (RARITY_COLORS[card.rarity_tier] ?? '#888') : '#888';
  const isHighRarity = card ? (card.rarity_tier === 'UR' || card.rarity_tier === 'LM') : false;

  const burnMutation = useMutation({
    mutationFn: async (collectionId: string) => {
      const { data, error } = await supabase.rpc('burn_card', {
        p_collection_id: collectionId,
        p_user_id: user!.id,
      });
      if (error) throw error;
      return data as { coins_awarded: number };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['collection', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['user', user?.id] });
      Alert.alert('Card Burned', `+${result.coins_awarded} coins`);
      onClose();
    },
    onError: (e: Error) => Alert.alert('Error', e.message),
  });

  const forgeMutation = useMutation({
    mutationFn: async (videoId: string) => {
      const { data, error } = await supabase.rpc('forge_foil', {
        p_video_id: videoId,
        p_user_id: user!.id,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['collection', user?.id] });
      Alert.alert('Forge Complete', 'Your 5 copies have been merged into a Foil card!');
      onClose();
    },
    onError: (e: Error) => Alert.alert('Error', e.message),
  });

  const appraiseMutation = useMutation({
    mutationFn: async (collectionId: string) => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/appraiseCard`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ collection_id: collectionId, user_id: user!.id }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error ?? 'appraise_failed');
      return json as {
        rarity_changed: boolean;
        old_rarity: string;
        new_rarity: string;
        was_lost_media: boolean;
        atk_delta: number;
        def_delta: number;
      };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['collection', user?.id] });
      if (result.was_lost_media) {
        Alert.alert('Lost Media', 'This video was deleted. Your card is now Lost Media (LM).');
      } else if (result.rarity_changed) {
        Alert.alert(
          'Rarity Changed!',
          `${result.old_rarity} → ${result.new_rarity}\nATK ${result.atk_delta >= 0 ? '+' : ''}${result.atk_delta} · DEF ${result.def_delta >= 0 ? '+' : ''}${result.def_delta}`,
        );
      } else {
        Alert.alert('Appraised', 'Stats updated. Rarity unchanged.');
      }
      onClose();
    },
    onError: (e: Error) => Alert.alert('Error', e.message),
  });

  function handleBurn() {
    if (!card) return;
    const coins = BURN_VALUES[card.rarity_tier] ?? 10;
    const multiplied = card.is_foil ? coins * 3 : coins;
    Alert.alert(
      'Burn Card',
      `Destroy this card for ${multiplied} coins?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Burn', style: 'destructive', onPress: () => burnMutation.mutate(card.collection_id) },
      ],
    );
  }

  function handleForge() {
    if (!card) return;
    Alert.alert(
      'Forge into Foil',
      'This will consume 5 of your standard copies. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Forge', onPress: () => forgeMutation.mutate(card.video_id) },
      ],
    );
  }

  function handleAppraise() {
    if (!card) return;
    Alert.alert(
      'Appraise / Re-Mint',
      'Fetch live YouTube stats for 500 coins. Warning: this updates ALL copies of this video.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Appraise (500 coins)', onPress: () => appraiseMutation.mutate(card.collection_id) },
      ],
    );
  }

  function withHaptic(fn: () => void) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
    fn();
  }

  if (!card) return null;

  const bst = card.calculated_atk + card.calculated_def;
  const foilBst = card.is_foil ? Math.round(bst * 1.1) : bst;
  const publishedYear = card.published_at ? new Date(card.published_at).getFullYear() : '—';
  const burnValue = card.is_foil
    ? (BURN_VALUES[card.rarity_tier] ?? 10) * 3
    : (BURN_VALUES[card.rarity_tier] ?? 10);
  const canForge = (card.standard_copies ?? 0) >= 5 && !card.is_foil;

  return (
    <BottomSheet
      ref={sheetRef}
      snapPoints={['75%', '95%']}
      enablePanDownToClose
      onClose={onClose}
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.handle}
    >
      <BottomSheetScrollView contentContainerStyle={styles.content}>
        {/* Rarity header with aura glow for UR/LM */}
        <View style={[styles.rarityHeader, { backgroundColor: color + '22', borderColor: color }]}>
          <RarityAura color={color} active={isHighRarity} />
          <View style={[styles.rarityPill, { backgroundColor: color }]}>
            <Text style={styles.rarityPillText}>{card.rarity_tier}</Text>
          </View>
          {card.is_first_edition && (
            <View style={styles.firstEdPill}>
              <Text style={styles.firstEdPillText}>1st Edition</Text>
            </View>
          )}
          {card.is_foil && (
            <View style={styles.foilPill}>
              <Text style={styles.foilPillText}>✦ Foil</Text>
            </View>
          )}
        </View>

        {/* Title */}
        <Text style={styles.videoTitle}>{card.title}</Text>
        <Text style={styles.channelTitle}>{card.channel_title}</Text>

        {/* Stats */}
        <View style={styles.statsSection}>
          <StatBar label="ATK" value={card.calculated_atk} max={5000} />
          <StatBar label="DEF" value={card.calculated_def} max={5000} />
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>BST</Text>
            <Text style={styles.metaValue}>{card.is_foil ? `${foilBst} (+10%)` : bst}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Views</Text>
            <Text style={styles.metaValue}>{card.view_count.toLocaleString()}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Year</Text>
            <Text style={styles.metaValue}>{publishedYear}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Cat.</Text>
            <Text style={styles.metaValue}>{card.category_id ?? '—'}</Text>
          </View>
        </View>

        {/* Action buttons */}
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => withHaptic(() => onListOnMarket?.(card))}
          >
            <Text style={styles.actionBtnText}>List on Market</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => withHaptic(() => onInitiateTrade?.(card))}
          >
            <Text style={styles.actionBtnText}>P2P Trade</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnDanger]}
            onPress={() => withHaptic(handleBurn)}
          >
            <Text style={[styles.actionBtnText, styles.actionBtnTextDanger]}>
              Burn (+{burnValue} coins)
            </Text>
          </TouchableOpacity>

          {canForge && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnForge]}
              onPress={() => withHaptic(handleForge)}
            >
              <Text style={[styles.actionBtnText, { color: '#000' }]}>
                Merge into Foil (5 copies)
              </Text>
            </TouchableOpacity>
          )}

          {card.rarity_tier !== 'LM' && (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => withHaptic(handleAppraise)}
            >
              <Text style={styles.actionBtnText}>Appraise / Re-Mint (500 coins)</Text>
            </TouchableOpacity>
          )}
        </View>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheetBg: { backgroundColor: '#12121e' },
  handle: { backgroundColor: '#444' },
  content: { padding: 20, paddingBottom: 40 },

  rarityHeader: {
    flexDirection: 'row',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
    alignItems: 'center',
  },
  rarityPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  rarityPillText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  firstEdPill: { backgroundColor: '#f5c542', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  firstEdPillText: { color: '#000', fontWeight: '800', fontSize: 12 },
  foilPill: { backgroundColor: '#8b5cf6', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  foilPillText: { color: '#fff', fontWeight: '700', fontSize: 12 },

  videoTitle: { color: '#fff', fontSize: 18, fontWeight: '700', lineHeight: 26 },
  channelTitle: { color: '#888', fontSize: 13, marginTop: 4, marginBottom: 20 },

  statsSection: { gap: 10, marginBottom: 16 },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statLabel: { color: '#888', fontSize: 12, width: 32, fontWeight: '700' },
  statBarTrack: { flex: 1, height: 8, backgroundColor: '#2a2a4a', borderRadius: 4, overflow: 'hidden' },
  statBarFill: { height: '100%', backgroundColor: '#f5c542', borderRadius: 4 },
  statValue: { color: '#f5c542', fontSize: 12, fontWeight: '700', width: 40, textAlign: 'right', fontFamily: 'monospace' },

  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24 },
  metaItem: { alignItems: 'center' },
  metaLabel: { color: '#666', fontSize: 10, marginBottom: 2 },
  metaValue: { color: '#fff', fontSize: 12, fontWeight: '600' },

  actions: { gap: 10 },
  actionBtn: {
    backgroundColor: '#1e1e3a',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2a2a4a',
  },
  actionBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  actionBtnDanger: { borderColor: '#ef4444' },
  actionBtnTextDanger: { color: '#ef4444' },
  actionBtnForge: { backgroundColor: '#f5c542', borderColor: '#f5c542' },
});
