/** Lines said outside a meeting and a practice: set them here and they are heard, if there is sound. The words must also be on the screen. */
import { create } from 'zustand';

/** `voice` is a cast or folk id, or 'you'. */
export type Part = { text: string; voice: string };

type SpokenState = {
  /** Said one after another. Empty means silence. */
  parts: Part[];
  /** What may be said next, the likeliest first, so it can be made in advance. */
  next: Part[];
  tell: (parts: Part[], next?: Part[]) => void;
  /** Stops these lines, if they are still being said. */
  quiet: () => void;
};

export const useSpoken = create<SpokenState>((set, get) => ({
  parts: [],
  next: [],
  tell: (parts, next = []) => set({ parts, next }),
  quiet: () => {
    if (get().parts.length) set({ parts: [], next: [] });
  },
}));
