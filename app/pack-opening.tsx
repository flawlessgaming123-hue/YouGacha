import { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  PanResponder,
  Animated,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, Redirect } from 'expo-router';
import { usePackStore } from '@/stores/packStore';
import ReAnimated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  withRepeat,
  runOnJS,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Linking } from 'react-native';
import TradingCard from '@/components/TradingCard';

const haptic = {
  light:  () => Platform.OS !== 'web' && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  medium: () => Platform.OS !== 'web' && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  heavy:  () => Platform.OS !== 'web' && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
};
import ConfettiBurst from '@/components/ConfettiBurst';
import { useGameAudio } from '@/hooks/useGameAudio';

const { width: W, height: H } = Dimensions.get('window');
const CARD_W = Math.min(W * 0.82, 380);
const CARD_H = CARD_W * 1.48; // matches TradingCard's designed aspect ratio
const PACK_W = Math.min(W * 0.52, 220);
const PACK_H = PACK_W * 1.6;

const RARITY_COLORS: Record<string, string> = {
  N:  '#888',
  R:  '#3b82f6',
  SR: '#8b5cf6',
  UR: '#f59e0b',
  LM: '#ef4444',
};

interface CardItem {
  video_id: string;
  title: string;
  channel_title?: string;
  channel_name?: string;
  thumbnail_url: string;
  rarity_tier: string;
  calculated_atk: number;
  calculated_def: number;
  is_first_edition: boolean;
  is_foil?: boolean;
  view_count?: number;
  upload_date?: string | null;
}

// ── Pack Rip Animation ────────────────────────────────────────────────────────
function PackRip({ accent, onRipDone }: { accent: string; onRipDone: () => void }) {
  const topY  = useRef(new Animated.Value(0)).current;
  const botY  = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const [ripped, setRipped] = useState(false);

  function doRip() {
    if (ripped) return;
    setRipped(true);
    haptic.heavy();

    Animated.sequence([
      // Quick shake before rip
      Animated.loop(
        Animated.sequence([
          Animated.timing(shake, { toValue: 8,  duration: 40, useNativeDriver: true }),
          Animated.timing(shake, { toValue: -8, duration: 40, useNativeDriver: true }),
        ]),
        { iterations: 4 },
      ),
      // Rip apart
      Animated.parallel([
        Animated.timing(topY,    { toValue: -H * 0.6, duration: 320, useNativeDriver: true }),
        Animated.timing(botY,    { toValue:  H * 0.6, duration: 320, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0,        duration: 320, useNativeDriver: true }),
      ]),
    ]).start(() => onRipDone());
  }

  const shakeStyle = { transform: [{ translateX: shake }] };

  return (
    <TouchableOpacity onPress={doRip} activeOpacity={0.9} style={styles.packRipContainer}>
      <Animated.View style={[{ opacity }, shakeStyle]}>
        {/* Top half */}
        <Animated.View style={{ transform: [{ translateY: topY }] }}>
          <View style={[styles.packHalf, styles.packTop, { borderColor: accent, backgroundColor: '#0d0d18' }]}>
            <View style={[styles.packFoil, { backgroundColor: accent }]} />
            <View style={styles.serratedRow}>
              {Array.from({ length: 14 }).map((_, i) => (
                <View key={i} style={[styles.serratedTooth, { borderBottomColor: '#0d0d18' }]} />
              ))}
            </View>
            <View style={styles.packArtTop}>
              <Text style={[styles.packIcon, { color: accent }]}>▶</Text>
              <Text style={[styles.packName, { color: accent }]}>YouGacha</Text>
            </View>
          </View>
        </Animated.View>

        {/* Tear line */}
        <View style={[styles.tearLine, { borderColor: accent + '55' }]} />

        {/* Bottom half */}
        <Animated.View style={{ transform: [{ translateY: botY }] }}>
          <View style={[styles.packHalf, styles.packBottom, { borderColor: accent, backgroundColor: '#0d0d18' }]}>
            <View style={styles.packArtBottom}>
              <Text style={[styles.packSub, { color: accent + '88' }]}>YouTube Trading Cards</Text>
            </View>
            <View style={[styles.packFoil, { backgroundColor: accent }]} />
          </View>
        </Animated.View>
      </Animated.View>

      {!ripped && (
        <Text style={[styles.tapLabel, { color: accent }]}>▲  TAP TO OPEN  ▲</Text>
      )}
    </TouchableOpacity>
  );
}

