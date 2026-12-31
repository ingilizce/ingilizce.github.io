/**
 * Plays the game with a gamepad. It only does what a person could do with the page: move the focus, press buttons, and
 * push the same stick that a thumb pushes on a phone. So a new part of the game needs nothing but normal HTML here.
 */
import { useCalls } from '../stores/calls';
import { useErrands } from '../stores/errands';
import { useGame } from '../stores/game';
import { isMenuOpen, useMenu } from '../stores/menu';
import { useMessages } from '../stores/messages';
import { useOverhear } from '../stores/overhear';
import { isPadUsed, usePad, type Hint } from '../stores/pad';
import { usePromises } from '../stores/promises';
import { companion, useStroll } from '../stores/stroll';
import { useWords } from '../stores/words';
import { gaze, isWalking, stick, useWorld } from '../stores/world';
import { isSilenced, wakeContext } from '../voice/context';
import { choose, chosen, closest, firstChoice, isUsable, onTop, step, usable } from './focus';
import { createRepeater, directionOf, familyOf, readPad, type Button, type Direction, type Reading } from './pad';

/** Seconds of walking and of looking around, after which nobody needs to be told how. */
const LEARNED = 3;
/** Milliseconds: a press this soon after the focus has jumped was meant for what was there before. */
const GUARD = 250;
/** Some consoles also send a press as a key or move a pointer. For this long, that is an echo. */
const ECHO = 150;
/** The way of the mouse, in pixels, from which on it is in use. */
const NUDGE = 24;
/** How often the line of hints is looked at again when nothing has changed. */
const REFRESH = 500;
/** How long the line says that the browser refuses full screen. */
const TOLD = 6000;

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const isLoading = () => !!document.querySelector('main[inert]');
const inMeeting = () => useGame.getState().screen === 'meeting';
/** In the forest, with nothing in front of it. */
const isOut = () => !isMenuOpen() && isWalking();
/** The scene draws only when something happens. */
const stir = () => window.dispatchEvent(new Event('pad'));

/** The button that says it is pressed with this one (`Key` in Pad.tsx). */
const buttonFor = (button: Button) =>
  [...onTop().querySelectorAll(`[data-pad="${button}"]`)].map((mark) => mark.closest('button')).find((one): one is HTMLButtonElement => isUsable(one));
const lastOf = (selector: string) => usable(selector).at(-1);

/** While you choose an answer in the forest, the stick chooses too. On a walk with somebody it goes on walking. */
const picksAnswer = () => !companion() && usable('.walk .practice-options button').length > 0;

/** Ends what is going on with somebody, as walking away does. False if there was nothing. */
function stepAway(): boolean {
  const { find, practice, putBack, stop } = useWords.getState();
  const inMenu = isMenuOpen();
  if (find) putBack();
  else if (practice) stop();
  else if (useOverhear.getState().now) useOverhear.getState().leave();
  else if (useCalls.getState().now) useCalls.getState().leave();
  else if (inMenu && useStroll.getState().now) useStroll.getState().leave();
  else if (useWorld.getState().talk) useWorld.setState({ talk: null });
  else {
    const before = [useErrands.getState().errand, usePromises.getState().fetched, useMessages.getState().message];
    useErrands.getState().leave();
    usePromises.getState().leave();
    useMessages.getState().leave();
    const after = [useErrands.getState().errand, usePromises.getState().fetched, useMessages.getState().message];
    return before.some((one, i) => one !== after[i]);
  }
  return true;
}

/** What B does here. Null for nothing. */
function backNow(): { hint: Hint; go: () => void } | null {
  const erase = usable('[data-pad-delete]')[0];
  if (erase) return { hint: 'delete', go: () => erase.click() };
  const { page, open, close } = useMenu.getState();
  if (page === 'home') return { hint: 'close', go: close };
  const back = lastOf('[data-back]');
  if (back) return { hint: 'back', go: () => back.click() };
  if (page) return { hint: 'back', go: () => stepAway() || open() };
  // Leaving would cost the meeting, so it takes a second step in the menu.
  if (inMeeting()) return { hint: 'menu', go: () => open() };
  if (isWalking() && !companion()) return { hint: 'away', go: stepAway };
  return null;
}

