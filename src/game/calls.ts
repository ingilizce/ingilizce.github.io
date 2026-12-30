/** Catching fast speech on the tin-can telephone: which call is next, and what its words are. Pure, like overhear.ts. */
import callsJson from '../content/scenes/calls.json';
import type { Call, Calls } from './callsSchema';
import type { Progress } from './types';

export const { calls, stand } = callsJson as unknown as Calls;

export const findCall = (id: string): Call => calls.find((call) => call.id === id)!;
export const callKey = ({ id }: Call) => `call-${id}`;
/** The right answer comes first in the content. */
export const RIGHT = 0;

/** What the store of the walk calls the telephone. */
export const PHONE = 'tin-can-phone';
/** How close to it you have to stand, in metres. */
export const PHONE_REACH = 0.8;
export const isAtPhone = (x: number, z: number) => Math.hypot(stand[0] - x, stand[1] - z) < PHONE_REACH;

/** What you did not understand comes back first, then what is new, then the call you heard longest ago. */
export function pickCall({ diary }: Progress): Call {
  const rank = (call: Call) => {
    const memory = diary[callKey(call)];
    return !memory ? 1 : memory.last === 'missed' ? 0 : 2;
  };
  const heardAt = (call: Call) => diary[callKey(call)]?.at ?? 0;
  return calls.toSorted((a, b) => rank(a) - rank(b) || heardAt(a) - heardAt(b))[0];
}

/** `full` is what a short word stands for; null if it is said as it is written. */
export type Word = { text: string; full: string | null };

/** The line as it sounds, word by word. */
export const wordsOf = ({ say, shown, short }: Call): Word[] =>
  (shown ?? say.en).split(' ').map((text) => ({ text, full: short.find(({ word }) => word === text)?.full ?? null }));

/** A hole for a hidden word. There are only three sizes, so that it does not tell too much. */
export const holeFor = (text: string) => '_'.repeat(text.length < 4 ? 4 : text.length < 7 ? 6 : 8);
