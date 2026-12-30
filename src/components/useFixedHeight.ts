import { useEffect, type RefObject } from 'react';

/** Longer than the keyboard of a phone takes to go away, in milliseconds. */
const CLOSING = 600;

let timer = 0;
const root = () => document.documentElement;
const release = () => root().style.removeProperty('--fixed-height');
/** `is-typing` outlives the focus, so that nothing moves away under a tap on the button. */
const end = () => {
  root().classList.remove('is-typing');
  release();
};

/**
 * The keyboard of a phone comes over the picture and never makes it smaller. The viewport tag asks for that; for browsers
 * that shrink the window all the same, the page keeps the height it had before the keyboard while somebody types.
 */
export function useFixedHeight(input: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const element = input.current!;
    if (!matchMedia('(pointer: coarse)').matches) return;
    let width = innerWidth;
    const hold = () => {
      clearTimeout(timer);
      root().classList.add('is-typing');
      // Focus comes before the keyboard. After a quick return to the field, the height is still held.
      if (root().style.getPropertyValue('--fixed-height')) return;
      width = innerWidth;
      root().style.setProperty('--fixed-height', `${innerHeight}px`);
    };
    const letGo = () => {
      clearTimeout(timer);
      timer = window.setTimeout(end, CLOSING);
    };
    // Turned on its side, the phone has another height.
    const onResize = () => innerWidth !== width && release();
    element.addEventListener('focus', hold);
    element.addEventListener('blur', letGo);
    window.addEventListener('resize', onResize);
    return () => {
      element.removeEventListener('focus', hold);
      element.removeEventListener('blur', letGo);
      window.removeEventListener('resize', onResize);
      letGo();
    };
  }, [input]);
}
