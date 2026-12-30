import { useEffect } from 'react';

/**
 * Where the page rests. It is 0, except in Safari from iOS 26 on: that shows a page behind its clock and its address
 * bar, but only the parts that are scrolled there. So the picture is taller than the window, and the page starts
 * `--peek-top` further down (see `behind-bars` in global.css).
 */
export const restingScroll = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--peek-top')) || 0;

/** Goes back there when a finger or Safari itself has moved the page, unless there is more to read further down. */
export function useRestingScroll() {
  useEffect(() => {
    if (!document.documentElement.classList.contains('behind-bars')) return;
    history.scrollRestoration = 'manual';
    let timer = 0;
    let isTouched = false;
    const settle = () => {
      const rest = restingScroll();
      if (isTouched) return;
      const hasMore = document.querySelector('.page')!.clientHeight > innerHeight + 1;
      if (scrollY < rest || (!hasMore && scrollY > rest)) window.scrollTo(0, rest);
    };
    const later = () => {
      clearTimeout(timer);
      timer = window.setTimeout(settle, 120);
    };
    const onTouch = (e: TouchEvent) => {
      isTouched = e.touches.length > 0;
      later();
    };
    // Held sideways there is another resting place.
    const upright = matchMedia('(orientation: portrait)');
    const rest = () => window.scrollTo(0, restingScroll());
    // Safari moves the page once more after the turn.
    const onTurn = () => [0, 300, 700].forEach((wait) => setTimeout(rest, wait));
    upright.addEventListener('change', onTurn);
    settle();
    later();
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const;
    touches.forEach((name) => window.addEventListener(name, onTouch, { passive: true }));
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    return () => {
      clearTimeout(timer);
      upright.removeEventListener('change', onTurn);
      touches.forEach((name) => window.removeEventListener(name, onTouch));
      window.removeEventListener('scroll', later);
      window.removeEventListener('resize', later);
    };
  }, []);
}
