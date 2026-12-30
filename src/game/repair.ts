/** Saving the moment after an answer that went badly. Pure: chance comes from outside. */
import content from '../content/scenes/repair.json';
import type { RepairSet, Slip } from './roomSchema';
import { bestOf } from './room';
import type { TrapKind } from './schema';
import { shuffle } from './session';
import type { GameState, Mood, Repair, RepairOption, Round } from './types';

const sets = content.sets as RepairSet[];

/** More than this in one meeting, and nobody believes you any more. */
export const MAX_REPAIRS = 2;

const SLIPS: Record<TrapKind, Slip> = {
  'too-blunt': 'blunt',
  'too-weak': 'weak',
  'off-topic': 'beside',
  grammar: 'unclear',
  'word-for-word': 'unclear',
};
const FORCE = { soft: 0, neutral: 1, firm: 2 };

/** What went wrong: `trap` is the known mistake you made, if it was one. */
export function slipOf(round: Round, answer: string, trap: TrapKind | null): Slip {
  if (round.kind !== 'room') return trap ? SLIPS[trap] : 'unclear';
  const chosen = round.options.find((option) => option.text === answer)!;
  return FORCE[chosen.tone] > FORCE[bestOf(round).tone] ? 'blunt' : 'weak';
}

type Slipped = {
  slip: Slip;
  speaker: string;
  /** What you should have said. */
  needed: string;
  /** Their mood before your answer. */
  before: Mood;
  /** Ids of the sets already offered in this meeting. */
  offered: string[];
};

/** Three ways to go on, one of them good. Null if this person has nothing to say to it. */
export function offerRepair({ slip, speaker, needed, before, offered }: Slipped, random: () => number): Repair | null {
  const ways = sets.filter((set) => set.slip === slip && set.good.reactions[speaker]);
  // Not offered yet comes first, then the one offered longest ago.
  const set = shuffle(ways, random).sort((a, b) => offered.lastIndexOf(a.id) - offered.lastIndexOf(b.id))[0];
  if (!set) return null;
  const { good, sorry, defend } = set;
  const attempts = [
    { kind: 'good', ...good, reaction: good.reactions[speaker] },
    { kind: 'sorry', ...sorry },
    { kind: 'defend', ...defend },
  ] as const;
  const options = shuffle([...attempts], random).map(
    ({ kind, say, restates, why, reaction }, i): RepairOption => ({
      id: `${set.id}-${i}`,
      kind,
      correct: kind === 'good',
      said: restates ? [say, needed] : [say],
      why,
      reaction: { speaker, line: reaction.say },
    }),
  );
  return { id: set.id, options, before, chosen: null };
}

type Answered = Pick<GameState, 'feedback' | 'repair'> & Partial<Pick<GameState, 'asked'>>;

/** The last thing somebody at the table reacted to: questions come before the answer, and a repair after the one it saves. */
export const lastAnswer = ({ feedback, repair, asked }: Answered) => repair?.chosen ?? feedback ?? asked?.at(-1) ?? null;

type Part = { text: string; voice: string };

/** What is said after a change, in order, for the voices and for the faces. A repeated line has no reaction. */
export function partsOf(now: Pick<GameState, 'utterance'> & Answered, before: Answered | null): Part[] {
  const { utterance, feedback, repair } = now;
  if (!utterance) return [];
  const last = lastAnswer(now);
  // Somebody else's words are never a new answer of yours: a reaction alone, or a new line.
  if (utterance.voice !== 'you' || !last?.reaction || (before && last === lastAnswer(before))) return [utterance];
  const reply = { text: last.reaction.line.en, voice: last.reaction.speaker };
  // The last part of a repair is the utterance itself.
  if (repair?.chosen) return [...repair.chosen.said.slice(0, -1).map((text) => ({ text, voice: 'you' })), utterance, reply];
  // After a miss, `utterance` is the phrase you needed, so it comes last. In a room it is what you said.
  return !feedback || feedback.correct || utterance.text === feedback.answer ? [utterance, reply] : [reply, utterance];
}
