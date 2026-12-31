import { useEffect, type RefObject } from 'react';
import { isMenuOpen } from '../stores/menu';

/**
 * On a small screen a long card has pages (Pages.tsx). "Go on" and its key first turn those, and only then go on, so that
 * nobody misses what is on the next page. Returns what the button asks first: true if there was a page to turn.
 */
export function useReadOn(card: RefObject<HTMLElement | null>, inMenu: boolean) {
  const readOn = () => {
    const more = card.current?.querySelector<HTMLElement>('[data-turn="on"]:not([aria-disabled="true"])');
    more?.click();
    return !!more;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() !== inMenu || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code !== 'KeyE' && !(e.code === 'Enter' && !document.activeElement?.closest('button, a, input'))) return;
      if (!readOn()) return;
      e.preventDefault();
      e.stopPropagation();
    };
    // Before the rabbit, who listens to these keys too.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [inMenu]);
  return readOn;
}
