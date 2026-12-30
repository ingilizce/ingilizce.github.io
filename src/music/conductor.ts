/** Hands the notes to the synth a little ahead of time. It knows the clock of the sound, but makes none. */
import { BAR, LENGTH, TEMPO, compose, type Note } from './tune';

export const BEAT = 60 / TEMPO;
/** Seconds of music handed over in advance. The page may freeze that long, for example while the forest is built, and nobody hears it. */
export const AHEAD = 1.5;
/** Seconds before the first note. */
const LEAD_IN = 0.1;

/** `now` is the clock of the sound in seconds; `play` gets each note and its time on that clock. */
export function createConductor(now: () => number, play: (note: Note, at: number) => void) {
  let pass = 0;
  let notes = compose(pass);
  let next = 0;
  /** When this pass started, or would have. */
  let start = 0;

  return {
    /** Goes on with the bar where it stopped. */
    start(bar: number) {
      next = notes.findIndex(({ at }) => at >= bar * BAR);
      start = now() + LEAD_IN - bar * BAR * BEAT;
    },
    /** The bar being heard now. After a freeze the clock may be far ahead of the notes. */
    bar: () => Math.max(0, Math.floor(Math.min((now() - start) / BEAT, notes[next].at) / BAR)),
    /** Call it often. Each call hands over what is due before the next one, and some more. */
    tick() {
      // After a longer freeze the tune goes on where it was, instead of playing all it has missed at once.
      const late = now() - (start + notes[next].at * BEAT);
      if (late > 0) start += late + LEAD_IN;
      while (start + notes[next].at * BEAT < now() + AHEAD) {
        play(notes[next], start + notes[next].at * BEAT);
        if (++next < notes.length) continue;
        next = 0;
        notes = compose(++pass);
        start += LENGTH * BEAT;
      }
    },
  };
}
