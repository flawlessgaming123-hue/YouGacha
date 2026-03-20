/**
 * Forge screen — accessible from the collection when a user has 5+ standard
 * copies of the same video. Consumes 5 standard cards → 1 foil with +10% BST.
 */
import { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withDelay,
  withRepeat,
  runOnJS,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import ConfettiBurst from '@/components/ConfettiBurst';

const RARITY_COLORS: Record<string, string> = {
  N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

export default function ForgeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ video_id: string; title: string; thumbnail_url: string; rarity_tier: string; atk: string; def: string }>();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const [phase, setPhase] = useState<'preview' | 'forging' | 'done'>('preview');
  const [showConfetti, setShowConfetti] = useState(false);

  // Merge animation: 5 card icons converge to center
  const cardOffsets = [
    useSharedValue(-120), useSharedValue(-60),
    useSharedValue(0),
    useSharedValue(60), useSharedValue(120),
  ];
  const cardOpacities = cardOffsets.map(() => useSharedValue(1));
  const resultScale = useSharedValue(0);
  const resultOpacity = useSharedValue(0);
  const glowPulse = useSharedValue(1);

  const atk = parseInt(params.atk ?? '500');
  const def = parseInt(params.def ?? '300');
  const foilAtk = Math.round(atk * 1.1);
  const foilDef = Math.round(def * 1.1);
  const color = RARITY_COLORS[params.rarity_tier ?? 'N'] ?? '#888';

  const forgeMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('forge_foil', {
        p_video_id: params.video_id,
        p_user_id: user!.id,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['collection', user?.id] });
    },
    onError: (e: Error) => {
      Alert.alert('Forge Failed', e.message);
      router.back();
    },
  });

  function startForgeAnimation() {
    setPhase('forging');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    // Trigger server call immediately (optimistic — animation plays regardless)
    forgeMutation.mutate();

    // Phase 1: cards converge over 600ms
    for (let i = 0; i < 5; i++) {
      cardOffsets[i]!.value = withTiming(0, { duration: 600 });
      cardOpacities[i]!.value = withDelay(500, withTiming(0, { duration: 200 }));
    }

    // Phase 2: result card appears after 800ms
    resultOpacity.value = withDelay(800, withTiming(1, { duration: 400 }));
    resultScale.value = withDelay(800, withSequence(
      withTiming(1.2, { duration: 300 }),
      withTiming(1.0, { duration: 200 }),
    ));

    // Phase 3: glow pulse
    glowPulse.value = withDelay(1000, withRepeat(
      withSequence(withTiming(1.1, { duration: 600 }), withTiming(1, { duration: 600 })),
      3,
      true,
    ));

    // Transition to done after animation
    setTimeout(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      setPhase('done');
      setShowConfetti(true);
    }, 1600);
  }

  const resultStyle = useAnimatedStyle(() => ({
    opacity: resultOpacity.value,
    transform: [{ scale: resultScale.value }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: glowPulse.value }],
  }));

  if (phase === 'done') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.doneContainer}>
          <Animated.View style={[glowStyle]}>
            <View style={[styles.foilCard, { borderColor: color }]}>
              <View style={[styles.foilBanner, { backgroundColor: color }]}>
                <Text style={styles.foilBannerText}>✦ FOIL</Text>
              </View>
              <Image source={{ uri: params.thumbnail_url }} style={styles.foilThumb} />
              <View style={styles.foilInfo}>
                <Text style={styles.foilTitle} numberOfLines={2}>{params.title}</Text>
                <View style={styles.statsRow}>
                  <Text style={styles.stat}>ATK {foilAtk}</Text>
                  <Text style={styles.stat}>DEF {foilDef}</Text>
                  <Text style={styles.statBoost}>(+10%)</Text>
                </View>
              </View>
            </View>
          </Animated.View>

          <Text style={styles.doneTitle}>Forge Complete!</Text>
          <Text style={styles.doneSubtitle}>5 standard copies → 1 Foil card</Text>

          <TouchableOpacity style={styles.doneBtn} onPress={() => router.back()}>
            <Text style={styles.doneBtnText}>View Collection</Text>
          </TouchableOpacity>
        </View>

        {showConfetti && (
          <ConfettiBurst onDone={() => setShowConfetti(false)} />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.header}>Forge into Foil</Text>
        <Text style={styles.subheader}>Consume 5 standard copies → 1 Foil (+10% BST)</Text>

        {/* The 5 input cards */}
        {phase === 'preview' && (
          <View style={styles.inputCards}>
            {Array(5).fill(null).map((_, i) => (
              <View key={i} style={[styles.inputCard, { borderColor: color }]}>
                <Image source={{ uri: params.thumbnail_url }} style={styles.inputThumb} />
                <Text style={styles.inputCardNum}>#{i + 1}</Text>
              </View>
            ))}
          </View>
        )}

        {phase === 'forging' && (
          <View style={styles.forgingArea}>
            {cardOffsets.map((offset, i) => {
              const animStyle = useAnimatedStyle(() => ({
                transform: [{ translateX: offset.value }],
                opacity: cardOpacities[i]!.value,
              }));
              return (
                <Animated.View key={i} style={[styles.forgingCard, animStyle]}>
                  <Image source={{ uri: params.thumbnail_url }} style={styles.forgingThumb} />
                </Animated.View>
              );
            })}

            <Animated.View style={[styles.resultCard, resultStyle, { borderColor: color }]}>
              <Text style={[styles.resultLabel, { color }]}>✦ FOIL</Text>
            </Animated.View>
          </View>
        )}

        {/* Stats comparison */}
        <View style={styles.statsComparison}>
          <View style={styles.statCol}>
            <Text style={styles.statColLabel}>Before</Text>
            <Text style={styles.statBefore}>ATK {atk}</Text>
            <Text style={styles.statBefore}>DEF {def}</Text>
            <Text style={styles.statBefore}>BST {atk + def}</Text>
          </View>
          <Text style={styles.arrow}>→</Text>
          <View style={styles.statCol}>
            <Text style={styles.statColLabel}>After (Foil)</Text>
            <Text style={[styles.statAfter, { color }]}>ATK {foilAtk}</Text>
            <Text style={[styles.statAfter, { color }]}>DEF {foilDef}</Text>
            <Text style={[styles.statAfter, { color }]}>BST {foilAtk + foilDef}</Text>
          </View>
        </View>

        {phase === 'preview' && (
          <TouchableOpacity style={[styles.forgeBtn, { backgroundColor: color }]} onPress={startForgeAnimation}>
            <Text style={styles.forgeBtnText}>Forge Now</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  content: { padding: 20, alignItems: 'center' },
  header: { color: '#f5c542', fontSize: 26, fontWeight: '900', textAlign: 'center' },
  subheader: { color: '#666', fontSize: 13, textAlign: 'center', marginTop: 4, marginBottom: 24 },

  inputCards: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 24,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  inputCard: {
    width: 60,
    borderWidth: 1,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
  },
  inputThumb: { width: 60, height: 34 },
  inputCardNum: { color: '#888', fontSize: 10, padding: 3 },

  forgingArea: {
    height: 100,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  forgingCard: {
    position: 'absolute',
    width: 50,
    height: 70,
    borderRadius: 6,
    overflow: 'hidden',
  },
  forgingThumb: { width: 50, height: 70 },
  resultCard: {
    position: 'absolute',
    width: 70,
    height: 100,
    borderRadius: 10,
    borderWidth: 2,
    backgroundColor: '#1a1a2e',
    justifyContent: 'center',
    alignItems: 'center',
  },
  resultLabel: { fontWeight: '900', fontSize: 16 },

  statsComparison: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    backgroundColor: '#1a1a2e',
    borderRadius: 14,
    padding: 20,
    width: '100%',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#2a2a4a',
  },
  statCol: { flex: 1, gap: 6 },
  statColLabel: { color: '#666', fontSize: 11, marginBottom: 4 },
  statBefore: { color: '#888', fontWeight: '600', fontSize: 14, fontFamily: 'monospace' },
  statAfter: { fontWeight: '800', fontSize: 14, fontFamily: 'monospace' },
  arrow: { color: '#555', fontSize: 20 },

  forgeBtn: {
    width: '100%',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  forgeBtnText: { color: '#000', fontWeight: '900', fontSize: 16 },

  doneContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 },
  foilCard: {
    width: 200,
    borderRadius: 16,
    borderWidth: 2,
    overflow: 'hidden',
    backgroundColor: '#1a1a2e',
  },
  foilBanner: { paddingVertical: 6, alignItems: 'center' },
  foilBannerText: { color: '#fff', fontWeight: '900', fontSize: 13, letterSpacing: 2 },
  foilThumb: { width: 200, height: 112 },
  foilInfo: { padding: 12 },
  foilTitle: { color: '#fff', fontWeight: '700', fontSize: 13, lineHeight: 18 },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'center' },
  stat: { color: '#f5c542', fontWeight: '700', fontSize: 12, fontFamily: 'monospace' },
  statBoost: { color: '#34d399', fontSize: 11, fontWeight: '600' },

  doneTitle: { color: '#f5c542', fontSize: 28, fontWeight: '900' },
  doneSubtitle: { color: '#888', fontSize: 13 },
  doneBtn: {
    backgroundColor: '#f5c542',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
    marginTop: 8,
  },
  doneBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
});
