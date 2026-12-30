/** A small situation for tests: ten phrases, three cues each. */
import type { Phrase, Situation } from './schema';
import { piecesOf } from './tune';
import type { TuneRound } from './types';

const both = (text: string) => ({ en: text, tr: `${text} (tr)` });
const cast = ['ada', 'ben', 'cem'];

const phrase = (n: number): Phrase => ({
  id: `phrase-${n}`,
  text: `I'm not sure plan ${n} works.`,
  tr: `Plan ${n} işe yarar mı emin değilim.`,
  tone: 'soft',
  use: both(`Use ${n}`),
  chunks: ["I'm not", 'sure', `plan ${n}`, 'works.'],
  decoys: ['am'],
  meaning: {
    text: `I disagree with plan ${n}`,
    wrong: [
      { text: `I like plan ${n}`, why: both('No') },
      { text: `I forgot plan ${n}`, why: both('No') },
    ],
  },
  cues: cast.map((speaker) => ({ speaker, line: both(`${speaker} on plan ${n}`), reaction: both('Good point.') })),
  traps: [
    { text: `Plan ${n} is bad.`, kind: 'too-blunt', why: both('Too hard'), reaction: both('Wow.') },
    { text: `I'm not sure plan ${n} works am`, kind: 'grammar', why: both('Extra am'), reaction: both('Excuse me?') },
  ],
});

export const fixture: Situation = {
  id: 'test-meeting',
  title: both('Test'),
  brief: both('Brief'),
  goal: both('Goal'),
  cast: [
    { id: 'ada', name: 'Ada', animal: 'fox', voice: 'grace', role: both('Boss'), seat: 'left' },
    { id: 'ben', name: 'Ben', animal: 'bear', voice: 'otis', role: both('Sales'), seat: 'middle' },
    { id: 'cem', name: 'Cem', animal: 'squirrel', voice: 'martha', role: both('Design'), seat: 'right' },
  ],
  phrases: Array.from({ length: 10 }, (_, i) => phrase(i)),
  endings: { great: both('Great'), okay: both('Okay'), bad: both('Bad') },
};

/** Every way to switch the pieces of a tune round, from none to all. */
export function waysToSay(round: TuneRound): string[][] {
  const ids = piecesOf(round).map((piece) => piece.id);
  return Array.from({ length: 2 ** ids.length }, (_, n) => ids.filter((_, i) => n & (1 << i)));
}

/** Repeatable random numbers (mulberry32). */
export function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