/** The words for beginners are on the screen and tell how to walk. */
const isTold = () => !!document.querySelector('.walk-hint');
const isBusyInForest = () => !!document.querySelector('.walk .practice, .walk .bubble');

function hintsNow(isFullscreenRefused: boolean, knowsWalking: boolean): Hint[] {
  if (isLoading()) return [];
  const hints: Hint[] = [];
  const isAbroad = isOut();
  const back = backNow();
  const hasKeys = usable('.pad-keys button').length > 0;
  if (isAbroad && !picksAnswer()) {
    if (!knowsWalking && !isBusyInForest() && !isTold()) hints.push('walk', 'look');
    // On a walk with somebody the stick goes on walking, and the cross chooses.
    if (usable('.walk .practice-options button').length > 0) hints.push('choose');
  } else if (hasKeys) hints.push('type');
  else hints.push('choose');
  if (usable('.sentence .tile').length > 0) hints.push('move');
  if (usable('[data-turn]').length > 0) hints.push('page');
  if (back && back.hint !== 'menu' && (back.hint !== 'away' || isBusyInForest())) hints.push(back.hint);
  if (isAbroad && knowsWalking && !isBusyInForest()) {
    hints.push('places');
    if (!buttonFor('x')) hints.push('words');
  }
  if (!isMenuOpen()) {
    if (usable('.replay').length > 0) hints.push('again');
    if (usable('.aim button').length > 0) hints.push('goal');
    hints.push('menu');
  }
  if (isSilenced()) hints.push('sound');
  if (isFullscreenRefused) hints.push('screen');
  return hints;
}

