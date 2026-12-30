/** Lines said outside a meeting and a practice: set them here and they are heard, if there is sound. The words must also be on the screen. */
import { create } from 'zustand';

/** `voice` is a cast or folk id, or 'you'. `isFast`: not slowed for learners. */
export type Part = { text: string; voice: string; isFast?: boolean };

type SpokenState = {
  /** Said one after another. Empty means silence. */
  parts: Part[];
  /** What may be said next, the likeliest first, so it can be made in advance. */
  next: Part[];
  /** Which of the parts is being said; null before the first one, and after the last. Written by useSpeech.ts, like the next two. */
  at: number | null;
  /** The voices are done with the parts. If `at` never came to the last one, not everything could be said. */
  isOver: boolean;
  /** Sound is on and somebody can speak. If not, `tell` does nothing at all. */
  canSpeak: boolean;
  tell: (parts: Part[], next?: Part[]) => void;
  /** Stops these lines, if they are still being said. */
  quiet: () => void;
};

export const useSpoken = create<SpokenState>((set, get) => ({
  parts: [],
  next: [],
  at: null,
  isOver: false,
  canSpeak: false,
  tell: (parts, next = []) => set({ parts, next, at: null, isOver: false }),
  quiet: () => {
    if (get().parts.length) set({ parts: [], next: [], at: null, isOver: false });
  },
}));
