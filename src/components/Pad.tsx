import '../styles/pad.css';
import { useEffect, useRef } from 'react';
import type { Bilingual } from '../game/schema';
import { drive } from '../input/drive';
import { labelOf, type Button, type Direction, type Family } from '../input/pad';
import { useMenu } from '../stores/menu';
import { usePad, type Hint } from '../stores/pad';
import { T } from './text';

type Named = Exclude<Button, Direction>;

/** Drawn, because letters for them look different in every font. */
const SHAPES: Partial<Record<Family, Partial<Record<Named, string>>>> = {
  playstation: {
    a: 'M7 7l10 10M17 7L7 17',
    b: 'M12 6.2a5.8 5.8 0 1 0 0 11.6a5.8 5.8 0 0 0 0-11.6',
    x: 'M7 7h10v10H7z',
    y: 'M12 6l6.2 10.8H5.8z',
    view: 'M7 6v5M12 5v6M17 6v5',
    menu: 'M7 8h10M7 12h10M7 16h10',
  },
  xbox: { view: 'M6 6h8v7H6zM10 13v4h8v-7h-4', menu: 'M7 8h10M7 12h10M7 16h10' },
};
const isRound = (button: Named) => button.length === 1 || button === 'view' || button === 'menu';

/** What is really written on that button of this gamepad. */
export function Glyph({ button }: { button: Named }) {
  const family = usePad((s) => s.family);
  const shape = SHAPES[family]?.[button];
  const kind = button === 'ls' || button === 'rs' ? 'glyph--stick' : isRound(button) ? 'glyph--round' : 'glyph--shoulder';
  return (
    <span className={`glyph ${kind}`} aria-hidden="true">
      {shape ? (
        <svg viewBox="0 0 24 24">
          <path d={shape} />
        </svg>
      ) : (
        labelOf(button, family)
      )}
    </span>
  );
}

/** Which button does what a key of the keyboard does. Two keys that can be on the screen together need different ones. */
const FOR_KEY = { E: 'a', P: 'y', T: 'y', R: 'x', J: 'x', G: 'x' } as const;

type KeyProps = { name: keyof typeof FOR_KEY; pad?: undefined } | { name?: undefined; pad: Named };

/**
 * The key that presses the button it stands in: a letter of the keyboard, or a button while a gamepad is in use. The
 * gamepad finds the button by this mark, so nothing else is needed. With `pad` alone there is no key for it.
 */
export function Key({ name, pad = FOR_KEY[name!] }: KeyProps) {
  const isUsed = usePad((s) => s.isUsed);
  if (!isUsed && !name) return null;
  return (
    <kbd aria-hidden="true" data-pad={pad}>
      {isUsed ? <Glyph button={pad} /> : name}
    </kbd>
  );
}

const HINTS: Record<Hint, { buttons: Named[]; text: Bilingual }> = {
  walk: { buttons: ['ls'], text: { en: 'Walk', tr: 'Yürü' } },
  look: { buttons: ['rs'], text: { en: 'Look around', tr: 'Etrafa bak' } },
  choose: { buttons: ['a'], text: { en: 'Choose', tr: 'Seç' } },
  type: { buttons: ['a'], text: { en: 'Write', tr: 'Yaz' } },
  delete: { buttons: ['b'], text: { en: 'Delete', tr: 'Sil' } },
  back: { buttons: ['b'], text: { en: 'Back', tr: 'Geri' } },
  away: { buttons: ['b'], text: { en: 'Stop', tr: 'Bırak' } },
  close: { buttons: ['b'], text: { en: 'Close', tr: 'Kapat' } },
  page: { buttons: ['lb', 'rb'], text: { en: 'Turn the page', tr: 'Sayfa çevir' } },
  move: { buttons: ['lb', 'rb'], text: { en: 'Move the piece', tr: 'Parçayı kaydır' } },
  again: { buttons: ['lt'], text: { en: 'Hear it again', tr: 'Tekrar dinle' } },
  goal: { buttons: ['view'], text: { en: 'Your goal', tr: 'Hedefin' } },
  places: { buttons: ['view'], text: { en: 'Places', tr: 'Yerler' } },
  words: { buttons: ['x'], text: { en: 'Your words', tr: 'Kelimelerin' } },
  menu: { buttons: ['menu'], text: { en: 'Menu', tr: 'Menü' } },
  sound: { buttons: [], text: { en: 'For sound, touch the screen or press a key once.', tr: 'Sesi açmak için bir kez ekrana dokun ya da klavyede bir tuşa bas.' } },
  screen: { buttons: [], text: { en: 'For full screen, this browser needs a click or a key.', tr: 'Tarayıcın tam ekran için bir tıklama ya da klavye tuşu istiyor.' } },
};

/** Listens to gamepads, and shows what their buttons do here in a line at the lower edge, as games on a console do. */
export default function Pad() {
  const isUsed = usePad((s) => s.isUsed);
  const family = usePad((s) => s.family);
  const hints = usePad((s) => s.hints);
  const isMenuOpen = useMenu((s) => s.page !== null);
  const line = useRef<HTMLDivElement>(null);
  const isShown = isUsed && hints.length > 0;

  useEffect(drive, []);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('is-pad', isUsed);
    root.dataset.pad = family;
  }, [isUsed, family]);
  // An open menu lies above the page, and only a popover opened after it lies above the menu.
  useEffect(() => {
    if (!isShown) return;
    const timer = requestAnimationFrame(() => line.current?.showPopover?.());
    return () => {
      cancelAnimationFrame(timer);
      if (line.current?.matches(':popover-open')) line.current.hidePopover();
    };
  }, [isShown, isMenuOpen]);

  if (!isShown) return null;
  return (
    <div ref={line} popover="manual" className="pad-line" data-over={isMenuOpen || undefined} aria-hidden="true">
      {hints.map((hint) => (
        <span key={hint} className={HINTS[hint].buttons.length ? undefined : 'pad-note'}>
          {HINTS[hint].buttons.map((button) => (
            <Glyph key={button} button={button} />
          ))}
          <T {...HINTS[hint].text} />
        </span>
      ))}
    </div>
  );
}
