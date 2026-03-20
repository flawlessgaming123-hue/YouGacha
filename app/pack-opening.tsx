import { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Image,
  PanResponder,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  withRepeat,
  interpolate,
  Extrapolation,
  runOnJS,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import ConfettiBurst from '@/components/ConfettiBurst';
import { useGameAudio } from '@/hooks/useGameAudio';

const { width: W, height: H } = Dimensions.get('window');

const RARITY_COLORS: Record<string, string> = {
  N: '#888',
  R: '#3b82f6',
  SR: '#8b5cf6',
  UR: '#f59e0b',
  LM: '#ef4444',
};

interface CardItem {
  video_id: string;
  title: string;
  channel_title: string;
  thumbnail_url: string;
  rarity_tier: string;
  calculated_atk: number;
  calculated_def: number;
  is_first_edition: boolean;
}

function FlipCard({
  card,
  isLast,
  onSwipedAway,
  onFlipped,
}: {
  card: CardItem;
  isLast: boolean;
  onSwipedAway: () => void;
  onFlipped?: (rarity: string) => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const flipRotation = useSharedValue(0);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(1);
  const pulseScale = useSharedValue(1);
  const rarity = card.rarity_tier;
  const color = RARITY_COLORS[rarity] ?? '#888';

  // Last card pulse aura
  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  function startPulse() {
    pulseScale.value = withRepeat(
      withSequence(withTiming(1.06, { duration: 600 }), withTiming(1, { duration: 600 })),
      -1,
      true,
    );
  }

  function stopPulse() {
    pulseScale.value = withTiming(1, { duration: 200 });
  }

  const frontStyle = useAnimatedStyle(() => ({
    opacity: interpolate(flipRotation.value, [0, 90], [0, 1], Extrapolation.CLAMP),
    transform: [{ rotateY: `${flipRotation.value}deg` }],
  }));

  const backStyle = useAnimatedStyle(() => ({
    opacity: interpolate(flipRotation.value, [0, 90], [1, 0], Extrapolation.CLAMP),
    transform: [{ rotateY: `${flipRotation.value - 180}deg` }],
  }));

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }],
    opacity: opacity.value,
  }));

  function handleFlip() {
    if (flipped) {
      // Already flipped — swipe away on tap
      swipeAway(1);
      return;
    }
    setFlipped(true);
    flipRotation.value = withTiming(180, { duration: 400 }, () => {
      runOnJS(afterFlip)();
    });

    // Haptics based on rarity
    if (rarity === 'UR' || rarity === 'LM') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } else if (rarity === 'SR') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }

    onFlipped?.(rarity);
    if (isLast) startPulse();
  }

  function afterFlip() {
    // Show video iframe 500ms after flip
    setTimeout(() => setShowVideo(true), 500);
  }

  function swipeAway(direction: 1 | -1) {
    stopPulse();
    translateX.value = withTiming(direction * W * 1.5, { duration: 300 });
    opacity.value = withTiming(0, { duration: 300 }, () => {
      runOnJS(onSwipedAway)();
    });
  }

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => flipped && Math.abs(gs.dx) > 10,
      onPanResponderMove: (_, gs) => {
        translateX.value = gs.dx;
        translateY.value = gs.dy * 0.3;
      },
      onPanResponderRelease: (_, gs) => {
        if (Math.abs(gs.dx) > W * 0.35) {
          swipeAway(gs.dx > 0 ? 1 : -1);
        } else {
          translateX.value = withTiming(0);
          translateY.value = withTiming(0);
        }
      },
    }),
  ).current;

  return (
    <Animated.View style={[styles.cardWrapper, cardStyle]} {...panResponder.panHandlers}>
      <Animated.View style={[StyleSheet.absoluteFill, isLast && styles.lastCardAura, pulseStyle]}>
        {isLast && (
          <View style={[styles.auraRing, { borderColor: color }]} />
        )}
      </Animated.View>

      <TouchableOpacity onPress={handleFlip} activeOpacity={0.95}>
        {/* Card back */}
        <Animated.View style={[styles.card, backStyle, { backgroundColor: '#1a1a2e' }]}>
          <Text style={styles.cardBackLogo}>YouGacha</Text>
          <Text style={styles.cardBackTap}>Tap to reveal</Text>
        </Animated.View>

        {/* Card front */}
        <Animated.View style={[styles.card, frontStyle, StyleSheet.absoluteFill]}>
          <View style={[styles.rarityBadge, { backgroundColor: color }]}>
            <Text style={styles.rarityText}>{rarity}</Text>
          </View>

          {card.is_first_edition && (
            <View style={styles.firstEditionBadge}>
              <Text style={styles.firstEditionText}>1st Ed.</Text>
            </View>
          )}

          <Image
            source={{ uri: card.thumbnail_url }}
            style={styles.thumbnail}
            resizeMode="cover"
          />

          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle} numberOfLines={2}>{card.title}</Text>
            <Text style={styles.cardChannel}>{card.channel_title}</Text>
            <View style={styles.statsRow}>
              <Text style={styles.stat}>ATK {card.calculated_atk}</Text>
              <Text style={styles.stat}>DEF {card.calculated_def}</Text>
            </View>
          </View>

          <Text style={styles.swipeHint}>Swipe to continue →</Text>
        </Animated.View>
      </TouchableOpacity>
    </Animated.View>
  );
}

