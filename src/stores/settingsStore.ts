import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface SettingsState {
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  loadSettings: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  soundEnabled: true,

  setSoundEnabled: (soundEnabled) => {
    set({ soundEnabled });
    AsyncStorage.setItem('sound_enabled', JSON.stringify(soundEnabled)).catch(() => null);
  },

  loadSettings: async () => {
    try {
      const raw = await AsyncStorage.getItem('sound_enabled');
      if (raw !== null) {
        set({ soundEnabled: JSON.parse(raw) as boolean });
      }
    } catch {
      // keep defaults
    }
  },
}));
