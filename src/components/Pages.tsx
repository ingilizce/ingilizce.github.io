import '../styles/pages.css';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Bilingual } from '../game/schema';
import Icon from './Icon';
import { T } from './text';
import { SMALLEST, STEP, shrink } from './useFit';

const isHeading = (item: Element) => item.matches('h2, h3, [data-heading]');

/** What is kept in one piece. The parts of a section or a list inside count one by one, unless its children are `isWhole`. */
const itemsIn = (box: Element, isWhole: boolean): HTMLElement[] =>
  [...box.children].flatMap((one) => (!isWhole && one.matches('section, ol, ul') ? itemsIn(one, false) : [one as HTMLElement]));

type Layout = { items: HTMLElement[]; starts: number[]; show: (page: number) => void };

/** Where each page begins, for the size the box has now. */
function split(box: HTMLElement, isWhole: boolean): Layout {
  const items = itemsIn(box, isWhole);
  const isOver = () => box.scrollHeight > box.clientHeight + 1;
  const only = (from: number, to: number) => items.forEach((item, i) => item.toggleAttribute('data-off-page', i < from || i >= to));
  items.forEach((item) => shrink(item, 1));
  const starts = [0];
  const show = (page: number) => {
    const [from, to] = [starts[page], starts[page + 1] ?? Infinity];
    items.forEach((item) => shrink(item, 1));
    only(from, to);
    // Something that needs more than a page for itself is made a little smaller.
    for (let fit = 1; isOver() && fit > SMALLEST; ) {
      fit = Math.max(SMALLEST, fit - STEP);
      items.slice(from, to).forEach((item) => shrink(item, fit));
    }
  };
  for (;;) {
    const from = starts.at(-1)!;
    // A heading goes with what it is about, even where that makes both a little smaller.
    let to = from + 1;
    while (to < items.length && isHeading(items[to - 1])) to++;
    const least = to;
    only(from, to);
    while (to < items.length && !items[to].matches('[data-new-page]')) {
      only(from, to + 1);
      if (isOver()) break;
      to++;
    }
    while (to < items.length && to > least && isHeading(items[to - 1])) to--;
    if (to >= items.length) return { items, starts, show };
    starts.push(to);
  }
}

const isVisible = (one: Element) => one.getClientRects().length > 0;

type Props = {
  children: ReactNode;
  className?: string;
  /** Which list this is, where one takes the place of another. A new one begins at the first page. */
  of?: string;
  title?: Bilingual;
  /** What comes before the first page and after the last one, for example the neighbouring section. */
  past?: { back: boolean; on: boolean; go: (by: number) => void };
  /** In the menu the turner is a plank. */
  inMenu?: boolean;
  /** Sections and lists are cards of their own, and none goes on to another page. */
  isWhole?: boolean;
};

/**
 * Turns a long list into pages, because nothing in the game scrolls. What is in it (also inside its sections and lists,
 * which must not have boxes of their own, or be `isWhole`) is packed into pages of the height that is there: give it one, with `flex: 1;
 * min-height: 0` or a grid row. Any layout inside works, columns too. `data-new-page` on a part begins a new page.
 * PageUp and PageDown turn it, and so do the shoulder buttons of a gamepad, which press `[data-turn]`. Then the focus goes
 * to the first thing on the new page; after a click it stays on the turner.
 */
export default function Pages({ children, className = '', of = '', title, past, inMenu = false, isWhole = false }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const layout = useRef<Layout | null>(null);
  const now = useRef(0);
  /** Set while a turn goes on into the next list. */
  const turn = useRef<{ by: number; isClick: boolean } | null>(null);
  const layAgain = useRef(() => {});
  const [{ page, count }, setSeen] = useState({ page: 0, count: 1 });
  const hasTurner = count > 1 || !!past;

  const look = (to: number) => {
    const { starts, show } = layout.current!;
    now.current = Math.max(0, Math.min(to, starts.length - 1));
    show(now.current);
    setSeen((old) => (old.page === now.current && old.count === starts.length ? old : { page: now.current, count: starts.length }));
  };
  const focusFirst = () => {
    const first = [...box.current!.querySelectorAll<HTMLElement>('button, a, input, summary')].find(isVisible);
    (first ?? box.current!).focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    const element = box.current!;
    const lay = (to = now.current) => {
      // Behind a card of the menu the list has no size.
      if (!element.clientHeight) return;
      const held = document.activeElement as HTMLElement | null;
      layout.current = split(element, isWhole);
      const { items, starts } = layout.current;
      // What has the focus stays in sight, for example after the list has become longer.
      const at = items.findIndex((item) => item.contains(held));
      look(at < 0 ? to : starts.findLastIndex((start) => start <= at));
      if (at >= 0 && document.activeElement !== held) held!.focus({ preventScroll: true });
    };
    layAgain.current = () => lay();
    const came = turn.current;
    turn.current = null;
    lay(came && came.by < 0 ? Infinity : 0);
    if (came && !came.isClick) focusFirst();
    const resized = new ResizeObserver(() => lay());
    resized.observe(element);
    const changed = new MutationObserver(() => lay());
    changed.observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['open', 'hidden', 'class'] });
    void document.fonts.ready.then(() => element.isConnected && lay());
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [of]);
  // The turner takes some of the height, and it only comes once there is more than one page.
  useLayoutEffect(() => layAgain.current(), [hasTurner]);

  const go = (by: number, isClick = false) => {
    const to = now.current + by;
    if (to >= 0 && to < count) {
      look(to);
      if (!isClick) focusFirst();
    } else if (by < 0 ? past?.back : past?.on) {
      turn.current = { by, isClick };
      past!.go(by);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const by = { PageUp: -1, PageDown: 1 }[e.key];
      // The one on top is the last in the page: behind an open menu, nothing turns.
      if (!by || e.repeat || [...document.querySelectorAll('.pages')].filter(isVisible).at(-1) !== box.current) return;
      e.preventDefault();
      go(by);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const wood = (tone: string) => (inMenu ? tone : undefined);
  return (
    <>
      <div ref={box} className={`pages ${isWhole ? 'pages--whole' : ''} ${className}`} tabIndex={-1}>
        {children}
      </div>
      {hasTurner && (
        <nav className="page-turner" data-wood={wood('dark')}>
          <button
            type="button"
            className="tool"
            data-wood={wood('slice')}
            data-turn="back"
            aria-disabled={page === 0 && !past?.back}
            onClick={(e) => go(-1, e.detail > 0)}
          >
            <Icon name="back" />
            <span className="sr-only">
              <T en="Page before" tr="Önceki sayfa" />
            </span>
          </button>
          <p aria-live="polite">
            <span className="sr-only">
              {title && (
                <>
                  <T {...title} />,{' '}
                </>
              )}
              <T en={`page ${page + 1} of ${count}`} tr={`toplam ${count} sayfadan ${page + 1}. sayfa`} />
            </span>
            <span aria-hidden="true">
              {page + 1} / {count}
            </span>
          </p>
          <button
            type="button"
            className="tool"
            data-wood={wood('slice')}
            data-turn="on"
            aria-disabled={page === count - 1 && !past?.on}
            onClick={(e) => go(1, e.detail > 0)}
          >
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
