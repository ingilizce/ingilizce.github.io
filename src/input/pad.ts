/** What a gamepad says, made simple. Pure: the polling is in drive.ts. */

export type Family = 'xbox' | 'playstation' | 'nintendo';
/** By position, as in the standard mapping: `a` is the lower button, whatever is written on it. */
export const BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs', 'up', 'down', 'left', 'right'] as const;
export type Button = (typeof BUTTONS)[number];
export type Direction = 'up' | 'down' | 'left' | 'right';
/** From -1 to 1: x to the right, y up. */
export type Push = { x: number; y: number };
export type Reading = { held: Set<Button>; left: Push; right: Push; /** How far the triggers are pressed, from 0 to 1. */ lt: number; rt: number };

/** The parts of a `Gamepad` that are read here. */
export type RawPad = { id: string; mapping: string; axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] };

/** Sticks never rest exactly in the middle, and do not quite reach the edge. */
const INNER = 0.18;
const OUTER = 0.92;

/** Nothing in the middle, everything at the edge, and smooth between them. The direction stays. */
export function deadZone(x: number, y: number): Push {
  const far = Math.hypot(x, y);
  if (!(far > INNER)) return { x: 0, y: 0 };
  const share = Math.min(1, (far - INNER) / (OUTER - INNER)) / far;
  return { x: x * share, y: y * share };
}

/** Linux in Firefox: the triggers and the cross are axes, and the buttons are in another order. */
const LINUX: (Button | null)[] = ['a', 'b', 'x', 'y', 'lb', 'rb', 'view', 'menu', null, 'ls', 'rs'];

/** Null for things that are no gamepad as we know them: wheels, pedals, old joysticks. */
export function readPad({ mapping, axes, buttons }: RawPad): Reading | null {
  const isDown = (i: number) => !!buttons[i] && (buttons[i].pressed || buttons[i].value > 0.5);
  if (mapping === 'standard' || (buttons.length >= 16 && axes.length >= 4)) {
    return {
      held: new Set(BUTTONS.filter((_, i) => isDown(i))),
      left: deadZone(axes[0] ?? 0, -(axes[1] ?? 0)),
      right: deadZone(axes[2] ?? 0, -(axes[3] ?? 0)),
      lt: buttons[6]?.value ?? 0,
      rt: buttons[7]?.value ?? 0,
    };
  }
  if (buttons.length !== 11 || axes.length !== 8) return null;
  const held = new Set(LINUX.filter((button, i): button is Button => button !== null && isDown(i)));
  // A trigger rests at -1.
  const [lt, rt] = [(axes[2] + 1) / 2, (axes[5] + 1) / 2];
  if (lt > 0.5) held.add('lt');
  if (rt > 0.5) held.add('rt');
  if (axes[6]) held.add(axes[6] < 0 ? 'left' : 'right');
  if (axes[7]) held.add(axes[7] < 0 ? 'up' : 'down');
  return { held, left: deadZone(axes[0], -axes[1]), right: deadZone(axes[3], -axes[4]), lt, rt };
}

/** The maker's number is in the id in most browsers, the name in the others. Everything else is labelled like an Xbox pad, as most of them are. */
export function familyOf(id: string): Family {
  if (/054c|playstation|dual ?(shock|sense)|\bps[345]\b|^wireless controller/i.test(id)) return 'playstation';
  if (/057e|nintendo|joy-?con|switch|^pro controller/i.test(id)) return 'nintendo';
  return 'xbox';
}

type Named = Exclude<Button, Direction>;
const LABELS: Record<Family, Record<Named, string>> = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', view: '⧉', menu: '≡', ls: 'L', rs: 'R' },
  playstation: { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', view: 'Create', menu: 'Options', ls: 'L', rs: 'R' },
  // Here the lower button is B, and the left one Y.
  nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', view: '−', menu: '+', ls: 'L', rs: 'R' },
};
export const labelOf = (button: Named, family: Family) => LABELS[family][button];

/** A pushed stick counts as a direction from here on, and until it has come back to there. */
const PUSHED = 0.6;
const RELEASED = 0.4;

export function directionOf({ x, y }: Push, before: Direction | null): Direction | null {
  if (Math.hypot(x, y) < (before ? RELEASED : PUSHED)) return null;
  // Close to a diagonal it stays with what it was.
  const isAcross = Math.abs(x) > Math.abs(y) * (before === 'left' || before === 'right' ? 0.7 : before ? 1.4 : 1);
  return isAcross ? (x < 0 ? 'left' : 'right') : y < 0 ? 'down' : 'up';
}

/** Milliseconds until something held down counts again, and between the times after that. */
const FIRST = 380;
const NEXT = 110;

/** Says when something that may be held down counts: at once, and then again and again. */
export function createRepeater<T>() {
  let now: T | null = null;
  let due = 0;
  return (held: T | null, time: number): T | null => {
    if (held !== now) {
      now = held;
      due = time + FIRST;
      return held;
    }
    if (held === null || time < due) return null;
    due = time + NEXT;
    return held;
  };
}
