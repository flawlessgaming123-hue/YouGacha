import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function CollectionScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Collection</Text>
        <Text style={styles.subtitle}>Coming in US-012</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0a0a0f' },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { color: '#a78bfa', fontSize: 28, fontWeight: '700' },
  subtitle: { color: '#666', fontSize: 14, marginTop: 8 },
});
