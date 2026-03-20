import { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Animated,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { usePackStore } from '@/stores/packStore';
import type { BannerType } from '@/lib/gacha';
import BoosterPackSVG from '@/components/BoosterPackSVG';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

const { width: SW } = Dimensions.get('window');
const PACK_W = Math.min(SW * 0.60, 260);
const PACK_H = PACK_W * 1.636; // matches SVG 220:360 ratio

interface BannerConfig {
  type: BannerType;
  label: string;
  accent: string;
  bg: string;
}

const BANNERS: BannerConfig[] = [
  { type: 'standard', label: 'Standard', accent: '#f5c542', bg: '#1a1600' },
  { type: 'gaming',   label: 'Gaming',   accent: '#7c3aed', bg: '#120820' },
  { type: 'music',    label: 'Music',    accent: '#ec4899', bg: '#200818' },
  { type: 'vintage',  label: 'Vintage',  accent: '#10b981', bg: '#001208' },
];

const BANNER_RATES: Record<BannerType, string> = {
  standard: '50% N · 30% R · 15% SR · 4% UR · 1% LM',
  gaming:   '44% N · 30% R · 19% SR · 6% UR · 1% LM',
  music:    '44% N · 30% R · 19% SR · 6% UR · 1% LM',
  vintage:  '39% N · 35% R · 20% SR · 5% UR · 1% LM',
};

/** SVG-style booster pack rendered with Views */
function BoosterPack({ accent, bg, shakeAnim }: { accent: string; bg: string; shakeAnim: Animated.Value }) {
  const translateX = shakeAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: [-10, 10],
  });

  return (
    <Animated.View style={[styles.packWrapper, { transform: [{ translateX }] }]}>
      {/* Pack body */}
      <View style={[styles.pack, { backgroundColor: bg, borderColor: accent }]}>
        {/* Top foil strip */}
        <View style={[styles.packFoilTop, { backgroundColor: accent }]} />

        {/* Serrated top edge */}
        <View style={styles.serratedRow}>
          {Array.from({ length: 12 }).map((_, i) => (
            <View key={i} style={[styles.serratedTop, { borderBottomColor: bg }]} />
          ))}
        </View>

        {/* Center art */}
        <View style={styles.packArt}>
          <Text style={[styles.packArtIcon, { color: accent }]}>▶</Text>
          <Text style={[styles.packTitle, { color: accent }]}>YouGacha</Text>
          <Text style={[styles.packSubtitle, { color: accent + '99' }]}>YouTube Trading Cards</Text>
        </View>

        {/* Holographic shine bar */}
        <View style={[styles.packShine, { backgroundColor: accent + '22' }]} />

        {/* Serrated bottom edge */}
        <View style={styles.serratedRow}>
          {Array.from({ length: 12 }).map((_, i) => (
            <View key={i} style={[styles.serratedBottom, { borderTopColor: bg }]} />
          ))}
        </View>

        {/* Bottom foil strip */}
        <View style={[styles.packFoilBottom, { backgroundColor: accent }]} />
      </View>
    </Animated.View>
  );
}

