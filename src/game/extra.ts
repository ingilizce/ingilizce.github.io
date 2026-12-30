/** One round more in a meeting, for something that is not about a phrase. Pure: chance comes from outside. */
import type { Round } from './types';

/** Puts it where it stands alone: not first, not last and not next to a room. Without such a place, or without a round, nothing changes. */
export function addExtra(rounds: Round[], extra: Round | null, random: () => number): Round[] {
  const isRoom = (i: number) => rounds[i].kind === 'room';
  const places = rounds.flatMap((_, i) => (i > 0 && !isRoom(i - 1) && !isRoom(i) ? [i] : []));
  if (!extra || places.length === 0) return rounds;
  return rounds.toSpliced(places[Math.floor(random() * places.length)], 0, extra);
}
