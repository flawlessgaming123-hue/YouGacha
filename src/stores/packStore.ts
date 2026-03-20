/**
 * packStore — ephemeral one-time store for pack opening results.
 *
 * Cards are written here immediately after pullPack returns (server has
 * already inserted them into user_collection). The pack-opening screen
 * reads and clears this store on mount — so navigating back or refreshing
 * the URL gives an empty store and redirects home. No cheating.
 */
import { create } from 'zustand';

interface PackCard {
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
}

interface PackStore {
  pendingCards: PackCard[] | null;
  accentColor: string;
  setPendingPack: (cards: PackCard[], accent: string) => void;
  consumePack: () => { cards: PackCard[]; accentColor: string } | null;
}

export const usePackStore = create<PackStore>((set, get) => ({
  pendingCards: null,
  accentColor: '#f5c542',

  setPendingPack: (cards, accent) => set({ pendingCards: cards, accentColor: accent }),

  consumePack: () => {
    const { pendingCards, accentColor } = get();
    if (!pendingCards) return null;
    // Clear immediately so back-navigation/refresh gives nothing
    set({ pendingCards: null });
    return { cards: pendingCards, accentColor };
  },
}));