export default function GachaHubScreen() {
  const { user } = useAuthStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [activeBanner, setActiveBanner] = useState<BannerType>('standard');
  const [pulling, setPulling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const setPendingPack = usePackStore(s => s.setPendingPack);

  const banner = BANNERS.find(b => b.type === activeBanner)!;

  const { data: userData } = useQuery({
    queryKey: ['user', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('users')
        .select('daily_packs')
        .eq('id', user!.id)
        .single();
      if (error) throw error;
      return data as { daily_packs: number };
    },
    enabled: !!user,
  });

  const packCount = userData?.daily_packs ?? 0;

  function startShake() {
    Animated.loop(
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 1, duration: 60, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -1, duration: 60, useNativeDriver: true }),
      ]),
    ).start();
  }

  function stopShake() {
    shakeAnim.stopAnimation();
    Animated.timing(shakeAnim, { toValue: 0, duration: 80, useNativeDriver: true }).start();
  }

  const pullMutation = useMutation({
    mutationFn: async (bannerType: BannerType) => {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/pullPack`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${ANON_KEY}`,
          'apikey': ANON_KEY,
        },
        body: JSON.stringify({ user_id: user!.id, banner_type: bannerType }),
      });
      const text = await res.text();
      let json: Record<string, unknown>;
      try { json = JSON.parse(text) as Record<string, unknown>; }
      catch { throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`); }
      if (!json['success']) throw new Error((json['error'] as string) ?? `HTTP ${res.status}`);
      return json['cards'] as unknown[];
    },
    onSuccess: (cards) => {
      queryClient.invalidateQueries({ queryKey: ['user', user?.id] });
      setPulling(false);
      stopShake();
      // Store in one-time Zustand store — NOT in URL params (prevents bookmark cheating)
      setPendingPack(cards as never[], banner.accent);
      router.push('/pack-opening');
    },
    onError: (e: Error) => {
      setPulling(false);
      stopShake();
      setErrorMsg(e.message);
    },
  });

  const handleOpen = useCallback(() => {
    if (packCount < 1 || pulling) return;
    setPulling(true);
    startShake();
    pullMutation.mutate(activeBanner);
  }, [packCount, pulling, activeBanner]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* ── Header ── */}
        <View style={styles.header}>
          <Text style={styles.title}>GACHA HUB</Text>
          <TouchableOpacity onPress={() => router.push('/settings')} style={styles.settingsBtn}>
            <Text style={styles.settingsIcon}>⚙</Text>
          </TouchableOpacity>
        </View>

        {/* ── Pack counter pill ── */}
        <View style={[styles.counterPill, { borderColor: banner.accent }]}>
          <Text style={[styles.counterText, { color: banner.accent }]}>
            DAILY PACKS: <Text style={styles.counterBold}>{packCount}</Text> / 10
          </Text>
        </View>
        <Text style={styles.counterSub}>
          {packCount >= 10 ? 'Packs full' : packCount === 0 ? 'No packs — resets at midnight UTC' : `${10 - packCount} packs used today`}
        </Text>

        {/* ── Booster pack ── */}
        <TouchableOpacity
          onPress={handleOpen}
          disabled={packCount < 1 || pulling}
          activeOpacity={0.9}
          style={{ opacity: packCount < 1 ? 0.45 : 1 }}
        >
          <BoosterPackSVG
            width={PACK_W}
            height={PACK_H}
            accentColor={banner.accent}
            shakeAnim={shakeAnim}
          />
        </TouchableOpacity>

        {/* ── Error display ── */}
        {errorMsg && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠ {errorMsg}</Text>
            <TouchableOpacity onPress={() => setErrorMsg(null)}>
              <Text style={styles.errorDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Tap to open label ── */}
        {packCount > 0 ? (
          <View style={styles.tapRow}>
            {pulling ? (
              <ActivityIndicator color={banner.accent} />
            ) : (
              <Text style={[styles.tapText, { color: banner.accent }]}>▲  TAP TO OPEN  ▲</Text>
            )}
          </View>
        ) : (
          <Text style={[styles.noPacksText, { color: banner.accent }]}>No packs remaining today</Text>
        )}

        {/* ── Banner selector tabs ── */}
        <View style={styles.tabRow}>
          {BANNERS.map((b) => (
            <TouchableOpacity
              key={b.type}
              style={[
                styles.tab,
                activeBanner === b.type && { borderBottomColor: b.accent, borderBottomWidth: 2 },
              ]}
              onPress={() => setActiveBanner(b.type)}
            >
              <Text style={[styles.tabText, activeBanner === b.type && { color: b.accent }]}>
                {b.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ── Pull rates ── */}
        <Text style={styles.rates}>{BANNER_RATES[activeBanner]}</Text>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  scroll: { alignItems: 'center', paddingBottom: 40 },

  header: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 4,
  },
  title: { color: '#f5c542', fontSize: 22, fontWeight: '900', letterSpacing: 3 },
  settingsBtn: { padding: 4 },
  settingsIcon: { color: '#666', fontSize: 20 },

  counterPill: {
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 8,
    marginTop: 16,
  },
  counterText: { fontSize: 14, fontWeight: '700', letterSpacing: 1 },
  counterBold: { fontSize: 18, fontWeight: '900' },
  counterSub: { color: '#555', fontSize: 12, marginTop: 6, marginBottom: 20 },

  // ── Pack ──────────────────────────────────────────────────────────────────
  packWrapper: { alignItems: 'center' },
  pack: {
    width: PACK_W,
    height: PACK_H,
    borderRadius: 8,
    borderWidth: 1.5,
    overflow: 'hidden',
    alignItems: 'center',
  },
  packFoilTop: { width: '100%', height: 8 },
  packFoilBottom: { width: '100%', height: 8 },
  serratedRow: { flexDirection: 'row', width: '100%', height: 10 },
  serratedTop: {
    flex: 1,
    height: 0,
    borderBottomWidth: 10,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  serratedBottom: {
    flex: 1,
    height: 0,
    borderTopWidth: 10,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  packArt: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  packArtIcon: { fontSize: 48 },
  packTitle: { fontSize: 20, fontWeight: '900', letterSpacing: 2 },
  packSubtitle: { fontSize: 11, letterSpacing: 1 },
  packShine: { width: '80%', height: 2, borderRadius: 2, marginBottom: 8 },

  tapRow: { marginTop: 16, height: 28, justifyContent: 'center' },
  tapText: { fontSize: 13, fontWeight: '700', letterSpacing: 3 },
  noPacksText: { marginTop: 16, fontSize: 13, opacity: 0.5 },

  tabRow: {
    flexDirection: 'row',
    marginTop: 28,
    borderBottomWidth: 1,
    borderBottomColor: '#222',
    width: '90%',
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabText: { color: '#555', fontSize: 13, fontWeight: '600' },

  rates: { color: '#444', fontSize: 11, fontFamily: 'monospace', marginTop: 10, letterSpacing: 0.5 },

  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#2a0a0a', borderWidth: 1, borderColor: '#ef4444', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, marginTop: 12, maxWidth: '90%' },
  errorText: { color: '#ef4444', fontSize: 12, flex: 1 },
  errorDismiss: { color: '#ef4444', fontSize: 16, fontWeight: '700' },
});
