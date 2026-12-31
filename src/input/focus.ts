/** Finds what a gamepad can press, and moves the focus there. */
import { isWalking } from '../stores/world';
import type { Direction } from './pad';
import { nextIn, type Box } from './spatial';

const CONTROLS = 'button, a[href], input, textarea, select, summary';
/** What gets the focus in a new step, in this order: the first letter, answer or piece, then the main button. */
const FIRST = ['[data-pad-first]', '.choices button', '.practice-options button', '.tray button', '.piece', '.primary:not(.primary--quiet)'];
/** Of the two, only the letters on the screen are of use to a gamepad. */
const FIELDS = 'input, textarea';

/** The open menu, or else the page. */
export const onTop = () => document.querySelector<HTMLElement>('dialog[open]') ?? document.querySelector<HTMLElement>('.page') ?? document.body;

/** On the screen and ready to be pressed. */
export function isUsable(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement) || !element.matches(CONTROLS) || element.tabIndex < 0) return false;
  if (element.matches(':disabled, [aria-disabled="true"]') || element.closest('[inert]')) return false;
  if (element.matches(FIELDS) && onTop().querySelector('.pad-keys')) return false;
  if (element.checkVisibility?.({ visibilityProperty: true, checkVisibilityCSS: true }) === false) return false;
  return element.getBoundingClientRect().width > 1;
}

export const usable = (selector = CONTROLS, within: Element = onTop()) => [...within.querySelectorAll(selector)].filter(isUsable);

/** What A would press. */
export const chosen = () => {
  const now = document.activeElement;
  return onTop().contains(now) && isUsable(now) ? now : null;
};

/** The ring must show, although no key was pressed. */
export function choose(element: HTMLElement) {
  element.focus({ preventScroll: true, focusVisible: true });
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Where to begin in a new step. Null while you walk and nobody has asked you anything. */
export function firstChoice(): HTMLElement | null {
  const top = onTop();
  const isMenu = top.matches('dialog');
  const place = !isMenu && isWalking() ? top.querySelector('.walk .practice') : top;
  if (!place) return null;
  for (const selector of FIRST) {
    const [first] = usable(selector, place);
    if (first) return first;
  }
  if (place !== top) return null;
  const all = usable(CONTROLS, top);
  return all.find((one) => !one.closest('.menu-head, .bar')) ?? all[0] ?? null;
}

const boxOf = (element: Element): Box => element.getBoundingClientRect();

/** Moves to the nearest thing in that direction. Says whether anything has the focus now. */
export function step(to: Direction): boolean {
  const now = chosen();
  if (!now) {
    const first = firstChoice() ?? usable('.act')[0] ?? usable()[0];
    if (first) choose(first);
    return !!first;
  }
  const others = usable().filter((one) => one !== now);
  const next = others[nextIn(to, boxOf(now), others.map(boxOf))];
  // From the top row of letters, one step too many must not lead to the top of the screen.
  if (next && !(to === 'up' && now.closest('.pad-keys') && !next.closest('.pad-keys'))) choose(next);
  return true;
}

/** The one closest to where something was. */
export function closest(elements: HTMLElement[], { left, top }: Box): HTMLElement | undefined {
  const far = (element: HTMLElement) => {
    const box = boxOf(element);
    return Math.hypot(box.left - left, (box.top - top) * 2);
  };
  return elements.toSorted((a, b) => far(a) - far(b))[0];
}
