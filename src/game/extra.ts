/** One round more in a meeting, for something that is not about a phrase. Pure: chance comes from outside. */
import { askEvent, askScenes, planAsk } from './ask';
import { shuffle } from './session';
import { planTune, tuneEvent, tuneScenes } from './tune';
import type { Progress, Round } from './types';

/** The kinds that share this one place, so that meetings get no longer. */
const KINDS = [
  { eventsIn: (situationId: string) => askScenes(situationId).map((scene) => askEvent(scene.id)), plan: planAsk },
  { eventsIn: (situationId: string) => tuneScenes(situationId).map((scene) => tuneEvent(scene.id)), plan: planTune },
];

/** They take turns in each situation: first a kind not played there yet, then the one played longest ago. Null if there is none. */
export function planExtra(situationId: string, progress: Progress, random: () => number): Round | null {
  const lastPlayed = ({ eventsIn }: (typeof KINDS)[number]) => Math.max(0, ...eventsIn(situationId).map((event) => progress.diary[event]?.at ?? 0));
  const [kind] = shuffle(KINDS.filter((one) => one.eventsIn(situationId).length > 0), random).sort((a, b) => lastPlayed(a) - lastPlayed(b));
  return kind ? kind.plan(situationId, progress, random) : null;
}

/** Puts it where it stands alone: not first, not last and not next to a room. Without such a place, or without a round, nothing changes. */
export function addExtra(rounds: Round[], extra: Round | null, random: () => number): Round[] {
  const isRoom = (i: number) => rounds[i].kind === 'room';
  const places = rounds.flatMap((_, i) => (i > 0 && !isRoom(i - 1) && !isRoom(i) ? [i] : []));
  if (!extra || places.length === 0) return rounds;
  return rounds.toSpliced(places[Math.floor(random() * places.length)], 0, extra);
}
