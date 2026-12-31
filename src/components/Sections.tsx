import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Bilingual } from '../game/schema';
import { useMenu } from '../stores/menu';
import Icon from './Icon';
import Pages from './Pages';
import { T } from './text';
import { useFit } from './useFit';

type Section = { id: string; icon: Parameters<typeof Icon>[0]['name']; title: Bilingual; content: ReactNode };

/** A page of the menu in named parts: beside the list where the screen is wide, else above it. Turning the pages leads through all parts. */
export function Sections({ sections }: { sections: Section[] }) {
  const [at, setAt] = useState(0);
  const { id, title, content } = sections[at];
  return (
    <>
      <nav className="menu-side menu-tabs" aria-labelledby="menu-title">
        {sections.map((one, i) => (
          <button key={one.id} type="button" className="menu-tab" data-wood={i === at ? 'teal' : 'light'} aria-current={i === at} onClick={() => setAt(i)}>
            <Icon name={one.icon} />
            <span>
              <T {...one.title} />
            </span>
          </button>
        ))}
      </nav>
      <Pages inMenu of={id} title={title} past={{ back: at > 0, on: at < sections.length - 1, go: (by) => setAt(at + by) }}>
        <section key={id}>{content}</section>
      </Pages>
    </>
  );
}

/** What "back" does instead of leading to the first page of the menu. */
export function useMenuBack(isActive: boolean, back: () => void) {
  const latest = useRef(back);
  useEffect(() => {
    latest.current = back;
  });
  useEffect(() => {
    if (!isActive) return;
    useMenu.setState({ back: () => latest.current() });
    return () => useMenu.setState({ back: null });
  }, [isActive]);
}

/** Holds one of the cards that one also meets in the forest. */
function Card({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFit(box);
  return (
    <div ref={box} className="menu-card">
      {children}
    </div>
  );
}

/**
 * A page of the menu, and the card that takes its place for a while. The page keeps its section, its page and its
 * focus until one is back.
 */
export function MenuBody({ card = null, onBack, children }: { card?: ReactNode; onBack?: () => void; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const pressed = useRef<HTMLElement | null>(null);
  const hasCard = !!card;
  const hadCard = useRef(hasCard);
  useMenuBack(hasCard, () => onBack?.());
  useLayoutEffect(() => {
    if (hadCard.current && !hasCard) {
      const canFocus = (one: HTMLElement | null | undefined) => !!one?.isConnected && one.getClientRects().length > 0;
      const first = [...body.current!.querySelectorAll<HTMLElement>('.pages button')].find(canFocus);
      (canFocus(pressed.current) ? pressed.current : first)?.focus({ preventScroll: true });
    }
    hadCard.current = hasCard;
  }, [hasCard]);
  return (
    <>
      <div ref={body} className="menu-body" hidden={hasCard} onClickCapture={(e) => (pressed.current = (e.target as Element).closest('button'))}>
        {children}
      </div>
      {hasCard && <Card>{card}</Card>}
    </>
  );
}
