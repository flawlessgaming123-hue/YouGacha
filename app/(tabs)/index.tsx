import { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withRepeat,
} from 'react-native-reanimated';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useGameAudio } from '@/hooks/useGameAudio';
import type { BannerType } from '@/lib/gacha';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

interface BannerConfig {
  type: BannerType;
  label: string;
  description: string;
  accent: string;
  bg: string;
  rates: string;
}

const BANNERS: BannerConfig[] = [
  {
    type: 'standard',
    label: 'Standard',
    description: 'All categories. Classic pull rates.',
    accent: '#f5c542',
    bg: '#1a1600',
    rates: '50% N · 30% R · 15% SR · 4% UR · 1% LM',
  },
  {
    type: 'gaming',
    label: 'Gaming',
    description: 'Gaming videos only. Boosted SR/UR.',
    accent: '#7c3aed',
    bg: '#120820',
    rates: '44% N · 30% R · 19% SR · 6% UR · 1% LM',
  },
  {
    type: 'music',
    label: 'Music',
    description: 'Music videos only. Boosted SR/UR.',
    accent: '#ec4899',
    bg: '#200818',
    rates: '44% N · 30% R · 19% SR · 6% UR · 1% LM',
  },
  {
    type: 'vintage',
    label: 'Vintage',
    description: 'Pre-2015 uploads. Boosted R/SR.',
    accent: '#10b981',
    bg: '#001208',
    rates: '39% N · 35% R · 20% SR · 5% UR · 1% LM',
  },
];

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = SCREEN_WIDTH * 0.75;
const CARD_HEIGHT = CARD_WIDTH * 1.4;

function BannerCard({
  banner,
  packCount,
  onPull,
  pulling,
}: {
  banner: BannerConfig;
  packCount: number;
  onPull: () => void;
  pulling: boolean;
}) {
  const shakeX = useSharedValue(0);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));

  function startShake() {
    shakeX.value = withRepeat(
      withSequence(
        withTiming(-8, { duration: 60 }),
        withTiming(8, { duration: 60 }),
      ),
      -1,
      true,
    );
  }

  function stopShake() {
    shakeX.value = withTiming(0, { duration: 100 });
  }

  const handlePress = useCallback(() => {
    startShake();
    onPull();
  }, [onPull]);

  // Stop shake when pull finishes
  if (!pulling) {
    shakeX.value = withTiming(0, { duration: 100 });
  }

  return (
    <View style={[styles.bannerCard, { backgroundColor: banner.bg, width: CARD_WIDTH, height: CARD_HEIGHT }]}>
      <View style={[styles.bannerAccentBar, { backgroundColor: banner.accent }]} />

      <View style={styles.bannerContent}>
        <Text style={[styles.bannerLabel, { color: banner.accent }]}>{banner.label}</Text>
        <Text style={styles.bannerDescription}>{banner.description}</Text>
        <Text style={styles.bannerRates}>{banner.rates}</Text>

        <View style={styles.spacer} />

        {/* Pack count badge */}
        <View style={[styles.packBadge, { borderColor: banner.accent }]}>
          <Text style={[styles.packBadgeCount, { color: banner.accent }]}>{packCount}</Text>
          <Text style={styles.packBadgeLabel}>packs</Text>
        </View>

        {packCount > 0 ? (
          <Animated.View style={animStyle}>
            <TouchableOpacity
              style={[styles.pullButton, { backgroundColor: banner.accent }]}
              onPress={handlePress}
              disabled={pulling}
              activeOpacity={0.85}
            >
              {pulling ? (
                <ActivityIndicator color="#000" />
              ) : (
                <Text style={styles.pullButtonText}>Open Pack</Text>
              )}
            </TouchableOpacity>
          </Animated.View>
        ) : (
          <View style={[styles.noPacks, { borderColor: banner.accent }]}>
            <Text style={[styles.noPacksText, { color: banner.accent }]}>No packs remaining</Text>
          </View>
        )}
      </View>
    </View>
  );
}

export default function GachaHubScreen() {
  const { user } = useAuthStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [activePullBanner, setActivePullBanner] = useState<BannerType | null>(null);
  const audio = useGameAudio();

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

  const pullMutation = useMutation({
    mutationFn: async (bannerType: BannerType) => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/pullPack`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token ?? ANON_KEY}`,
        },
        body: JSON.stringify({ user_id: user!.id, banner_type: bannerType }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error ?? 'pull_failed');
      return json.cards as unknown[];
    },
    onSuccess: (cards, bannerType) => {
      queryClient.invalidateQueries({ queryKey: ['user', user?.id] });
      setActivePullBanner(null);
      router.push({ pathname: '/pack-opening', params: { cards: JSON.stringify(cards) } });
    },
    onError: () => {
      setActivePullBanner(null);
    },
  });

  function handlePull(bannerType: BannerType) {
    setActivePullBanner(bannerType);
    audio.playPackShake();
    pullMutation.mutate(bannerType);
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.header}>Gacha Hub</Text>
        <TouchableOpacity onPress={() => router.push('/settings')} style={styles.settingsBtn}>
          <Text style={styles.settingsIcon}>⚙</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.subheader}>{packCount} packs available</Text>

      <FlatList
        data={BANNERS}
        keyExtractor={(item) => item.type}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_WIDTH + 20}
        decelerationRate="fast"
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <BannerCard
            banner={item}
            packCount={packCount}
            onPull={() => handlePull(item.type)}
            pulling={activePullBanner === item.type && pullMutation.isPending}
          />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 20,
  },
  header: {
    color: '#f5c542',
    fontSize: 28,
    fontWeight: '900',
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  settingsBtn: { paddingTop: 8 },
  settingsIcon: { color: '#888', fontSize: 22 },
  subheader: {
    color: '#666',
    fontSize: 13,
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  list: {
    paddingHorizontal: 20,
    gap: 20,
    alignItems: 'center',
  },
  bannerCard: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#2a2a3a',
  },
  bannerAccentBar: {
    height: 4,
    width: '100%',
  },
  bannerContent: {
    flex: 1,
    padding: 20,
  },
  bannerLabel: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 1,
  },
  bannerDescription: {
    color: '#aaa',
    fontSize: 13,
    marginTop: 6,
  },
  bannerRates: {
    color: '#666',
    fontSize: 11,
    marginTop: 8,
    fontFamily: 'monospace',
  },
  spacer: { flex: 1 },
  packBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: 'flex-start',
    marginBottom: 12,
  },
  packBadgeCount: {
    fontSize: 22,
    fontWeight: '900',
  },
  packBadgeLabel: {
    color: '#888',
    fontSize: 12,
  },
  pullButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  pullButtonText: {
    color: '#000',
    fontWeight: '700',
    fontSize: 16,
  },
  noPacks: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    opacity: 0.5,
  },
  noPacksText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
