import { useState } from 'react';

/** State remembered in localStorage, or only for this visit if storage is blocked. */
export function useSaved<T extends boolean | null>(key: string, initial: T) {
  const [value, setValue] = useState<T | boolean>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'true' ? true : saved === 'false' ? false : initial;
    } catch {
      return initial;
    }
  });
  const save = (next: boolean) => {
    setValue(next);
    try {
      localStorage.setItem(key, String(next));
    } catch {
      // Private mode or blocked storage: the choice still holds for this visit.
    }
  };
  return [value, save] as const;
}
