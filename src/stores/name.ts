/** What the others call you. It stays in this browser and is not part of the progress file. */
import { create } from 'zustand';
import { cleanName } from '../game/name';

const KEY = 'ingilizce.name';

type NameState = {
  /** Empty if you did not say. */
  name: string;
  /** Whether you were asked before; an empty name is an answer too. */
  isAsked: boolean;
  /** Call after the page mounts and when another tab saves. */
  hydrate: () => void;
  /** Empty to stay without a name. */
  setName: (raw: string) => void;
};

export const useName = create<NameState>((set) => ({
  name: '',
  isAsked: false,
  hydrate: () => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved !== null) set({ name: cleanName(saved), isAsked: true });
    } catch {}
  },
  setName: (raw) => {
    const name = cleanName(raw);
    set({ name, isAsked: true });
    // Storage can be blocked; then the name lasts for this visit.
    try {
      localStorage.setItem(KEY, name);
    } catch {}
  },
}));