// ── Flip Card ─────────────────────────────────────────────────────────────────
function FlipCard({
  card, isLast, onSwipedAway, onFlipped,
}: {
  card: CardItem; isLast: boolean;
  onSwipedAway: () => void; onFlipped?: (rarity: string) => void;
}) {
  const [flipped, setFlipped]     = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const flipRotation              = useSharedValue(0);
  const translateX                = useSharedValue(0);
  const translateY                = useSharedValue(0);
  const opacity                   = useSharedValue(1);
  const pulseScale                = useSharedValue(1);
  const rarity = card.rarity_tier;
  const color  = RARITY_COLORS[rarity] ?? '#888';

  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulseScale.value }] }));

  // Web-safe flip: scaleX squish (1→0→1) with content swap at midpoint.
  // Avoids rotateY which mirrors all child text on web.
  const wrapperFlip = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.abs(Math.cos((flipRotation.value * Math.PI) / 180)) }],
  }));
  const frontStyle = useAnimatedStyle(() => ({ opacity: flipRotation.value >= 90 ? 1 : 0 }));
  const backStyle  = useAnimatedStyle(() => ({ opacity: flipRotation.value >= 90 ? 0 : 1 }));
  const cardStyle  = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }],
    opacity: opacity.value,
  }));

  function handleFlip() {
    if (flipped) { swipeAway(1); return; }
    setFlipped(true);
    flipRotation.value = withTiming(180, { duration: 400 }, () => runOnJS(afterFlip)());
    if (rarity === 'UR' || rarity === 'LM') haptic.heavy();
    else if (rarity === 'SR') haptic.medium();
    else haptic.light();
    onFlipped?.(rarity);
    if (isLast) {
      pulseScale.value = withRepeat(
        withSequence(withTiming(1.06, { duration: 600 }), withTiming(1, { duration: 600 })),
        -1, true,
      );
    }
  }

  function afterFlip() { setShowVideo(true); }

  function swipeAway(direction: 1 | -1) {
    pulseScale.value = withTiming(1, { duration: 200 });
    translateX.value = withTiming(direction * W * 1.5, { duration: 300 });
    opacity.value    = withTiming(0, { duration: 300 }, () => runOnJS(onSwipedAway)());
  }

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => flipped && Math.abs(gs.dx) > 10,
      onPanResponderMove: (_, gs) => {
        translateX.value = gs.dx;
        translateY.value = gs.dy * 0.3;
      },
      onPanResponderRelease: (_, gs) => {
        if (Math.abs(gs.dx) > W * 0.35) swipeAway(gs.dx > 0 ? 1 : -1);
        else { translateX.value = withTiming(0); translateY.value = withTiming(0); }
      },
    }),
  ).current;

  // "Watch on YouTube" button sits on top of the thumbnail inside TradingCard.
  // Header(~19px) + titleRow(~26px) → artFrame starts at ~46px, margins 8px each side.
  const videoTop   = 46;
  const videoLeft  = 9;
  const videoRight = 9;
  const videoH     = (CARD_W - videoLeft - videoRight) * (9 / 16);

  function openYouTube() {
    Linking.openURL(`https://www.youtube.com/watch?v=${card.video_id}`);
  }

  return (
    <ReAnimated.View style={[styles.cardWrapper, cardStyle]} {...panResponder.panHandlers}>
      <ReAnimated.View style={[StyleSheet.absoluteFill, pulseStyle]}>
        {isLast && <View style={[styles.auraRing, { borderColor: color }]} />}
      </ReAnimated.View>

      <TouchableOpacity onPress={handleFlip} activeOpacity={0.95}>
        <ReAnimated.View style={wrapperFlip}>

          {/* ── Card back ── */}
          <ReAnimated.View style={[styles.cardBack, backStyle]}>
            <Text style={styles.cardBackLogo}>YouGacha</Text>
            <Text style={styles.cardBackSub}>YouTube Trading Cards</Text>
            <Text style={styles.cardBackTap}>Tap to reveal</Text>
          </ReAnimated.View>

          {/* ── Card front (TradingCard) ── */}
          <ReAnimated.View style={[frontStyle, StyleSheet.absoluteFill, { borderRadius: 16, overflow: 'hidden' }]}>
            <TradingCard
              videoId={card.video_id}
              title={card.title}
              channelName={card.channel_title ?? card.channel_name}
              thumbnailUrl={card.thumbnail_url}
              rarityTier={card.rarity_tier}
              atk={card.calculated_atk}
              def={card.calculated_def}
              viewCount={card.view_count}
              uploadDate={card.upload_date}
              isFirstEdition={card.is_first_edition}
              isFoil={card.is_foil}
              width={CARD_W}
              height={CARD_H}
            />

            {/* ▶ Watch on YouTube — appears after flip, over the thumbnail area.
                Opens the YouTube app on native / new tab on web. Always works,
                regardless of whether the video allows iframe embedding. */}
            {showVideo && (
              <TouchableOpacity
                onPress={openYouTube}
                activeOpacity={0.85}
                style={[styles.watchBtn, {
                  top: videoTop,
                  left: videoLeft,
                  right: videoRight,
                  height: videoH,
                }]}
              >
                <View style={styles.watchBtnInner}>
                  <View style={styles.ytPlayPill}>
                    <Text style={styles.ytPlayIcon}>▶</Text>
                    <Text style={styles.ytPlayLabel}>Watch on YouTube</Text>
                  </View>
                </View>
              </TouchableOpacity>
            )}

            {/* Swipe hint at bottom */}
            <View style={styles.swipeHintRow}>
              <Text style={styles.swipeHint}>Swipe to continue →</Text>
            </View>
          </ReAnimated.View>

        </ReAnimated.View>
      </TouchableOpacity>
    </ReAnimated.View>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────
type Phase = 'rip' | 'cards' | 'done';

export default function PackOpeningScreen() {
  const router  = useRouter();
  const consumePack = usePackStore(s => s.consumePack);
  const [phase, setPhase]       = useState<Phase>('rip');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const audio = useGameAudio();

  // Consume the one-time pack immediately on mount — clears store so back/refresh gives nothing
  const [packData] = useState(() => consumePack());

  const accent = packData?.accentColor ?? '#f5c542';
  const cards: CardItem[] = (packData?.cards as CardItem[]) ?? [];

  // Redirect home if no pack data (direct navigation / back-navigation / page refresh)
  if (!packData) return <Redirect href="/(tabs)/" />;

  function handleRipDone() {
    audio.playCardFlip();
    setPhase('cards');
  }

  const handleSwipedAway = useCallback(() => {
    setCurrentIndex((prev) => {
      if (prev + 1 >= cards.length) { setPhase('done'); }
      return prev + 1;
    });
  }, [cards.length]);

  function handleFlipped(rarity: string) {
    audio.playCardFlip();
    if (rarity === 'UR') { audio.playFanfare(); setShowConfetti(true); }
    else if (rarity === 'LM') audio.playGlitch();
  }

  // ── Done screen ──
  if (phase === 'done') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.doneContainer}>
          <Text style={styles.doneTitle}>Pack Opened!</Text>
          <Text style={styles.doneSubtitle}>{cards.length} cards added to your collection</Text>
          <TouchableOpacity style={[styles.doneButton, { backgroundColor: accent }]} onPress={() => router.back()}>
            <Text style={styles.doneButtonText}>Back to Hub</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── Rip phase ──
  if (phase === 'rip') {
    return (
      <SafeAreaView style={styles.container}>
        <TouchableOpacity style={styles.skipBtn} onPress={() => router.back()}>
          <Text style={styles.skipText}>✕</Text>
        </TouchableOpacity>
        <PackRip accent={accent} onRipDone={handleRipDone} />
      </SafeAreaView>
    );
  }

  // ── Cards phase ──
  const card = cards[currentIndex];
  if (!card) return null;
  const remaining = cards.length - currentIndex;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.counter}>{currentIndex + 1} / {cards.length}</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.skipBtn}>
          <Text style={styles.skipText}>Skip All</Text>
        </TouchableOpacity>
      </View>

      {remaining > 2 && <View style={[styles.cardWrapper, styles.stackShadow3]} />}
      {remaining > 1 && <View style={[styles.cardWrapper, styles.stackShadow2]} />}

      <FlipCard
        key={currentIndex}
        card={card}
        isLast={currentIndex === cards.length - 1}
        onSwipedAway={handleSwipedAway}
        onFlipped={handleFlipped}
      />

      {showConfetti && <ConfettiBurst onDone={() => setShowConfetti(false)} />}
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f', alignItems: 'center' },

  // Pack rip
  packRipContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 },
  packHalf: { width: PACK_W, borderLeftWidth: 1.5, borderRightWidth: 1.5, overflow: 'hidden' },
  packTop:  { height: PACK_H * 0.42, borderTopWidth: 1.5, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  packBottom: { height: PACK_H * 0.42, borderBottomWidth: 1.5, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  packFoil: { width: '100%', height: 7 },
  serratedRow: { flexDirection: 'row', width: '100%', height: 10 },
  serratedTooth: {
    flex: 1, height: 0,
    borderBottomWidth: 10,
    borderLeftWidth: 5, borderRightWidth: 5,
    borderLeftColor: 'transparent', borderRightColor: 'transparent',
  },
  packArtTop: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  packArtBottom: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  packIcon: { fontSize: 36 },
  packName: { fontSize: 18, fontWeight: '900', letterSpacing: 2 },
  packSub:  { fontSize: 10, letterSpacing: 1 },
  tearLine: { width: PACK_W, height: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  tapLabel: { fontSize: 13, fontWeight: '700', letterSpacing: 3, marginTop: 8 },

  // Header
  header: {
    flexDirection: 'row', justifyContent: 'space-between',
    width: '100%', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16,
  },
  counter:  { color: '#888', fontSize: 14 },
  skipBtn:  { position: 'absolute', top: 12, right: 20, padding: 8 },
  skipText: { color: '#f5c542', fontSize: 14, fontWeight: '600' },

  // Cards
  cardWrapper:  { width: CARD_W, height: CARD_H, position: 'absolute', top: H * 0.12 },
  stackShadow2: { transform: [{ translateY: 8 }, { scale: 0.97 }], backgroundColor: '#1a1a2e', borderRadius: 16 },
  stackShadow3: { transform: [{ translateY: 16 }, { scale: 0.94 }], backgroundColor: '#111128', borderRadius: 16 },

  // Back face
  cardBack: {
    width: CARD_W, height: CARD_H, borderRadius: 16, overflow: 'hidden',
    borderWidth: 1.5, borderColor: '#2a2a4a', backgroundColor: '#1a1a2e',
    justifyContent: 'center', alignItems: 'center', gap: 8,
  },
  cardBackLogo: { color: '#f5c542', fontSize: 28, fontWeight: '900', letterSpacing: 2 },
  cardBackSub:  { color: '#333', fontSize: 11, letterSpacing: 1 },
  cardBackTap:  { color: '#444', fontSize: 12, marginTop: 8 },

  // "Watch on YouTube" overlay button (positioned over thumbnail)
  watchBtn: {
    position: 'absolute',
    borderRadius: 5,
    overflow: 'hidden',
    zIndex: 20,
  },
  watchBtnInner: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ytPlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ff0000',
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 6,
  },
  ytPlayIcon:  { color: '#fff', fontSize: 16 },
  ytPlayLabel: { color: '#fff', fontWeight: '700', fontSize: 14, letterSpacing: 0.3 },

  // Swipe hint overlaid at card bottom
  swipeHintRow: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    alignItems: 'center', paddingVertical: 6,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  swipeHint: { color: '#555', fontSize: 11 },

  auraRing: { width: CARD_W + 20, height: CARD_H + 20, borderRadius: 24, borderWidth: 3, position: 'absolute', top: -10, left: -10 },

  // Done
  doneContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  doneTitle:   { color: '#f5c542', fontSize: 32, fontWeight: '900' },
  doneSubtitle: { color: '#888', fontSize: 14 },
  doneButton: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 32, marginTop: 12 },
  doneButtonText: { color: '#000', fontWeight: '700', fontSize: 16 },
});
