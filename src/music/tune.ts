/** The tune in the background: which notes when. No sound and no browser here. */

/** `at` and `beats` are in beats, `pitch` is a MIDI number, `loud` goes from 0 to 1. */
export type Note = { at: number; beats: number; part: Part; pitch: number; loud: number };
export type Part = 'lead' | 'bass' | 'pad' | 'shaker' | 'wood';

/** Beats per minute, about the pace of a walk without a deadline. */
export const TEMPO = 86;
export const BAR = 4;
/** Eighths in a bar. Everything is written on this grid. */
const SLOTS = 8;
/** The second eighth of each beat comes a little late, which makes the rhythm lean instead of march. */
const SWING = 0.06;

/** F major without its half steps, so that no two notes rub. The digits 1 to 9 below count from the F above middle C. */
const SCALE = [65, 67, 69, 72, 74, 77, 79, 81, 84];

const CHORDS: Record<string, { bass: number; pad: number[] }> = {
  F: { bass: 41, pad: [57, 60, 65] },
  Gm: { bass: 43, pad: [58, 62, 67] },
  Am: { bass: 45, pad: [57, 60, 64] },
  Bb: { bass: 46, pad: [58, 62, 65] },
  C: { bass: 48, pad: [55, 60, 64] },
  Dm: { bass: 50, pad: [57, 62, 65] },
};

type Section = { chords: string; lead: string[]; pad: number; shaker: string; wood: string[]; isWalking: boolean };

/** Loudness per eighth, from 0 to 9. A dot is silence, and there is a lot of it on purpose. */
const SECTIONS: Record<string, Section> = {
  // Somebody has an idea.
  A: {
    chords: 'F Dm Bb C F Am Gm F',
    lead: ['..3.4.6.', '5..3....', '..5.6.5.', '4..2....', '..3.4.6.', '8..4....', '..5.4.2.', '3..1....'],
    pad: 0.6,
    shaker: '.37.2.73',
    wood: ['........', '......5.'],
    isWalking: true,
  },
  // They discuss it.
  B: {
    chords: 'Bb F Gm Dm Bb F Gm C',
    lead: ['5.5.3...', '4.4.1...', '2..3.5..', '3.......', '5.5.6...', '8.6.4...', '5..4.3..', '2.......'],
    pad: 0.6,
    shaker: '.37.2.73',
    wood: ['...5....', '...5..4.'],
    isWalking: true,
  },
  // They look out of the window.
  C: {
    chords: 'Dm Bb F C Dm Bb Gm C',
    lead: ['6.......', '....5.3.', '4.......', '........', '8.......', '....6.5.', '3...2...', '........'],
    pad: 1,
    shaker: '..5...5.',
    wood: ['........'],
    isWalking: false,
  },
};
/** The sections change places every time, so three minutes go by before even the order is the same. */
const ORDERS = ['ABAC', 'BABC'];

/** Beats in one pass through the tune, about a minute and a half. */
export const LENGTH = ORDERS[0].length * SLOTS * BAR;

/** A small random generator (mulberry32): the same seed always gives the same tune. */
export function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** All notes of one pass, in order. Later passes leave out, add and stress other notes, so that no two are the same. */
export function compose(pass: number): Note[] {
  const random = seeded(pass + 1);
  const notes: Note[] = [];
  const add = (part: Part, bar: number, slot: number, pitch: number, loud: number, beats: number) =>
    notes.push({ at: bar * BAR + slot / 2 + (slot % 2) * SWING, beats, part, pitch, loud: loud * (0.85 + 0.15 * random()) });

  for (const [i, name] of [...ORDERS[pass % ORDERS.length]].entries()) {
    const { chords, lead, pad, shaker, wood, isWalking } = SECTIONS[name];
    for (const [j, chord] of chords.split(' ').entries()) {
      const bar = i * SLOTS + j;
      const { bass, pad: tones } = CHORDS[chord];

      for (const tone of tones) add('pad', bar, 0, tone, pad, BAR);
      add('bass', bar, 0, bass, 1, isWalking ? 1.6 : 3.4);
      if (isWalking) add('bass', bar, random() < 0.3 ? 5 : 4, bass > 45 ? bass - 5 : bass + 7, 0.65, 1.2);

      const line = [...lead[j]];
      const first = line.findIndex((digit) => digit !== '.');
      for (const [slot, digit] of line.entries()) {
        // The first note of a bar carries the melody; any other may take a break.
        if (digit === '.' || (pass > 0 && slot > first && random() < 0.15)) continue;
        add('lead', bar, slot, SCALE[Number(digit) - 1], slot % 4 === 0 ? 1 : 0.8, 1);
      }
      // Where the melody rests, somebody lower down sometimes agrees with it.
      if (line.slice(4).every((digit) => digit === '.') && random() < 0.5) {
        add('lead', bar, 5, tones[2], 0.4, 1);
        add('lead', bar, 6, tones[1], 0.45, 1);
      }

      for (const [slot, digit] of [...shaker].entries()) {
        if (digit === '.' || (slot % 2 && random() < 0.3)) continue;
        add('shaker', bar, slot, 0, Number(digit) / 9, 0.25);
      }
      for (const [slot, digit] of [...wood[j % wood.length]].entries()) {
        if (digit !== '.') add('wood', bar, slot, slot % 2 ? 79 : 74, Number(digit) / 9, 0.25);
      }
    }
  }
  return notes.sort((a, b) => a.at - b.at);
}
