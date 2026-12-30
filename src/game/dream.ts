/** The dream meeting: the same table, but good manners are forbidden and the rudest reply is the right one. Pure. */
import dreamJson from '../content/scenes/dream.json';
import type { DreamContent } from './recallSchema';
import type { Bilingual, Situation } from './schema';
import { pickCue, shuffle } from './session';
import type { Mode, Mood, Option, Progress, Round } from './types';

export const dream: DreamContent = dreamJson;
/** The diary remembers a dream under this name. The situation itself does not count as played. */
export const DREAM = 'dream';
export const DREAM_ROUNDS = 6;

/** The phrases of this situation that have a rude twin. */
const nightmaresOf = (situation: Situation) =>
  dream.rude.flatMap(({ phrase: id, say }) => {
    const phrase = situation.phrases.find((one) => one.id === id);
    return phrase ? [{ phrase, rude: say }] : [];
  });

/** One dreams only of what has happened: the situation must have been played to its end once. */
export const canNap = (situation: Situation | null, progress: Progress) =>
  !!situation && !!progress.situations[situation.id] && nightmaresOf(situation).length >= DREAM_ROUNDS;

/** Six reply rounds, first about phrases you have met. */
export function planDream(situation: Situation, progress: Progress, random: () => number): Round[] {
  const isNew = (id: string) => (progress.phrases[id] ? 0 : 1);
  const chosen = shuffle(nightmaresOf(situation), random)
    .sort((a, b) => isNew(a.phrase.id) - isNew(b.phrase.id))
    .slice(0, DREAM_ROUNDS);
  const polite = shuffle(dream.polite, random);
  const rounds: Round[] = [];
  for (const [n, { phrase, rude }] of shuffle(chosen, random).entries()) {
    const id = `${phrase.id}-dream`;
    const cue = pickCue(phrase, rounds, random);
    const trap = phrase.traps.find((one) => one.text === rude)!;
    const why: Bilingual = {
      en: `The rudest reply was “${rude}” ${trap.why.en}`,
      tr: `En kaba cevap şuydu: “${rude}” ${trap.why.tr}`,
    };
    const others = [phrase.text, ...phrase.traps.filter((one) => one !== trap).map((one) => one.text)];
    const options: Omit<Option, 'id'>[] = [
      { text: rude, correct: true, trap: trap.kind, why: trap.why, reaction: trap.reaction },
      ...others.map((text) => ({ text, correct: false, trap: null, why, reaction: polite[n % polite.length].say })),
    ];
    rounds.push({
      id,
      kind: 'reply',
      phraseId: phrase.id,
      speaker: cue.speaker,
      line: cue.line,
      isReturn: false,
      options: shuffle(options, random).map((option, i) => ({ id: `${id}-${i}`, ...option })),
    });
  }
  return rounds;
}

/** Do they like your answer? In a dream the right one offends them. */
export const isPleased = (mode: Mode, correct: boolean) => correct !== (mode === 'dream');

/** In a dream the best ending is the one where everybody has had enough. */
export const turnOver = (moods: Record<string, Mood>): Record<string, Mood> =>
  Object.fromEntries(Object.entries(moods).map(([id, mood]) => [id, (0 - mood) as Mood]));
