import { useEffect, useState } from 'react';

/** A yes/no choice remembered in localStorage, or only for this visit if storage is blocked. */
export function useSaved(key: string) {
  const [value, setValue] = useState(false);

  // Read after mounting: the prerendered page knows nothing about this visitor.
  useEffect(() => {
    try {
      setValue(localStorage.getItem(key) === 'true');
    } catch {}
  }, [key]);

  const save = (next: boolean) => {
    setValue(next);
    try {
      localStorage.setItem(key, String(next));
    } catch {}
  };
  return [value, save] as const;
}
