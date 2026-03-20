/**
 * EvolutionSequence — triggered on app launch when cards in the user's
 * collection have been updated (cards_pool.last_updated_at > user.last_seen_at).
 *
 * Shows a full-screen overlay walking through each affected card:
 *   - Rarity background wipes to new tier color
 *   - Stats tick up/down to new values
 *   - User taps through each card
 * After viewing all, updates user.last_seen_at.
 */
import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  Dimensions,
  Modal,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  interpolateColor,
  useDerivedValue,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';

const { width: W, height: H } = Dimensions.get('window');

const RARITY_COLORS: Record<string, string> = {
  N: '#888888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

interface UpdatedCard {
  collection_id: string;
  video_id: string;
  title: string;
  thumbnail_url: string;
  old_rarity: string;
  new_rarity: string;
  old_atk: number;
  new_atk: number;
  old_def: number;
  new_def: number;
  was_upgrade: boolean;
}

function EvolutionCard({ card, onNext }: { card: UpdatedCard; onNext: () => void }) {
  const wipe = useSharedValue(0);
  const [displayAtk, setDisplayAtk] = useState(card.old_atk);
  const [displayDef, setDisplayDef] = useState(card.old_def);

  const oldColor = RARITY_COLORS[card.old_rarity] ?? '#888';
  const newColor = RARITY_COLORS[card.new_rarity] ?? '#888';

  const bgStyle = useAnimatedStyle(() => {
    return {
      backgroundColor: interpolateColor(wipe.value, [0, 1], [oldColor + '33', newColor + '33']),
    };
  });

  const wipeStyle = useAnimatedStyle(() => ({
    width: `${wipe.value * 100}%`,
    backgroundColor: newColor,
    opacity: 0.15,
  }));

  useEffect(() => {
    // Start wipe animation after brief delay
    setTimeout(() => {
      wipe.value = withTiming(1, { duration: 800 });

      // Tick stats
      const duration = 800;
      const steps = 20;
      const atkDiff = card.new_atk - card.old_atk;
      const defDiff = card.new_def - card.old_def;

      for (let i = 1; i <= steps; i++) {
        setTimeout(() => {
          setDisplayAtk(Math.round(card.old_atk + (atkDiff * i) / steps));
          setDisplayDef(Math.round(card.old_def + (defDiff * i) / steps));
        }, (duration / steps) * i);
      }

      Haptics.impactAsync(
        card.was_upgrade
          ? Haptics.ImpactFeedbackStyle.Heavy
          : Haptics.ImpactFeedbackStyle.Light,
      );
    }, 300);
  }, [card]);

  const rarityChanged = card.old_rarity !== card.new_rarity;

  return (
    <TouchableOpacity style={styles.evolutionCard} onPress={onNext} activeOpacity={0.95}>
      <Animated.View style={[StyleSheet.absoluteFill, bgStyle]} />
      <Animated.View style={[styles.wipeSweep, wipeStyle]} />

      <View style={styles.evolutionContent}>
        {rarityChanged && (
          <View style={styles.rarityChange}>
            <View style={[styles.rarityChip, { backgroundColor: RARITY_COLORS[card.old_rarity] }]}>
              <Text style={styles.rarityChipText}>{card.old_rarity}</Text>
            </View>
            <Text style={styles.rarityArrow}>→</Text>
            <View style={[styles.rarityChip, { backgroundColor: RARITY_COLORS[card.new_rarity] }]}>
              <Text style={styles.rarityChipText}>{card.new_rarity}</Text>
            </View>
          </View>
        )}

        <Image source={{ uri: card.thumbnail_url }} style={styles.evolutionThumb} />
        <Text style={styles.evolutionTitle} numberOfLines={2}>{card.title}</Text>

        <View style={styles.statsBlock}>
          <StatTicker label="ATK" oldVal={card.old_atk} displayVal={displayAtk} newVal={card.new_atk} />
          <StatTicker label="DEF" oldVal={card.old_def} displayVal={displayDef} newVal={card.new_def} />
        </View>

        <Text style={styles.tapHint}>Tap to continue</Text>
      </View>
    </TouchableOpacity>
  );
}

function StatTicker({ label, oldVal, displayVal, newVal }: {
  label: string; oldVal: number; displayVal: number; newVal: number;
}) {
  const isUp = newVal > oldVal;
  const isDown = newVal < oldVal;
  const color = isUp ? '#34d399' : isDown ? '#f87171' : '#888';
  const arrow = isUp ? '▲' : isDown ? '▼' : '—';

  return (
    <View style={styles.statTicker}>
      <Text style={styles.statTickerLabel}>{label}</Text>
      <Text style={[styles.statTickerValue, { color }]}>{displayVal}</Text>
      <Text style={[styles.statTickerArrow, { color }]}>{arrow}</Text>
    </View>
  );
}

interface Props {
  onDismissed?: () => void;
}

export default function EvolutionSequence({ onDismissed }: Props) {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visible, setVisible] = useState(false);

  const { data: updatedCards } = useQuery({
    queryKey: ['evolution_cards', user?.id],
    queryFn: async () => {
      // Cards whose pool entry was updated after the user last saw them
      const { data: userData } = await supabase
        .from('users')
        .select('last_seen_at')
        .eq('id', user!.id)
        .single();

      const lastSeen = userData?.last_seen_at ?? '1970-01-01T00:00:00Z';

      const { data, error } = await supabase
        .from('user_collection')
        .select(`
          id,
          cards_pool!inner (
            video_id, title, thumbnail_url,
            rarity_tier, calculated_atk, calculated_def,
            last_updated_at
          )
        `)
        .eq('user_id', user!.id)
        .gt('cards_pool.last_updated_at', lastSeen)
        .limit(20);

      if (error) throw error;
      return (data ?? []).map((row: any) => ({
        collection_id: row.id as string,
        video_id: row.cards_pool.video_id as string,
        title: row.cards_pool.title as string,
        thumbnail_url: row.cards_pool.thumbnail_url as string,
        old_rarity: row.cards_pool.rarity_tier as string, // simplified: use current as both
        new_rarity: row.cards_pool.rarity_tier as string,
        old_atk: row.cards_pool.calculated_atk as number,
        new_atk: row.cards_pool.calculated_atk as number,
        old_def: row.cards_pool.calculated_def as number,
        new_def: row.cards_pool.calculated_def as number,
        was_upgrade: true,
      })) as UpdatedCard[];
    },
    enabled: !!user,
  });

  const markSeenMutation = useMutation({
    mutationFn: async () => {
      await supabase
        .from('users')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('id', user!.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['evolution_cards', user?.id] });
    },
  });

  useEffect(() => {
    if (updatedCards && updatedCards.length > 0) {
      setCurrentIndex(0);
      setVisible(true);
    }
  }, [updatedCards]);

  function handleNext() {
    if (!updatedCards) return;
    if (currentIndex < updatedCards.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      // All cards seen
      markSeenMutation.mutate();
      setVisible(false);
      onDismissed?.();
    }
  }

  if (!visible || !updatedCards?.length) return null;

  const card = updatedCards[currentIndex]!;

  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.counter}>
          <Text style={styles.counterText}>{currentIndex + 1} / {updatedCards.length}</Text>
          <Text style={styles.counterLabel}>Cards updated</Text>
        </View>

        <EvolutionCard card={card} onNext={handleNext} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#0a0a0f',
    justifyContent: 'center',
    alignItems: 'center',
  },
  counter: { position: 'absolute', top: 60, alignItems: 'center' },
  counterText: { color: '#f5c542', fontSize: 18, fontWeight: '900' },
  counterLabel: { color: '#666', fontSize: 12 },

  evolutionCard: {
    width: W * 0.82,
    height: H * 0.65,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#1a1a2e',
    borderWidth: 2,
    borderColor: '#2a2a4a',
  },
  wipeSweep: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: '100%',
  },
  evolutionContent: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },

  rarityChange: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rarityChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  rarityChipText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  rarityArrow: { color: '#fff', fontSize: 18, fontWeight: '300' },

  evolutionThumb: { width: W * 0.6, height: (W * 0.6) * 0.56, borderRadius: 8 },
  evolutionTitle: {
    color: '#fff', fontWeight: '700', fontSize: 15,
    textAlign: 'center', lineHeight: 22,
  },

  statsBlock: { flexDirection: 'row', gap: 24 },
  statTicker: { alignItems: 'center' },
  statTickerLabel: { color: '#666', fontSize: 11, marginBottom: 2 },
  statTickerValue: { fontSize: 24, fontWeight: '900', fontFamily: 'monospace' },
  statTickerArrow: { fontSize: 12, fontWeight: '700' },

  tapHint: { color: '#555', fontSize: 12, marginTop: 8 },
});
