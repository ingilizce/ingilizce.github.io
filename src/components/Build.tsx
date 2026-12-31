import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import type { Round, Tile } from '../game/types';
import { useGame } from '../stores/game';
import { Key } from './Pad';
import { Flip, T } from './text';
import { fitOf } from './useFit';

type BuildRound = Extract<Round, { kind: 'build' }>;
/** A tile in the hand. `at` is the place it would take in the sentence, null for none. */
type Drag = { tile: Tile; at: number | null; isLanding: boolean };
/** The pointer's side of a drag. It changes on every move, so it stays out of React. */
type Hand = { left: number; top: number; width: number; height: number };

/** Less movement than this is a tap. */
const THRESHOLD = 6;
const SETTLE = { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const tileIn = (area: HTMLElement | null, id: string) =>
  area?.querySelector<HTMLElement>(`[data-tile="${CSS.escape(id)}"]`) ?? null;

/** To a place on the screen, for something in a page that may be drawn smaller. */
const shift = (element: HTMLElement, left: number, top: number) => {
  const fit = fitOf(element);
  return `translate(${left / fit}px, ${top / fit}px)`;
};

/** Slides every tile from where it was to where it is now, also between sentence and tray. */
function useSliding(
  root: React.RefObject<HTMLElement | null>,
  homeOf: (id: string) => HTMLElement | null,
  ids: string[],
  skip: string | undefined,
) {
  const places = useRef(new Map<string, { x: number; y: number }>());

  const measure = () =>
    new Map(
      ids.flatMap((id) => {
        const home = homeOf(id);
        // Offsets ignore running animations, unlike getBoundingClientRect.
        return home ? [[id, { x: home.offsetLeft, y: home.offsetTop }] as const] : [];
      }),
    );

  useLayoutEffect(() => {
    const before = places.current;
    places.current = measure();
    if (isStill()) return;
    for (const [id, { x, y }] of places.current) {
      const old = before.get(id);
      if (!old || id === skip || (old.x === x && old.y === y)) continue;
      // Added on top of a slide that is still running, so quick changes stay smooth.
      homeOf(id)?.animate([{ transform: `translate(${old.x - x}px, ${old.y - y}px)` }, { transform: 'none' }], {
        ...SETTLE,
        composite: 'add',
      });
    }
  });

  // A resize or a late font moves tiles too, but that is not worth a slide.
  useEffect(() => {
    const observer = new ResizeObserver(() => (places.current = measure()));
    observer.observe(root.current!);
    return () => observer.disconnect();
  });
}

export default function Build({ round }: { round: BuildRound }) {
  const built = useGame((s) => s.built);
  const { placeTile, removeTile, say } = useGame.getState();
  const [drag, setDrag] = useState<Drag | null>(null);

  const root = useRef<HTMLDivElement>(null);
  const sentence = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const flying = useRef<HTMLSpanElement>(null);
  const hand = useRef<Hand>({ left: 0, top: 0, width: 0, height: 0 });
  /** The click that ends a drag is not a tap. */
  const wasDragged = useRef(false);
  const release = useRef<AbortController>(null);
  /** Finds what the keyboard should be on after the next change. */
  const focusNext = useRef<(() => HTMLElement | null | undefined) | null>(null);

  const held = drag && !drag.isLanding ? drag : null;
  const homeOf = (id: string) => tileIn(built.includes(id) ? sentence.current : tray.current, id);
  useSliding(root, homeOf, round.tiles.map((t) => t.id), drag?.tile.id);

  const follow = () => {
    const { left, top } = hand.current;
    if (flying.current) flying.current.style.transform = shift(flying.current, left, top);
  };
  useLayoutEffect(follow, [drag?.tile.id]);

  useLayoutEffect(() => {
    focusNext.current?.()?.focus();
    focusNext.current = null;
  }, [built]);

  // Released: fly to the place the tile has just been given.
  useLayoutEffect(() => {
    if (!drag?.isLanding || !flying.current) return;
    const end = () => setDrag(null);
    const home = homeOf(drag.tile.id)?.getBoundingClientRect();
    if (!home || isStill()) return end();
    const flight = flying.current.animate({ transform: shift(flying.current, home.left, home.top) }, SETTLE);
    flight.onfinish = end;
    return () => flight.cancel();
  }, [drag?.isLanding, drag?.tile.id]);

  useEffect(() => () => release.current?.abort(), []);

  /** Where the held tile would go, judged by its middle. */
  const placeUnderHand = (id: string): number | null => {
    const { left, top, width, height } = hand.current;
    const area = sentence.current!.getBoundingClientRect();
    const border = (area.bottom + tray.current!.getBoundingClientRect().top) / 2;
    const base = root.current!.getBoundingClientRect();
    // Offsets are in the lengths of the page, before it is made smaller to fit.
    const fit = base.width / root.current!.offsetWidth;
    const x = (left + width / 2 - base.left) / fit;
    const middle = top + height / 2;
    if (middle < area.top - 2 * height || middle > border) return null;

    const others = [...sentence.current!.querySelectorAll<HTMLElement>('[data-tile]')].filter(
      (tile) => tile.dataset.tile !== id,
    );
    const firstRow = Math.min(...others.map((tile) => tile.offsetTop));
    const y = Math.max((middle - base.top) / fit, firstRow);
    return others.filter(
      (tile) =>
        y > tile.offsetTop + tile.offsetHeight ||
        (y >= tile.offsetTop && x > tile.offsetLeft + tile.offsetWidth / 2),
    ).length;
  };

  const grab = (down: PointerEvent) => {
    if (!down.isPrimary || down.button !== 0) return;
    wasDragged.current = false;
    const source = (down.target as Element).closest<HTMLElement>('[data-tile]');
    const tile = round.tiles.find((t) => t.id === source?.dataset.tile);
    if (!source || !tile) return;

    const rect = source.getBoundingClientRect();
    const { pointerId, clientX, clientY } = down;
    let isLifted = false;
    release.current?.abort();
    const controller = new AbortController();
    release.current = controller;
    const { signal } = controller;

    const land = () => {
      controller.abort();
      if (isLifted) setDrag({ tile, at: null, isLanding: true });
    };
    const move = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      // A context menu can swallow the release.
      if (e.buttons === 0) return land();
      const [dx, dy] = [e.clientX - clientX, e.clientY - clientY];
      if (!isLifted && Math.hypot(dx, dy) < THRESHOLD) return;
      hand.current = { left: rect.left + dx, top: rect.top + dy, width: rect.width, height: rect.height };
      if (!isLifted) {
        isLifted = true;
        wasDragged.current = true;
        root.current!.setPointerCapture(pointerId);
      }
      follow();
      const at = placeUnderHand(tile.id);
      setDrag((d) => (d?.tile === tile && !d.isLanding && d.at === at ? d : { tile, at, isLanding: false }));
    };
    const drop = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (isLifted) {
        const at = placeUnderHand(tile.id);
        if (at === null) removeTile(tile.id);
        else placeTile(tile.id, at);
      }
      land();
    };
    window.addEventListener('pointermove', move, { signal });
    window.addEventListener('pointerup', drop, { signal });
    window.addEventListener('pointercancel', land, { signal });
    window.addEventListener('keydown', (e) => e.key === 'Escape' && land(), { signal });
  };

  /** A click without pointer detail comes from the keyboard. */
  const tap = (e: MouseEvent, act: () => void) => {
    if (e.detail === 0 || !wasDragged.current) act();
  };
  const add = (id: string, byKeyboard: boolean) => {
    if (byKeyboard) {
      focusNext.current = () =>
        tray.current?.querySelector<HTMLElement>('[data-tile]:enabled') ??
        root.current?.querySelector<HTMLElement>('.primary');
    }
    placeTile(id);
  };
  const remove = (id: string, byKeyboard: boolean) => {
    if (byKeyboard) focusNext.current = () => tileIn(tray.current, id);
    removeTile(id);
  };
  const onTileKey = (e: KeyboardEvent, id: string, i: number) => {
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      if (to < 0 || to >= built.length) return;
      focusNext.current = () => tileIn(sentence.current, id);
      placeTile(id, to);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(id, true);
    }
  };

  const textOf = (id: string) => round.tiles.find((t) => t.id === id)!.text;
  /** Doubled, so the gap can sit between two tiles without moving anything in the page. */
  const orderOf = (id: string) => 2 * built.filter((other) => other !== held?.tile.id).indexOf(id) + 1;

  return (
    <div ref={root} className="build" onPointerDown={grab}>
      <div className="intent">
        <Flip text={round.intent} />
      </div>

      <div ref={sentence} className="sentence" role="group" aria-label="Your sentence">
        {built.map((id, i) => (
          <button
            key={id}
            type="button"
            className="tile"
            data-tile={id}
            data-away={drag?.tile.id !== id ? undefined : held ? 'out' : 'landing'}
            style={{ order: held ? orderOf(id) : undefined }}
            aria-describedby="tile-help"
            onClick={(e) => tap(e, () => remove(id, e.detail === 0))}
            onKeyDown={(e) => onTileKey(e, id, i)}
          >
            {textOf(id)}
          </button>
        ))}
        {held?.at != null && (
          <span
            className="gap"
            style={{ order: 2 * held.at, width: hand.current.width / fitOf(root.current!), height: hand.current.height / fitOf(root.current!) }}
          />
        )}
        {built.length === 0 && !held && (
          <p className="hint">
            <T en="Tap or drag the pieces here" tr="Parçalara dokun ya da buraya sürükle" />
          </p>
        )}
      </div>

      <div ref={tray} className="tray" role="group" aria-label="Pieces">
        {round.tiles.map((tile) => {
          const isUsed = built.includes(tile.id);
          return (
            <span key={tile.id} className="slot">
              <button
                type="button"
                className="tile"
                data-tile={tile.id}
                data-away={isUsed || drag?.tile.id === tile.id ? 'landing' : undefined}
                disabled={isUsed}
                onClick={(e) => tap(e, () => add(tile.id, e.detail === 0))}
              >
                {tile.text}
              </button>
            </span>
          );
        })}
      </div>

      <div className="actions">
        <button type="button" className="primary" aria-disabled={built.length === 0} onClick={say}>
          <T en="Say it" tr="Söyle" />
          <Key pad="x" />
        </button>
      </div>

      {drag && (
        <span ref={flying} className="tile tile--flying" style={{ width: hand.current.width / fitOf(root.current!) }} aria-hidden="true">
          {drag.tile.text}
        </span>
      )}

      <p id="tile-help" className="sr-only">
        Arrow keys move the piece. Enter takes it out.
      </p>
      <p className="sr-only" aria-live="polite">
        {built.length > 0 && `Your sentence: ${built.map(textOf).join(' ')}`}
      </p>
    </div>
  );
}
