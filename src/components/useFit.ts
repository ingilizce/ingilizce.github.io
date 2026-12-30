import { useLayoutEffect, type RefObject } from 'react';

/** Smaller than this, words are no longer pleasant to read. */
export const SMALLEST = 0.7;
export const STEP = 0.04;

/** Draws an element, words and all, at this share of its size. */
export function shrink(element: HTMLElement, fit: number) {
  element.style.zoom = fit === 1 ? '' : String(fit);
  if (fit === 1) delete element.dataset.fit;
  else element.dataset.fit = String(fit);
}

/** How much something in the page is made smaller by `useFit`. Sizes from `getBoundingClientRect` include it, those set in CSS do not. */
export const fitOf = (element: Element) => Number(element.closest<HTMLElement>('[data-fit]')?.dataset.fit ?? 1);

/**
 * Nothing in the game scrolls. A box with a height of its own (and `overflow: hidden`) makes what is in it a little
 * smaller when it would not fit. This is for the odd long text: what is usually too long needs a better layout or pages.
 */
export function useFit(box: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const isOver = () => element.scrollHeight > element.clientHeight + 1;
    const fit = () => {
      let size = 1;
      shrink(element, size);
      while (isOver() && size > SMALLEST) shrink(element, (size = Math.max(SMALLEST, Math.round((size - STEP) * 100) / 100)));
      element.toggleAttribute('data-overfull', isOver());
    };
    fit();
    const resized = new ResizeObserver(fit);
    resized.observe(element.parentElement!);
    const changed = new MutationObserver(fit);
    changed.observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'open', 'data-answered', 'hidden'] });
    void document.fonts.ready.then(fit);
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  });
}
