import { describe, expect, it } from 'vitest';
import { BUTTONS, createRepeater, deadZone, directionOf, familyOf, labelOf, readPad, type RawPad } from './pad';

const raw = (over: Partial<RawPad> = {}, down: number[] = []): RawPad => ({
  id: '',
  mapping: 'standard',
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
  ...over,
});

describe('dead zone', () => {
  it('ignores a stick that does not quite come back to the middle', () => {
    expect(deadZone(0.1, -0.12)).toEqual({ x: 0, y: 0 });
    expect(deadZone(NaN, 0)).toEqual({ x: 0, y: 0 });
  });
  it('starts from nothing, reaches everything, and keeps the direction', () => {
    expect(deadZone(0.19, 0).x).toBeLessThan(0.02);
    expect(deadZone(0.95, 0).x).toBeCloseTo(1);
    const { x, y } = deadZone(0.4, 0.3);
    expect(x / y).toBeCloseTo(4 / 3);
    // Some sticks reach the corners of a square.
    const corner = deadZone(1, 1);
    expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(1);
  });
});

describe('reading a pad', () => {
  it('names the buttons of the standard mapping, with y up', () => {
    const now = readPad(raw({ axes: [0, -1, 0, 0] }, [0, 5, 13]))!;
    expect([...now.held]).toEqual(['a', 'rb', 'down']);
    expect(now.left).toEqual({ x: 0, y: 1 });
  });
  it('knows the order of Firefox on Linux', () => {
    const buttons = Array.from({ length: 11 }, (_, i) => ({ pressed: i === 7, value: i === 7 ? 1 : 0 }));
    const now = readPad({ id: '', mapping: '', buttons, axes: [0, 0, -1, 0, 0, 1, -1, 0] })!;
    expect([...now.held].sort()).toEqual(['left', 'menu', 'rt']);
    expect(now.lt).toBe(0);
  });
  it('leaves other things alone', () => {
    expect(readPad(raw({ mapping: '', axes: [0, 0], buttons: [] }))).toBeNull();
  });
});

describe('whose pad it is', () => {
  it.each([
    ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'xbox'],
    ['Steam Deck Controller', 'xbox'],
    ['', 'xbox'],
    ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'playstation'],
    ['054c-05c4-Wireless Controller', 'playstation'],
    ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'xbox'],
    ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'nintendo'],
    ['Joy-Con L+R', 'nintendo'],
  ])('%s', (id, family) => expect(familyOf(id)).toBe(family));

  it('shows what is written on the button', () => {
    expect(labelOf('a', 'xbox')).toBe('A');
    expect(labelOf('a', 'nintendo')).toBe('B');
    expect(labelOf('x', 'nintendo')).toBe('Y');
    expect(labelOf('b', 'playstation')).toBe('○');
    const named = BUTTONS.filter((button) => !['up', 'down', 'left', 'right'].includes(button)) as Parameters<typeof labelOf>[0][];
    for (const family of ['xbox', 'playstation', 'nintendo'] as const) expect(new Set(named.map((button) => labelOf(button, family))).size).toBeGreaterThanOrEqual(family === 'nintendo' ? 10 : 12);
  });
});

describe('a stick as a cross', () => {
  it('needs a real push, and holds on a little longer', () => {
    expect(directionOf({ x: 0.5, y: 0 }, null)).toBeNull();
    expect(directionOf({ x: 0.7, y: 0 }, null)).toBe('right');
    expect(directionOf({ x: 0.5, y: 0 }, 'right')).toBe('right');
    expect(directionOf({ x: 0, y: -0.8 }, null)).toBe('down');
  });
  it('does not flicker on a diagonal', () => {
    expect(directionOf({ x: 0.6, y: 0.65 }, 'right')).toBe('right');
    expect(directionOf({ x: 0.65, y: 0.6 }, 'up')).toBe('up');
  });
});

it('repeats what is held down, after a while', () => {
  const repeat = createRepeater<string>();
  const heard = (from: number, to: number, held: string | null) => {
    let count = 0;
    for (let time = from; time < to; time += 16) if (repeat(held, time)) count++;
    return count;
  };
  expect(heard(0, 300, 'up')).toBe(1);
  expect(heard(300, 400, 'up')).toBe(1);
  expect(heard(400, 800, 'up')).toBeGreaterThan(2);
  expect(heard(800, 900, null)).toBe(0);
  expect(heard(900, 1000, 'up')).toBe(1);
  // Another direction counts at once.
  expect(heard(1000, 1016, 'down')).toBe(1);
});
