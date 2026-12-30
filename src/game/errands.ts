/** Which errand a neighbour has for you, and what one can say when delivering it. Pure: chance and time come from outside. */
import errandsJson from '../content/scenes/errands.json';
import { findSituation, folk, roadmap } from './content';
import { isDue } from './progress';
import type { Errand, Errands } from './errandsSchema';
import type { Bilingual, Phrase } from './schema';
import { shuffle } from './session';
import type { Progress } from './types';

export const { people, errands } = errandsJson as Errands;

const errandsById = new Map(errands.map((one) => [one.id, one]));
export const findErrand = (id: string): Errand => errandsById.get(id)!;

const situations = roadmap.tracks.flatMap((t) => t.stops).flatMap((stop) => (stop.situation ? [findSituation(stop.situation)!] : []));
const phrases = new Map(situations.flatMap((s) => s.phrases).map((phrase) => [phrase.id, phrase]));
export const phraseOf = (errand: Errand): Phrase => phrases.get(errand.phrase)!;

/** The three at the table; every situation has the same. */
const { cast } = situations[0];
/** Anybody in the forest, by folk or cast id. */
export const personOf = (id: string): { name: string; role: Bilingual } => [...folk, ...cast].find((one) => one.id === id)!;
export const seatOf = (id: string) => cast.find((one) => one.id === id)?.seat ?? null;

/** The same as MEETING in src/stores/world.ts, where the cast sits. */
export const TABLE = 'meeting';
/** Where to go with it: a folk id or the table. */
export const spotOf = (id: string) => (seatOf(id) ? TABLE : id);

/** How an errand is written into the diary. */
export const errandEvent = (id: string) => `errand-${id}`;
export const ERRANDS = 'errands';

/** An errand done just now is not asked for again, however the answer was. */
export const REST = 43_200_000;
const rests = (progress: Progress, id: string, now: number) => {
  const done = progress.diary[errandEvent(id)];
  return !!done && now >= done.at && now - done.at < REST;
};

/** Why now: 0 the phrase is due, 1 it was missed before, 2 it was only met. */
function reasonFor({ phrase }: Errand, progress: Progress, now: number) {
  const known = progress.phrases[phrase];
  return isDue(known, now) ? 0 : known.missed > 0 ? 1 : 2;
}

/**
 * What `who` would ask you now, or null. Nobody asks anything while no phrase of yours is due. Otherwise only errands
 * with the best reason are asked for, so a neighbour without one just chats. `away` are those you have turned down.
 */
export function pickErrand(progress: Progress, now: number, who: string, away: string[]): Errand | null {
  if (!Object.entries(progress.phrases).some(([id, known]) => phrases.has(id) && isDue(known, now))) return null;
  const open = errands.filter(({ id, phrase }) => progress.phrases[phrase] && !away.includes(id) && !rests(progress, id, now));
  const reason = (one: Errand) => reasonFor(one, progress, now);
  const best = Math.min(...open.map(reason));
  const known = ({ phrase }: Errand) => progress.phrases[phrase];
  return (
    open
      .filter((one) => one.from === who && reason(one) === best)
      .sort((a, b) => known(a).box - known(b).box || known(a).lastSeen - known(b).lastSeen)[0] ?? null
  );
}

export type Answer = { text: string; isRight: boolean; why: Bilingual; reaction: Bilingual };

/** Everything one can say when delivering, the phrase first. */
export function answersFor(errand: Errand): Answer[] {
  const phrase = phraseOf(errand);
  const wrong = errand.wrong?.map(({ text, why, reaction }) => ({ text, why, reaction: reaction.say })) ?? phrase.traps;
  return [
    { text: phrase.text, isRight: true, why: phrase.use, reaction: errand.reaction.say },
    ...wrong.map(({ text, why, reaction }) => ({ text, isRight: false, why, reaction })),
  ];
}

/** The phrase and two wrong answers, in any order: more would not fit on a phone. */
export function optionsFor(errand: Errand, random: () => number): string[] {
  const [right, ...wrong] = answersFor(errand).map((one) => one.text);
  return shuffle([right, ...shuffle(wrong, random).slice(0, 2)], random);
}
