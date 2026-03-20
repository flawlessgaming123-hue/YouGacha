import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withRepeat,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { extractVideoId } from '@/lib/youtube-utils';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';

const RARITY_COLORS: Record<string, string> = {
  N: '#888', R: '#3b82f6', SR: '#8b5cf6', UR: '#f59e0b', LM: '#ef4444',
};

const ERROR_MESSAGES: Record<string, string> = {
  invalid_youtube_url: 'That doesn\'t look like a valid YouTube URL.',
  bot_activity_suspected: 'Bot activity detected — this video was rejected.',
  insufficient_tickets: 'You\'re out of Discovery Tickets.',
  missing_fields: 'Please enter a YouTube URL.',
  youtube_api_error: 'Could not reach YouTube. Try again.',
};

interface MintResult {
  success: boolean;
  is_first_edition: boolean;
  video_id: string;
  title: string;
  channel_title: string;
  thumbnail_url: string;
  rarity_tier: string;
  calculated_atk: number;
  calculated_def: number;
}

export default function DiscoverScreen() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MintResult | null>(null);

  // Reveal animation
  const cardScale = useSharedValue(0);
  const cardOpacity = useSharedValue(0);
  const glowPulse = useSharedValue(1);

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: cardScale.value }],
    opacity: cardOpacity.value,
  }));
  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: glowPulse.value }],
  }));

  const { data: userData } = useQuery({
    queryKey: ['user', user?.id],
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from('users')
        .select('discovery_tickets')
        .eq('id', user!.id)
        .single();
      if (e) throw e;
      return data as { discovery_tickets: number };
    },
    enabled: !!user,
  });

  const tickets = userData?.discovery_tickets ?? 0;

  const mintMutation = useMutation({
    mutationFn: async (youtubeUrl: string) => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/mintCard`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({ youtube_url: youtubeUrl, user_id: user!.id }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error ?? 'mint_failed');
      return json as MintResult;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['user', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['collection', user?.id] });
      setResult(data);
      setError(null);
      setUrl('');

      // Reveal animation
      cardScale.value = withSequence(
        withTiming(1.15, { duration: 400 }),
        withTiming(1.0, { duration: 200 }),
      );
      cardOpacity.value = withTiming(1, { duration: 400 });
      glowPulse.value = withRepeat(
        withSequence(withTiming(1.08, { duration: 700 }), withTiming(1, { duration: 700 })),
        3,
        true,
      );

      const rarity = data.rarity_tier;
      if (rarity === 'UR' || rarity === 'LM') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } else if (rarity === 'SR') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    },
    onError: (e: Error) => {
      const friendly = ERROR_MESSAGES[e.message] ?? e.message;
      setError(friendly);
    },
  });

  function handleMint() {
    if (!url.trim()) return;
    setError(null);
    setResult(null);
    cardOpacity.value = 0;
    cardScale.value = 0;
    mintMutation.mutate(url.trim());
  }

  const videoIdPreview = extractVideoId(url);
  const color = result ? (RARITY_COLORS[result.rarity_tier] ?? '#888') : '#888';

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.header}>Discovery</Text>

          {/* Ticket count */}
          <View style={styles.ticketBadge}>
            <Text style={styles.ticketCount}>{tickets}</Text>
            <Text style={styles.ticketLabel}> Discovery Tickets</Text>
          </View>

          <Text style={styles.description}>
            Paste any YouTube URL to mint it as a card.{'\n'}
            If you're the first to mint this video, you get a 1st Edition copy!
          </Text>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="https://youtube.com/watch?v=..."
              placeholderTextColor="#555"
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="go"
              onSubmitEditing={handleMint}
            />
          </View>

          {error && <Text style={styles.error}>{error}</Text>}

          <TouchableOpacity
            style={[
              styles.mintBtn,
              (mintMutation.isPending || tickets === 0) && styles.mintBtnDisabled,
            ]}
            onPress={handleMint}
            disabled={mintMutation.isPending || tickets === 0}
            activeOpacity={0.85}
          >
            {mintMutation.isPending ? (
              <View style={styles.mintingRow}>
                <ActivityIndicator color="#000" size="small" />
                <Text style={styles.mintBtnText}>Validating...</Text>
              </View>
            ) : (
              <Text style={styles.mintBtnText}>
                {tickets === 0 ? 'No tickets remaining' : 'Mint Card (1 ticket)'}
              </Text>
            )}
          </TouchableOpacity>

          {/* Minted card reveal */}
          {result && (
            <Animated.View style={[styles.revealWrapper, glowStyle]}>
              <Animated.View style={[styles.revealCard, { borderColor: color }, cardStyle]}>
                <View style={[styles.revealRarityBar, { backgroundColor: color }]} />

                {result.is_first_edition && (
                  <View style={styles.firstEdBadge}>
                    <Text style={styles.firstEdText}>1st Edition</Text>
                  </View>
                )}

                <View style={[styles.rarityBadge, { backgroundColor: color }]}>
                  <Text style={styles.rarityText}>{result.rarity_tier}</Text>
                </View>

                <Image source={{ uri: result.thumbnail_url }} style={styles.revealThumb} />

                <View style={styles.revealInfo}>
                  <Text style={styles.revealTitle} numberOfLines={2}>{result.title}</Text>
                  <Text style={styles.revealChannel}>{result.channel_title}</Text>
                  <View style={styles.statsRow}>
                    <Text style={styles.stat}>ATK {result.calculated_atk}</Text>
                    <Text style={styles.stat}>DEF {result.calculated_def}</Text>
                  </View>
                </View>
              </Animated.View>
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  content: { padding: 20 },
  header: { color: '#60a5fa', fontSize: 28, fontWeight: '900', marginBottom: 12 },

  ticketBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignSelf: 'flex-start',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#60a5fa',
  },
  ticketCount: { color: '#60a5fa', fontSize: 22, fontWeight: '900' },
  ticketLabel: { color: '#888', fontSize: 13 },

  description: {
    color: '#666',
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 20,
  },

  inputRow: { marginBottom: 12 },
  input: {
    backgroundColor: '#1a1a2e',
    color: '#fff',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#2a2a4a',
  },

  error: { color: '#ff6b6b', fontSize: 13, marginBottom: 12 },

  mintBtn: {
    backgroundColor: '#60a5fa',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 28,
  },
  mintBtnDisabled: { opacity: 0.5 },
  mintBtnText: { color: '#000', fontWeight: '700', fontSize: 15 },
  mintingRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },

  revealWrapper: { alignItems: 'center' },
  revealCard: {
    width: 260,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#1a1a2e',
    borderWidth: 2,
  },
  revealRarityBar: { height: 4 },
  firstEdBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#f5c542',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    zIndex: 1,
  },
  firstEdText: { color: '#000', fontWeight: '800', fontSize: 11 },
  rarityBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    zIndex: 1,
  },
  rarityText: { color: '#fff', fontWeight: '800', fontSize: 11 },
  revealThumb: { width: 260, height: 146 },
  revealInfo: { padding: 14 },
  revealTitle: { color: '#fff', fontWeight: '700', fontSize: 14, lineHeight: 20 },
  revealChannel: { color: '#888', fontSize: 11, marginTop: 2 },
  statsRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  stat: { color: '#f5c542', fontWeight: '700', fontSize: 12, fontFamily: 'monospace' },
});
