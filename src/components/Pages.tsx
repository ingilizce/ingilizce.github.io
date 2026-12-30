import '../styles/pages.css';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import Icon from './Icon';
import { T } from './text';
import { SMALLEST, STEP, shrink } from './useFit';

const isHeading = (item: Element) => item.matches('h2, h3, [data-heading]');

/** Where each page begins, and the size it was worked out for. */
function split(box: HTMLElement) {
  const items = [...box.children] as HTMLElement[];
  const isOver = () => box.scrollHeight > box.clientHeight + 1;
  const show = (from: number, to: number) => items.forEach((item, i) => item.toggleAttribute('data-off-page', i < from || i >= to));
  /** Something that needs more than a page for itself is made a little smaller. */
  const turnTo = (from: number, to: number) => {
    items.forEach((item) => shrink(item, 1));
    show(from, to);
    for (let fit = 1; isOver() && fit > SMALLEST; ) {
      fit = Math.max(SMALLEST, fit - STEP);
      items.slice(from, to).forEach((item) => shrink(item, fit));
    }
  };
  items.forEach((item) => shrink(item, 1));
  const starts = [0];
  for (;;) {
    const from = starts.at(-1)!;
    // A heading goes with what it is about, even where that makes both a little smaller.
    let to = from + 1;
    while (to < items.length && isHeading(items[to - 1])) to++;
    const least = to;
    show(from, to);
    while (to < items.length) {
      show(from, to + 1);
      if (isOver()) break;
      to++;
    }
    while (to < items.length && to > least && isHeading(items[to - 1])) to--;
    if (to >= items.length) return { starts, turnTo };
    starts.push(to);
  }
}

/**
 * Turns a long list into pages, because nothing in the game scrolls. Its direct children (as elements in the page, so
 * fragments are fine) are packed into pages of the height that is there: give it one, with `flex: 1; min-height: 0` or a
 * grid row. Any layout inside works, columns too. PageUp and PageDown turn it, and so do the shoulder buttons of a
 * gamepad, which press `[data-turn]`. A new `key` begins at the first page.
 */
export default function Pages({ children, className = '' }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [count, setCount] = useState(1);
  const isTurned = useRef(false);

  useLayoutEffect(() => {
    const element = box.current!;
    const lay = () => {
      const { starts, turnTo } = split(element);
      // Whatever has the focus stays in sight, for example after a list has become longer.
      const now = Math.min(page, starts.length - 1);
      turnTo(starts[now], starts[now + 1] ?? element.children.length);
      setCount(starts.length);
      setPage(now);
    };
    lay();
    const resized = new ResizeObserver(lay);
    resized.observe(element);
    const changed = new MutationObserver(lay);
    changed.observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['open', 'hidden', 'class'] });
    void document.fonts.ready.then(() => element.isConnected && lay());
    if (isTurned.current) {
      isTurned.current = false;
      const first = [...element.querySelectorAll<HTMLElement>('button, a, input, summary')].find((one) => one.getClientRects().length > 0);
      (first ?? element).focus({ preventScroll: true });
    }
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [page]);

  const turn = (by: number) => {
    const to = page + by;
    if (to < 0 || to >= count) return;
    isTurned.current = true;
    setPage(to);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const by = { PageUp: -1, PageDown: 1 }[e.key];
      // The one on top is the last in the page: behind an open menu, nothing turns.
      if (!by || e.repeat || [...document.querySelectorAll('.pages')].at(-1) !== box.current) return;
      e.preventDefault();
      turn(by);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <div ref={box} className={`pages ${className}`} tabIndex={-1}>
        {children}
      </div>
      {count > 1 && (
        <nav className="page-turner">
          <button type="button" className="tool" data-wood="slice" data-turn="back" aria-disabled={page === 0} onClick={() => turn(-1)}>
            <Icon name="back" />
            <span className="sr-only">
              <T en="Page before" tr="Önceki sayfa" />
            </span>
          </button>
          <p aria-live="polite" data-wood="dark">
            <span className="sr-only">
              <T en="Page" tr="Sayfa" />{' '}
            </span>
            {page + 1} / {count}
          </p>
          <button type="button" className="tool" data-wood="slice" data-turn="on" aria-disabled={page === count - 1} onClick={() => turn(1)}>
            <Icon name="go" />
            <span className="sr-only">
              <T en="Next page" tr="Sonraki sayfa" />
            </span>
          </button>
        </nav>
      )}
    </>
  );
}
