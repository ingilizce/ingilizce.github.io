/** "Read the room": you know what to say, and choose how to say it to this listener. Pure: chance comes from outside. */
import content from '../content/scenes/read-the-room.json';
import type { RoomContent, RoomSet, Tone } from './roomSchema';
import type { Bilingual, Phrase } from './schema';
import { shuffle } from './session';
import type { Feedback, Progress, RoomRound, Round } from './types';

const { people, stakes, sets } = content as RoomContent;

const ROOMS = 2;
const TONES: Tone[] = ['soft', 'neutral', 'firm'];

/** What can matter more than anybody's habit. */
export const STAKES: Bilingual = stakes;
/** How a person likes to be spoken to. The same in every situation. */
export const listeningOf = (id: string): Bilingual | undefined => people.find((one) => one.id === id)?.how;
export const roomsFor = (situationId: string): RoomSet[] => sets.filter((set) => set.situation === situationId);

export function makeRoom(set: RoomSet, random: () => number): RoomRound {
  const options = TONES.map((tone) => {
    const { say, why, reaction } = set.versions[tone];
    return { text: say, tone, correct: tone === set.best, trap: null, why, reaction: reaction.say };
  });
  return {
    id: set.id,
    kind: 'room',
    phraseId: set.phraseId,
    speaker: set.listener,
    line: set.line.say,
    isReturn: false,
    intent: set.intent,
    stakes: set.stakes,
    options: shuffle(options, random).map((option, i) => ({ id: `${set.id}-${i}`, ...option })),
  };
}

/**
 * Puts rooms in the place of reply rounds, so a meeting keeps its length.
 * Best is a room around a phrase of this meeting: it takes over that phrase's reply.
 * Another one takes the reply of a phrase that is practised elsewhere in the meeting too.
 */
export function mixRooms(rounds: Round[], sets: RoomSet[], random: () => number): Round[] {
  const mixed = [...rounds];
  const taken: RoomSet[] = [];
  const count = (id: string) => mixed.filter((r) => r.phraseId === id).length;
  const ownPlace = (set: RoomSet) => mixed.findIndex((r) => r.phraseId === set.phraseId && r.kind === 'reply');
  const strangePlaces = () => mixed.flatMap((r, i) => (r.kind === 'reply' && count(r.phraseId) > 1 ? [i] : []));

  const all = shuffle(sets, random);
  while (taken.length < ROOMS) {
    const open = all.filter(
      (set) =>
        !taken.some((other) => other.phraseId === set.phraseId || (other.stakes && set.stakes)) &&
        (ownPlace(set) >= 0 || (count(set.phraseId) === 0 && strangePlaces().length > 0)),
    );
    const isNew = (set: RoomSet) => !taken.some((other) => other.listener === set.listener);
    const score = (set: RoomSet) => (ownPlace(set) >= 0 ? 2 : 0) + (isNew(set) ? 1 : 0);
    const set = open.toSorted((a, b) => score(b) - score(a))[0];
    if (!set) break;
    const places = strangePlaces();
    const place = ownPlace(set) >= 0 ? ownPlace(set) : places[Math.floor(random() * places.length)];
    mixed[place] = makeRoom(set, random);
    taken.push(set);
  }
  return mixed;
}

/** The version that fits this listener and this moment. */
export const bestOf = (round: RoomRound) => round.options.find((option) => option.correct)!;

/**
 * What an answer in a room says about the phrase itself. Right only if it was the phrase that fitted and was chosen.
 * Anything else is about the listener, not about the English, so the phrase stays where it is. So does one not met yet.
 */
export const provesPhrase = (round: RoomRound, answer: string, phrase: Phrase, progress: Progress) =>
  answer === phrase.text && bestOf(round).text === answer && phrase.id in progress.phrases;

/** How the chosen tone lands next to the one that fits. */
export function fitOf(round: RoomRound, feedback: Pick<Feedback, 'answer'>, name: string): Bilingual {
  const best = bestOf(round);
  const chosen = round.options.find((option) => option.text === feedback.answer) ?? best;
  const [en, tr] = round.stakes ? ['this moment', 'Bu an'] : [name, name];
  if (chosen === best) return { en: `Just right for ${en}`, tr: `${tr} için tam kararında` };
  if (chosen.tone === 'soft') return { en: `Too soft for ${en}`, tr: `${tr} için fazla yumuşak` };
  if (chosen.tone === 'firm') return { en: `Too hard for ${en}`, tr: `${tr} için fazla sert` };
  return best.tone === 'firm'
    ? { en: `Not direct enough for ${en}`, tr: `${tr} için yeterince net değil` }
    : { en: `Too dry for ${en}`, tr: `${tr} için fazla kuru` };
}
