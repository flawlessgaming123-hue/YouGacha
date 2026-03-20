/**
 * Settings screen — accessible via header button in the Gacha Hub.
 * Currently exposes the sound-enabled toggle.
 */
import { View, Text, TouchableOpacity, StyleSheet, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '@/stores/settingsStore';

export default function SettingsScreen() {
  const router = useRouter();
  const { soundEnabled, setSoundEnabled } = useSettingsStore();

  function toggleSound(value: boolean) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
    setSoundEnabled(value);
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <View style={styles.backBtn} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Audio</Text>

        <View style={styles.row}>
          <View style={styles.rowInfo}>
            <Text style={styles.rowLabel}>Sound Effects</Text>
            <Text style={styles.rowDesc}>Pack shakes, card flips, fanfares</Text>
          </View>
          <Switch
            value={soundEnabled}
            onValueChange={toggleSound}
            trackColor={{ false: '#333', true: '#f5c542' }}
            thumbColor="#fff"
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a2e',
  },
  backBtn: { width: 60 },
  backText: { color: '#f5c542', fontSize: 14 },
  title: { color: '#fff', fontSize: 17, fontWeight: '700' },

  section: { marginTop: 24, paddingHorizontal: 20 },
  sectionTitle: { color: '#888', fontSize: 12, fontWeight: '700', marginBottom: 12, letterSpacing: 1 },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a2e',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#2a2a4a',
  },
  rowInfo: { flex: 1 },
  rowLabel: { color: '#fff', fontSize: 15, fontWeight: '600' },
  rowDesc: { color: '#666', fontSize: 12, marginTop: 2 },
});