/** Starts listening to gamepads. Returns what ends it. */
export function drive(): () => void {
  let frame = 0;
  /** Which of several gamepads is in use: the last one touched. */
  let mine: number | null = null;
  const before = new Map<number, Reading>();
  let direction: Direction | null = null;
  const repeatStep = createRepeater<Direction>();
  const repeatErase = createRepeater<true>();
  /** The stick has changed its meaning while it was pushed: it must come back to the middle first. */
  let isLocked = false;
  let didPick = false;
  let settledAt = -Infinity;
  let activeAt = -Infinity;
  let refreshAt = 0;
  let refusedUntil = 0;
  /** Seconds. */
  let walked = 0;
  let looked = 0;
  let last = 0;
  let isChanged = true;
  let focused: Element | null = null;
  /** Where one was in the menu before going deeper. */
  let page = useMenu.getState().page;
  let cameFrom = -1;

  const letGo = () => {
    // A thumb may be on the stick of the screen: only what this moved comes to rest.
    if (isPadUsed()) stick.x = stick.y = 0;
    gaze.x = gaze.y = gaze.zoom = 0;
    direction = null;
    repeatStep(null, 0);
    repeatErase(null, 0);
  };

  const showHints = (time: number) => {
    refreshAt = time + REFRESH;
    const hints = hintsNow(time < refusedUntil, walked > LEARNED && looked > LEARNED / 3);
    if (hints.join() !== usePad.getState().hints.join()) usePad.setState({ hints });
  };

  /** In a new step the focus goes to its first answer, unless something that can be pressed has it already. */
  const settle = (time: number) => {
    isChanged = false;
    const now = useMenu.getState().page;
    if (page === null) cameFrom = -1;
    const isBack = now === 'home' && page !== null && page !== 'home' && cameFrom >= 0;
    if (!chosen()) {
      const first = (isBack && usable()[cameFrom]) || firstChoice();
      if (first) {
        choose(first);
        settledAt = time;
        stir();
      }
    }
    page = now;
    focused = document.activeElement;
    showHints(time);
  };

  const press = (element: HTMLElement) => {
    if (isMenuOpen()) cameFrom = useMenu.getState().page === 'home' ? usable().indexOf(element) : cameFrom;
    const box = element.getBoundingClientRect();
    const isPiece = !!element.closest('.tray');
    element.click();
    // The next piece is the one beside it, not the first of them all.
    if (isPiece)
      requestAnimationFrame(() => {
        const next = closest(usable('.tray button'), box);
        if (next) choose(next);
      });
  };

  const onPress = (button: Button, time: number, isFresh: boolean) => {
    if (isLoading() && button !== 'a') return;
    const { open, close } = useMenu.getState();
    const now = chosen();
    if (button === 'a') {
      // Whoever has just taken up the gamepad sees first what this would press.
      if (now && (isFresh || time - settledAt < GUARD)) return;
      const target = now ?? buttonFor('a');
      if (target) press(target);
    } else if (button === 'b') backNow()?.go();
    else if (button === 'menu') isMenuOpen() ? close() : open();
    else if (button === 'lb' || button === 'rb') {
      const turner = lastOf(`[data-turn="${button === 'lb' ? 'back' : 'on'}"]`);
      if (turner) {
        turner.click();
        // Reading on is not choosing: whatever would have gone on still does.
        if (now)
          requestAnimationFrame(() => {
            // Where the pages lead on into the next section of the menu, its name takes over.
            const still = now.matches('.menu-tab') ? usable('.menu-tab[aria-current="true"]')[0] : now;
            if (isUsable(still ?? null)) choose(still);
          });
        return;
      }
      const tiles = usable('.sentence .tile');
      if (!tiles.length) return;
      // The tile listens to the arrow keys; without one in hand, the last one is taken.
      if (now && tiles.includes(now)) now.dispatchEvent(new KeyboardEvent('keydown', { key: button === 'lb' ? 'ArrowLeft' : 'ArrowRight', bubbles: true, cancelable: true }));
      else choose(tiles.at(-1)!);
    } else if (button === 'x' || button === 'y') {
      const target = buttonFor(button);
      if (target) press(target);
      else if (button === 'x' && isOut() && !isBusyInForest()) open('words');
    } else if (button === 'view') {
      if (isMenuOpen()) return;
      const goal = usable('.aim button')[0];
      if (goal) goal.click();
      else if (!inMeeting() && useGame.getState().screen === 'map') open('places');
    } else if (button === 'lt' && !isOut()) usable('.replay')[0]?.click();
  };

  const act = (now: Reading, old: Reading, time: number, isFresh: boolean) => {
    const isAbroad = isOut();
    const doesPick = !isAbroad || picksAnswer();
    if (doesPick !== didPick) {
      didPick = doesPick;
      isLocked = true;
    }
    const isPushed = Math.hypot(now.left.x, now.left.y) > 0;
    if (!isPushed) isLocked = false;

    // Walk and look around
    const walks = isAbroad && !doesPick && !isLocked;
    if (walks && isPushed && !Math.hypot(old.left.x, old.left.y)) stick.rests = false;
    [stick.x, stick.y] = walks ? [now.left.x, now.left.y] : [0, 0];
    [gaze.x, gaze.y, gaze.zoom] = isAbroad ? [now.right.x, now.right.y, now.lt - now.rt] : [0, 0, 0];
    const active = document.activeElement;
    if (walks && isPushed && active instanceof HTMLElement && isUsable(active) && !active.closest('.practice')) active.blur();

    // Move the focus
    direction = doesPick && !isLocked ? directionOf(now.left, direction) : null;
    const cross = (['up', 'down', 'left', 'right'] as const).find((one) => now.held.has(one));
    const to = repeatStep(cross ?? direction, time);
    if (to && !isLoading()) {
      step(to);
      settledAt = -Infinity;
      focused = document.activeElement;
    }

    for (const button of now.held) if (!old.held.has(button)) onPress(button, time, isFresh);
    // A held B goes on deleting letters, and does nothing else.
    const erase = now.held.has('b') ? usable('[data-pad-delete]')[0] : undefined;
    if (repeatErase(now.held.has('b') || null, time) && old.held.has('b')) erase?.click();
  };

  const poll = (time: number) => {
    frame = requestAnimationFrame(poll);
    const passed = Math.min(0.1, (time - last) / 1000);
    last = time;
    if (stick.x || stick.y) walked += passed;
    if (gaze.x || gaze.y) looked += passed;
    for (const pad of navigator.getGamepads()) {
      const now = pad?.connected ? readPad(pad) : null;
      if (!pad || !now) continue;
      // Browsers show a gamepad only once a button is down. That press says who plays, and does nothing else.
      const isNew = !before.has(pad.index) && now.held.size > 0;
      const old = before.get(pad.index) ?? now;
      before.set(pad.index, now);
      const isPressed = isNew || [...now.held].some((button) => !old.held.has(button)) || Math.hypot(now.left.x, now.left.y) > 0.5 || Math.hypot(now.right.x, now.right.y) > 0.5;
      const isMine = mine === pad.index && isPadUsed();
      if (!isMine && !isPressed) continue;
      if (!isMine) {
        letGo();
        mine = pad.index;
        usePad.setState({ isUsed: true, family: familyOf(pad.id) });
        isChanged = true;
      }
      const isHeld = now.held.size > 0 || [now.left, now.right].some(({ x, y }) => x || y) || now.lt + now.rt > 0.05;
      const wasHeld = old.held.size > 0 || [old.left, old.right].some(({ x, y }) => x || y);
      if (isHeld || wasHeld) {
        activeAt = time;
        // A browser that takes this for a gesture allows sound from now on.
        if (isPressed && isSilenced()) wakeContext();
        act(now, old, time, !isMine);
        stir();
      }
    }
    if (isPadUsed() && (isChanged || focused !== document.activeElement)) settle(time);
    else if (isPadUsed() && time > refreshAt) showHints(time);
  };

  const connected = () => [...navigator.getGamepads()].filter((pad) => pad?.connected);
  const start = () => {
    cancelAnimationFrame(frame);
    if (!document.hidden && connected().length > 0) frame = requestAnimationFrame(poll);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    letGo();
  };
  const onGone = ({ gamepad }: GamepadEvent) => {
    before.delete(gamepad.index);
    if (gamepad.index === mine) {
      letGo();
      mine = null;
      usePad.setState({ isUsed: false });
    }
    if (!connected().length) stop();
  };
  const onVisibility = () => {
    if (!document.hidden) return start();
    stop();
    before.clear();
  };

  const other = () => {
    if (!isPadUsed()) return;
    letGo();
    usePad.setState({ isUsed: false });
  };
  const isEcho = () => performance.now() - activeAt < ECHO;
  let moved = 0;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || !isPadUsed()) return;
    // A page that moves under the mouse, or a bump of the table, is not somebody who wants to use it.
    moved = isEcho() ? 0 : moved + Math.hypot(e.movementX, e.movementY);
    if (moved < NUDGE) return;
    moved = 0;
    other();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!e.isTrusted || !isPadUsed()) return;
    if (!isEcho() && !e.code.startsWith('Gamepad') && !e.key.startsWith('Gamepad')) return other();
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const onDown = () => isEcho() || other();
  const onRefused = () => (refusedUntil = performance.now() + TOLD);

  const observer = new MutationObserver(() => (isChanged = true));
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'inert', 'disabled', 'aria-disabled', 'data-answered', 'data-off-page'] });

  // Somebody has cooled: a nudge that one feels more than notices.
  const unsubscribe = useGame.subscribe(({ moods }, old) => {
    if (moods === old.moods || mine === null || !isPadUsed() || isStill()) return;
    if (!Object.keys(moods).some((who) => moods[who] < (old.moods[who] ?? 0))) return;
    void navigator.getGamepads()[mine]?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 130, weakMagnitude: 0.35, strongMagnitude: 0.15 }).catch(() => {});
  });

  // Older Edge on Xbox moves a pointer with the stick unless a page asks for the gamepad itself.
  if ('gamepadInputEmulation' in navigator) navigator.gamepadInputEmulation = 'gamepad';
  start();
  window.addEventListener('gamepadconnected', start);
  window.addEventListener('gamepaddisconnected', onGone);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('fullscreenerror', onRefused);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerdown', onDown);
  window.addEventListener('wheel', other, { passive: true });
  window.addEventListener('keydown', onKey, true);
  return () => {
    stop();
    unsubscribe();
    observer.disconnect();
    usePad.setState({ isUsed: false });
    window.removeEventListener('gamepadconnected', start);
    window.removeEventListener('gamepaddisconnected', onGone);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('fullscreenerror', onRefused);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('wheel', other);
    window.removeEventListener('keydown', onKey, true);
  };
}
