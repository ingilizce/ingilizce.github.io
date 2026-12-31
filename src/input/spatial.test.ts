import { expect, it } from 'vitest';
import { nextIn, type Box } from './spatial';

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });

it('moves along a row and into the next one', () => {
  const [a, b, c, d] = [box(0, 0, 100, 40), box(110, 0, 100, 40), box(220, 0, 100, 40), box(0, 50, 300, 40)];
  const all = [a, b, c, d];
  expect(nextIn('right', a, all)).toBe(1);
  expect(nextIn('right', b, all)).toBe(2);
  expect(nextIn('left', c, all)).toBe(1);
  expect(nextIn('down', b, all)).toBe(3);
  expect(nextIn('up', d, all)).toBeGreaterThanOrEqual(0);
  expect(nextIn('up', a, all)).toBe(-1);
  expect(nextIn('right', c, all)).toBe(-1);
});

it('goes straight ahead rather than to something nearer at the side', () => {
  const from = box(0, 0, 100, 40);
  expect(nextIn('down', from, [box(300, 45, 100, 40), box(0, 120, 100, 40)])).toBe(1);
  expect(nextIn('right', from, [box(105, 200, 50, 40), box(400, 5, 50, 30)])).toBe(1);
});

it('leaves out what it lies in, and what lies in another row', () => {
  const button = box(210, 10, 40, 40);
  const plank = box(0, 0, 300, 60);
  expect(nextIn('right', button, [plank])).toBe(-1);
  expect(nextIn('right', box(0, 0, 100, 40), [box(110, 50, 100, 40)])).toBe(-1);
});

it('gets everywhere in letters of uneven rows', () => {
  const rows = [10, 9, 7].map((count, y) => Array.from({ length: count }, (_, x) => box(x * 45 + y * 20, y * 45, 40, 40)));
  const all = rows.flat();
  const seen = new Set([0]);
  const queue = [0];
  for (let at = queue.pop(); at !== undefined; at = queue.pop())
    for (const to of ['up', 'down', 'left', 'right'] as const) {
      const next = nextIn(to, all[at], all);
      if (next < 0 || seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  expect(seen.size).toBe(all.length);
});
