/** Below this nobody speaks, however quiet the room is. */
const FLOOR = 0.012;
/** Speech is at least this many times louder than the room. */
const ABOVE_ROOM = 3;
/** Seconds of speech before a pause can be the end; a cough is shorter. */
const ENOUGH = 0.3;
/** Learners stop to think, so the pause at the end is long, in seconds. */
const PAUSE = 1.6;

/** Tells when somebody has finished speaking. Give it the loudness and the time in seconds, again and again. */
export function createSilence() {
  let room = Infinity;
  let spoken = 0;
  let last = 0;
  let lastLoud = 0;
  return (level: number, now: number) => {
    const step = last ? Math.min(0.1, now - last) : 0;
    last = now;
    // The room is the quietest moment so far, and rises slowly in case a fan starts.
    room = Math.min(level, room * (1 + 0.1 * step));
    if (level > Math.max(FLOOR, room * ABOVE_ROOM)) {
      spoken += step;
      lastLoud = now;
    }
    return spoken >= ENOUGH && now - lastLoud >= PAUSE;
  };
}
