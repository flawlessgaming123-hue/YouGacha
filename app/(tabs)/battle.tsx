import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  Alert,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';

const RARITY_COLORS: Record<string, string> = {
  N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

const CONDITION_LABELS: Record<string, string> = {
  category_jitsu: '📂 Category Jitsu',
  time_machine: '⏰ The Time Machine',
  viral_race: '📈 The Viral Race',
  ratio_check: '❤️ The Ratio Check',
};

interface CollectionCard {
  id: string;
  is_foil: boolean;
  video_id: string;
  title: string;
  thumbnail_url: string;
  rarity_tier: string;
  calculated_atk: number;
  calculated_def: number;
}

interface RoundResult {
  round: number;
  condition: string;
  condition_detail: string;
  round_winner: 'player' | 'opponent' | 'draw';
  player_value: number | string;
  opponent_value: number | string;
}

interface BattleResult {
  winner_id: string | null;
  is_draw: boolean;
  player_score: number;
  opponent_score: number;
  elo_delta: number;
  player_new_elo: number;
  rounds: RoundResult[];
}

type Phase = 'deck_builder' | 'queuing' | 'result';

function DeckSlot({ card, onSelect, onRemove }: {
  card: CollectionCard | null;
  onSelect: () => void;
  onRemove: () => void;
}) {
  if (!card) {
    return (
      <TouchableOpacity style={styles.deckSlotEmpty} onPress={onSelect}>
        <Text style={styles.deckSlotPlus}>+</Text>
      </TouchableOpacity>
    );
  }
  const color = RARITY_COLORS[card.rarity_tier] ?? '#888';
  return (
    <TouchableOpacity style={[styles.deckSlotFilled, { borderColor: color }]} onPress={onRemove}>
      <Image source={{ uri: card.thumbnail_url }} style={styles.deckSlotThumb} />
      {card.is_foil && <View style={styles.foilDot} />}
    </TouchableOpacity>
  );
}

export default function BattleScreen() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>('deck_builder');
  const [deck, setDeck] = useState<(CollectionCard | null)[]>([null, null, null, null, null]);
  const [pickingSlot, setPickingSlot] = useState<number | null>(null);
  const [battleResult, setBattleResult] = useState<BattleResult | null>(null);
  const [queueId, setQueueId] = useState<string | null>(null);

  const pulseOpacity = useSharedValue(1);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulseOpacity.value }));

  useEffect(() => {
    if (phase === 'queuing') {
      pulseOpacity.value = withRepeat(
        withSequence(withTiming(0.4, { duration: 800 }), withTiming(1, { duration: 800 })),
        -1,
        true,
      );
    } else {
      pulseOpacity.value = withTiming(1, { duration: 200 });
    }
  }, [phase]);

  const { data: collection } = useQuery({
    queryKey: ['collection_cards', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_collection')
        .select(`
          id, is_foil,
          cards_pool!inner (
            video_id, title, thumbnail_url, rarity_tier,
            calculated_atk, calculated_def
          )
        `)
        .eq('user_id', user!.id)
        .limit(100);
      if (error) throw error;
      return (data ?? []).map((row: any) => ({
        id: row.id as string,
        is_foil: row.is_foil as boolean,
        video_id: row.cards_pool.video_id as string,
        title: row.cards_pool.title as string,
        thumbnail_url: row.cards_pool.thumbnail_url as string,
        rarity_tier: row.cards_pool.rarity_tier as string,
        calculated_atk: row.cards_pool.calculated_atk as number,
        calculated_def: row.cards_pool.calculated_def as number,
      })) as CollectionCard[];
    },
    enabled: !!user,
  });

  const { data: userElo } = useQuery({
    queryKey: ['user_elo', user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from('users')
        .select('elo_rating, username')
        .eq('id', user!.id)
        .single();
      return data as { elo_rating: number; username: string };
    },
    enabled: !!user,
  });

  const queueMutation = useMutation({
    mutationFn: async () => {
      // Insert into battle_queue (simple table), then poll for match
      const { data, error } = await supabase
        .from('battle_queue')
        .insert({ user_id: user!.id, deck: deck.map((c) => c?.id ?? null) })
        .select('id')
        .single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: (id) => {
      setQueueId(id);
      setPhase('queuing');
    },
    onError: (e: Error) => Alert.alert('Queue Error', e.message),
  });

  // Poll for a match while in queue
  useEffect(() => {
    if (phase !== 'queuing' || !queueId) return;

    const interval = setInterval(async () => {
      const { data } = await supabase
        .from('battle_queue')
        .select('matched_with, match_id')
        .eq('id', queueId)
        .single();

      if (data?.matched_with && data?.match_id) {
        clearInterval(interval);
        // Trigger the battle
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch(`${SUPABASE_URL}/functions/v1/handleBattle`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.access_token ?? ''}`,
          },
          body: JSON.stringify({
            player_id: user!.id,
            opponent_id: data.matched_with,
            round_cards: {
              player: deck.filter(Boolean).map((c) => c!.id),
              opponent: [],  // server fetches opponent's deck from match_id
            },
          }),
        });
        const json = await res.json();
        if (json.success) {
          queryClient.invalidateQueries({ queryKey: ['user_elo', user?.id] });
          setBattleResult(json);
          setPhase('result');
          Haptics.notificationAsync(
            json.winner_id === user?.id
              ? Haptics.NotificationFeedbackType.Success
              : Haptics.NotificationFeedbackType.Warning,
          );
        }
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [phase, queueId]);

  function selectCardForSlot(slot: number, card: CollectionCard) {
    const newDeck = [...deck];
    newDeck[slot] = card;
    setDeck(newDeck);
    setPickingSlot(null);
  }

  function removeCardFromSlot(slot: number) {
    const newDeck = [...deck];
    newDeck[slot] = null;
    setDeck(newDeck);
  }

  function handleQueueUp() {
    const filledSlots = deck.filter(Boolean);
    if (filledSlots.length !== 5) {
      Alert.alert('Incomplete Deck', 'Select 5 cards to enter the queue.');
      return;
    }
    queueMutation.mutate();
  }

  function handleLeaveQueue() {
    if (queueId) {
      supabase.from('battle_queue').delete().eq('id', queueId);
    }
    setQueueId(null);
    setPhase('deck_builder');
  }

  // ── Card picker overlay ──────────────────────────────────────────────
  if (pickingSlot !== null) {
    const usedIds = deck.filter(Boolean).map((c) => c!.id);
    const available = (collection ?? []).filter((c) => !usedIds.includes(c.id) || deck[pickingSlot]?.id === c.id);
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.pickerHeader}>
          <Text style={styles.pickerTitle}>Select Card for Slot {pickingSlot + 1}</Text>
          <TouchableOpacity onPress={() => setPickingSlot(null)}>
            <Text style={styles.pickerCancel}>Cancel</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.pickerGrid}>
          {available.map((card) => {
            const color = RARITY_COLORS[card.rarity_tier] ?? '#888';
            return (
              <TouchableOpacity
                key={card.id}
                style={[styles.pickerCard, { borderColor: color }]}
                onPress={() => selectCardForSlot(pickingSlot, card)}
              >
                <Image source={{ uri: card.thumbnail_url }} style={styles.pickerThumb} />
                <Text style={styles.pickerCardTitle} numberOfLines={1}>{card.title}</Text>
                <View style={[styles.pickerRarity, { backgroundColor: color }]}>
                  <Text style={styles.pickerRarityText}>{card.rarity_tier}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ── Battle result ────────────────────────────────────────────────────
  if (phase === 'result' && battleResult) {
    const won = battleResult.winner_id === user?.id;
    const isDraw = battleResult.is_draw;
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.resultContent}>
          <Text style={[styles.resultTitle, { color: isDraw ? '#f5c542' : won ? '#34d399' : '#f87171' }]}>
            {isDraw ? 'Draw!' : won ? 'Victory!' : 'Defeat'}
          </Text>
          <Text style={styles.resultScore}>
            {battleResult.player_score} – {battleResult.opponent_score}
          </Text>
          <Text style={styles.eloDelta}>
            Elo {battleResult.elo_delta >= 0 ? '+' : ''}{battleResult.elo_delta} → {battleResult.player_new_elo}
          </Text>

          <View style={styles.roundLog}>
            {battleResult.rounds.map((r) => (
              <View key={r.round} style={styles.roundRow}>
                <Text style={styles.roundCondition}>{CONDITION_LABELS[r.condition] ?? r.condition}</Text>
                <Text style={[
                  styles.roundWinner,
                  r.round_winner === 'player' ? styles.roundWin
                    : r.round_winner === 'opponent' ? styles.roundLoss
                    : styles.roundDraw,
                ]}>
                  {r.round_winner === 'player' ? 'Win' : r.round_winner === 'opponent' ? 'Loss' : 'Draw'}
                </Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={styles.rematchBtn}
            onPress={() => { setBattleResult(null); setDeck([null, null, null, null, null]); setPhase('deck_builder'); }}
          >
            <Text style={styles.rematchBtnText}>Back to Deck Builder</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ── Queuing ──────────────────────────────────────────────────────────
  if (phase === 'queuing') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.queuingContainer}>
          <Animated.Text style={[styles.queuingText, pulseStyle]}>
            Searching for opponent...
          </Animated.Text>
          <ActivityIndicator color="#f87171" style={{ marginTop: 20 }} />
          <TouchableOpacity style={styles.leaveQueueBtn} onPress={handleLeaveQueue}>
            <Text style={styles.leaveQueueText}>Leave Queue</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── Deck builder ─────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.header}>Algorithm Clash</Text>
        {userElo && (
          <Text style={styles.eloText}>Elo: {userElo.elo_rating}</Text>
        )}

        <Text style={styles.sectionTitle}>Your Battle Deck</Text>
        <View style={styles.deckRow}>
          {deck.map((card, i) => (
            <DeckSlot
              key={i}
              card={card}
              onSelect={() => setPickingSlot(i)}
              onRemove={() => removeCardFromSlot(i)}
            />
          ))}
        </View>

        <Text style={styles.deckHint}>
          {deck.filter(Boolean).length} / 5 cards selected
        </Text>

        <TouchableOpacity
          style={[styles.queueBtn, deck.filter(Boolean).length < 5 && styles.queueBtnDisabled]}
          onPress={handleQueueUp}
          disabled={deck.filter(Boolean).length < 5}
        >
          <Text style={styles.queueBtnText}>Queue Up</Text>
        </TouchableOpacity>

        <View style={styles.conditionsBox}>
          <Text style={styles.conditionsTitle}>Win Conditions</Text>
          {Object.entries(CONDITION_LABELS).map(([key, label]) => (
            <Text key={key} style={styles.conditionItem}>{label}</Text>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  content: { padding: 20 },
  header: { color: '#f87171', fontSize: 28, fontWeight: '900', marginBottom: 4 },
  eloText: { color: '#888', fontSize: 13, marginBottom: 20 },

  sectionTitle: { color: '#fff', fontWeight: '700', fontSize: 16, marginBottom: 12 },
  deckRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  deckSlotEmpty: {
    width: 58, height: 80, borderRadius: 10,
    borderWidth: 2, borderColor: '#2a2a4a', borderStyle: 'dashed',
    justifyContent: 'center', alignItems: 'center',
  },
  deckSlotPlus: { color: '#444', fontSize: 24 },
  deckSlotFilled: {
    width: 58, height: 80, borderRadius: 10,
    borderWidth: 2, overflow: 'hidden',
  },
  deckSlotThumb: { width: 58, height: 80 },
  foilDot: {
    position: 'absolute', bottom: 4, right: 4,
    width: 8, height: 8, borderRadius: 4, backgroundColor: '#8b5cf6',
  },

  deckHint: { color: '#666', fontSize: 12, marginBottom: 16 },

  queueBtn: {
    backgroundColor: '#f87171',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 24,
  },
  queueBtnDisabled: { opacity: 0.4 },
  queueBtnText: { color: '#000', fontWeight: '800', fontSize: 16 },

  conditionsBox: {
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#2a2a4a',
  },
  conditionsTitle: { color: '#888', fontSize: 12, fontWeight: '700', marginBottom: 8 },
  conditionItem: { color: '#ccc', fontSize: 13, marginBottom: 4 },

  // Queuing
  queuingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  queuingText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  leaveQueueBtn: { marginTop: 32, paddingHorizontal: 20, paddingVertical: 10 },
  leaveQueueText: { color: '#f87171', fontSize: 14 },

  // Result
  resultContent: { padding: 24, alignItems: 'center' },
  resultTitle: { fontSize: 40, fontWeight: '900', marginBottom: 8 },
  resultScore: { color: '#fff', fontSize: 28, fontWeight: '700', marginBottom: 4 },
  eloDelta: { color: '#888', fontSize: 14, marginBottom: 24 },
  roundLog: { width: '100%', gap: 8, marginBottom: 24 },
  roundRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    backgroundColor: '#1a1a2e', borderRadius: 8, padding: 12,
  },
  roundCondition: { color: '#ccc', fontSize: 13 },
  roundWinner: { fontWeight: '700', fontSize: 13 },
  roundWin: { color: '#34d399' },
  roundLoss: { color: '#f87171' },
  roundDraw: { color: '#f5c542' },
  rematchBtn: {
    backgroundColor: '#f87171',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  rematchBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },

  // Picker
  pickerHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    padding: 16, borderBottomWidth: 1, borderBottomColor: '#2a2a4a',
  },
  pickerTitle: { color: '#fff', fontWeight: '700', fontSize: 16 },
  pickerCancel: { color: '#f87171', fontSize: 14 },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 10, gap: 8 },
  pickerCard: {
    width: 100, borderRadius: 10, overflow: 'hidden',
    backgroundColor: '#1a1a2e', borderWidth: 1,
  },
  pickerThumb: { width: 100, height: 56 },
  pickerCardTitle: { color: '#fff', fontSize: 10, padding: 4, paddingBottom: 2 },
  pickerRarity: { margin: 4, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, alignSelf: 'flex-start' },
  pickerRarityText: { color: '#fff', fontWeight: '800', fontSize: 9 },
});
