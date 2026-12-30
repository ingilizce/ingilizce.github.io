/** Which thing on the screen comes next in a direction. Pure. */
import type { Direction } from './pad';

export type Box = { left: number; top: number; right: number; bottom: number };

/** Turned so that every direction becomes "to the right". */
function turned({ left, top, right, bottom }: Box, to: Direction): Box {
  if (to === 'right') return { left, top, right, bottom };
  if (to === 'left') return { left: -right, top, right: -left, bottom };
  return to === 'down' ? { left: top, top: left, right: bottom, bottom: right } : { left: -bottom, top: left, right: -top, bottom: right };
}

/** Beside the straight way, a step counts more. */
const ASIDE = 2.5;

/**
 * The index of the nearest box in that direction, or -1. Something straight ahead wins over something nearer at the side.
 * To the left and right only what is roughly in the same row counts; up and down anything does, because rows differ.
 */
export function nextIn(to: Direction, from: Box, boxes: Box[]): number {
  const me = turned(from, to);
  const middle = (me.top + me.bottom) / 2;
  const isAcross = to === 'left' || to === 'right';
  let best = -1;
  let lowest = Infinity;
  boxes.forEach((box, i) => {
    const it = turned(box, to);
    // It must begin and end further on: this leaves out itself and what it lies in.
    if (it.left <= me.left + 1 || it.right <= me.right + 1) return;
    // Overlapping by a little, as in the lines of a text, is still "after it".
    if ((it.left + it.right) / 2 <= me.right - (me.right - me.left) / 4 && it.left < me.right - 4) return;
    const ahead = Math.max(0, it.left - me.right);
    const aside = Math.max(0, it.top - me.bottom, me.top - it.bottom);
    if (isAcross && aside > ahead * 0.5) return;
    const cost = ahead + aside * ASIDE + Math.abs((it.top + it.bottom) / 2 - middle) * 0.15;
    if (cost < lowest) [best, lowest] = [i, cost];
  });
  return best;
}
