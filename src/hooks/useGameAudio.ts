/**
 * useGameAudio — loads and plays game sound effects via expo-av.
 * All playback is gated by the soundEnabled setting.
 * Gracefully no-ops if a file fails to load.
 */
import { useEffect, useRef, useCallback } from 'react';
import { Audio } from 'expo-av';
import { useSettingsStore } from '@/stores/settingsStore';

type SoundKey = 'packShake' | 'cardFlip' | 'coinChime' | 'fanfare' | 'glitch';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SOUND_SOURCES: Record<SoundKey, ReturnType<typeof require>> = {
  packShake:  require('@/assets/sounds/pack-shake.mp3'),
  cardFlip:   require('@/assets/sounds/card-flip.mp3'),
  coinChime:  require('@/assets/sounds/coin-chime.mp3'),
  fanfare:    require('@/assets/sounds/fanfare.mp3'),
  glitch:     require('@/assets/sounds/glitch.mp3'),
};

export function useGameAudio() {
  const soundEnabled = useSettingsStore((s) => s.soundEnabled);
  const sounds = useRef<Partial<Record<SoundKey, Audio.Sound>>>({});
  const loaded = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });

      const entries = Object.entries(SOUND_SOURCES) as [SoundKey, ReturnType<typeof require>][];
      for (const [key, source] of entries) {
        try {
          const { sound } = await Audio.Sound.createAsync(source, { shouldPlay: false });
          if (!cancelled) sounds.current[key] = sound;
        } catch {
          // asset missing or unsupported — skip silently
        }
      }
      loaded.current = true;
    }

    load().catch(() => null);

    return () => {
      cancelled = true;
      Object.values(sounds.current).forEach((s) => s?.unloadAsync().catch(() => null));
      sounds.current = {};
      loaded.current = false;
    };
  }, []);

  const play = useCallback(
    async (key: SoundKey) => {
      if (!soundEnabled) return;
      const sound = sounds.current[key];
      if (!sound) return;
      try {
        await sound.setPositionAsync(0);
        await sound.playAsync();
      } catch {
        // ignore playback errors
      }
    },
    [soundEnabled],
  );

  return {
    playPackShake: () => play('packShake'),
    playCardFlip:  () => play('cardFlip'),
    playCoinChime: () => play('coinChime'),
    playFanfare:   () => play('fanfare'),
    playGlitch:    () => play('glitch'),
  };
}