export default function PackOpeningScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ cards: string }>();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const audio = useGameAudio();

  const cards: CardItem[] = params.cards ? (JSON.parse(params.cards) as CardItem[]) : [];

  const handleSwipedAway = useCallback(() => {
    setCurrentIndex((prev) => prev + 1);
  }, []);

  function handleFlipped(rarity: string) {
    audio.playCardFlip();
    if (rarity === 'UR') {
      audio.playFanfare();
      setShowConfetti(true);
    } else if (rarity === 'LM') {
      audio.playGlitch();
    }
  }

  function handleSkipAll() {
    router.back();
  }

  if (!cards.length || currentIndex >= cards.length) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.doneContainer}>
          <Text style={styles.doneTitle}>Pack Opened!</Text>
          <Text style={styles.doneSubtitle}>{cards.length} cards added to your collection</Text>
          <TouchableOpacity style={styles.doneButton} onPress={() => router.back()}>
            <Text style={styles.doneButtonText}>View Collection</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const card = cards[currentIndex]!;
  const remaining = cards.length - currentIndex;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.counter}>{currentIndex + 1} / {cards.length}</Text>
        <TouchableOpacity onPress={handleSkipAll} style={styles.skipButton}>
          <Text style={styles.skipText}>Skip All</Text>
        </TouchableOpacity>
      </View>

      {/* Stack silhouettes behind current card */}
      {remaining > 1 && (
        <View style={[styles.cardWrapper, styles.stackShadow2]} />
      )}
      {remaining > 2 && (
        <View style={[styles.cardWrapper, styles.stackShadow3]} />
      )}

      <FlipCard
        key={currentIndex}
        card={card}
        isLast={currentIndex === cards.length - 1}
        onSwipedAway={handleSwipedAway}
        onFlipped={handleFlipped}
      />

      {showConfetti && (
        <ConfettiBurst onDone={() => setShowConfetti(false)} />
      )}
    </SafeAreaView>
  );
}

const CARD_W = W * 0.82;
const CARD_H = CARD_W * 1.45;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  counter: { color: '#888', fontSize: 14 },
  skipButton: { paddingHorizontal: 12, paddingVertical: 4 },
  skipText: { color: '#f5c542', fontSize: 14, fontWeight: '600' },

  cardWrapper: {
    width: CARD_W,
    height: CARD_H,
    position: 'absolute',
    top: H * 0.14,
  },
  stackShadow2: {
    transform: [{ translateY: 8 }, { scale: 0.97 }],
    backgroundColor: '#1a1a2e',
    borderRadius: 20,
  },
  stackShadow3: {
    transform: [{ translateY: 16 }, { scale: 0.94 }],
    backgroundColor: '#111128',
    borderRadius: 20,
  },

  card: {
    width: CARD_W,
    height: CARD_H,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#2a2a4a',
    justifyContent: 'center',
    alignItems: 'center',
    backfaceVisibility: 'hidden',
  },
  cardBackLogo: { color: '#f5c542', fontSize: 28, fontWeight: '900', letterSpacing: 2 },
  cardBackTap: { color: '#555', fontSize: 12, marginTop: 8 },

  rarityBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    zIndex: 1,
  },
  rarityText: { color: '#fff', fontWeight: '800', fontSize: 12 },

  firstEditionBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#f5c542',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    zIndex: 1,
  },
  firstEditionText: { color: '#000', fontWeight: '800', fontSize: 11 },

  thumbnail: {
    width: CARD_W,
    height: CARD_W * 0.56,
  },

  cardInfo: {
    flex: 1,
    padding: 14,
    width: '100%',
    justifyContent: 'flex-start',
  },
  cardTitle: { color: '#fff', fontWeight: '700', fontSize: 14, lineHeight: 20 },
  cardChannel: { color: '#888', fontSize: 11, marginTop: 4 },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  stat: { color: '#f5c542', fontWeight: '700', fontSize: 13, fontFamily: 'monospace' },

  swipeHint: {
    color: '#444',
    fontSize: 11,
    paddingBottom: 10,
  },

  lastCardAura: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  auraRing: {
    width: CARD_W + 20,
    height: CARD_H + 20,
    borderRadius: 28,
    borderWidth: 3,
    position: 'absolute',
  },

  doneContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  doneTitle: { color: '#f5c542', fontSize: 32, fontWeight: '900' },
  doneSubtitle: { color: '#888', fontSize: 14 },
  doneButton: {
    backgroundColor: '#f5c542',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
    marginTop: 12,
  },
  doneButtonText: { color: '#000', fontWeight: '700', fontSize: 16 },
});
