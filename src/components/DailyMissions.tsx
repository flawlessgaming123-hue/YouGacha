/**
 * DailyMissions panel — shown in the Gacha Hub.
 * 3-tier missions that reset at UTC midnight.
 */
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';

interface MissionRow {
  mission_id: string;
  tier: number;
  description: string;
  reward_type: string;
  reward_qty: number;
  completed_at: string | null;
  reward_claimed: boolean;
}

const REWARD_LABELS: Record<string, string> = {
  coins: '🪙',
  daily_packs: '🎁',
  discovery_tickets: '🎫',
};

const TIER_COLORS = ['#888', '#3b82f6', '#f5c542'];

export default function DailyMissions() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const { data: missions, isLoading } = useQuery({
    queryKey: ['daily_missions', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_or_create_daily_missions', {
        p_user_id: user!.id,
      });
      if (error) throw error;
      return data as MissionRow[];
    },
    enabled: !!user,
    refetchInterval: 60_000, // refresh every minute
  });

  const claimMutation = useMutation({
    mutationFn: async (missionId: string) => {
      // Mark as claimed and apply reward
      const { error } = await supabase.rpc('claim_mission_reward', {
        p_user_id: user!.id,
        p_mission_id: missionId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['daily_missions', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['user', user?.id] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    onError: (e: Error) => Alert.alert('Error', e.message),
  });

  // Time until midnight UTC
  function timeUntilReset(): string {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setUTCHours(24, 0, 0, 0);
    const ms = midnight.getTime() - now.getTime();
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    return `${h}h ${m}m`;
  }

  if (isLoading) return <ActivityIndicator color="#f5c542" />;
  if (!missions?.length) return null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Daily Missions</Text>
        <Text style={styles.reset}>Resets in {timeUntilReset()}</Text>
      </View>

      {missions.map((m, i) => {
        const color = TIER_COLORS[i] ?? '#888';
        const done = !!m.completed_at;
        const claimed = m.reward_claimed;
        const emoji = REWARD_LABELS[m.reward_type] ?? '🎁';

        return (
          <View key={m.mission_id} style={[styles.mission, done && !claimed && styles.missionReady]}>
            <View style={[styles.tierDot, { backgroundColor: color }]} />
            <View style={styles.missionInfo}>
              <Text style={[styles.missionDesc, done && styles.missionDescDone]}>{m.description}</Text>
              <Text style={styles.missionReward}>
                {emoji} +{m.reward_qty} {m.reward_type.replace('_', ' ')}
              </Text>
            </View>
            {claimed ? (
              <Text style={styles.claimedText}>✓ Done</Text>
            ) : done ? (
              <TouchableOpacity
                style={[styles.claimBtn, { backgroundColor: color }]}
                onPress={() => claimMutation.mutate(m.mission_id)}
              >
                <Text style={styles.claimBtnText}>Claim</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.lockedIndicator}>
                <Text style={styles.lockedText}>Tier {m.tier}</Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#1a1a2e',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2a2a4a',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#2a2a4a',
  },
  title: { color: '#f5c542', fontWeight: '800', fontSize: 14 },
  reset: { color: '#666', fontSize: 11 },

  mission: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#111',
  },
  missionReady: { backgroundColor: '#1e1e10' },
  tierDot: { width: 8, height: 8, borderRadius: 4 },
  missionInfo: { flex: 1 },
  missionDesc: { color: '#ccc', fontSize: 13 },
  missionDescDone: { color: '#555' },
  missionReward: { color: '#888', fontSize: 11, marginTop: 2 },

  claimBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  claimBtnText: { color: '#000', fontWeight: '700', fontSize: 12 },
  claimedText: { color: '#34d399', fontSize: 12, fontWeight: '600' },
  lockedIndicator: {
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 6, backgroundColor: '#111',
  },
  lockedText: { color: '#555', fontSize: 11 },
});
