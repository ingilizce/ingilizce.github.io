/** Small talk on a walk with a neighbour: who asks when, and where each reply leads. Pure: it knows nothing of the walking. */
import strollsJson from '../content/scenes/strolls.json';
import { ERRANDS } from './errands';
import { metEvent } from './gossip';
import type { Bilingual } from './schema';
import type { Farewell, Kind, Reply, Stroll, Topic } from './strollSchema';
import type { Progress } from './types';

export type { Farewell, Kind, Reply, Stroll } from './strollSchema';

export const strolls = strollsJson as unknown as Stroll[];
export const findStroll = (id: string): Stroll => strolls.find((one) => one.id === id)!;
export const KINDS: Kind[] = ['good', 'dull', 'much'];

/** How a walk is written into the diary, and all of them together. */
export const strollEvent = (id: string) => `stroll-${id}`;
export const STROLLS = 'strolls';
/** Written under STROLLS when you turn one down. */
export const NOT_NOW = 'not-now';

const HOUR = 3_600_000;
/** After one walk, or after "not now", nobody asks for this long; the same neighbour waits longer. */
const REST = 12 * HOUR;
const LONG_REST = 60 * HOUR;
/** Nor right after you have carried something. */
const BREATH = HOUR;
/** Whoever has made small talk at the table is asked sooner. */
const SMALL_TALK = 'small-talk';
const CHATS = 3;

/** The walk `who` would ask you to join in an ordinary chat now, or null. */
export function pickStroll({ diary }: Progress, now: number, who: string): Stroll | null {
  const stroll = strolls.find((one) => one.who === who);
  const chats = diary[metEvent(who)]?.times ?? 0;
  if (!stroll || chats < (diary[SMALL_TALK] ? 1 : CHATS)) return null;
  const rests = (event: string, time: number) => !!diary[event] && now >= diary[event].at && now - diary[event].at < time;
  return rests(STROLLS, REST) || rests(ERRANDS, BREATH) || rests(strollEvent(stroll.id), LONG_REST) ? null : stroll;
}

export type Talk = {
  /** Stroll id. */
  id: string;
  /** What you have said so far, one kind for each turn. */
  said: Kind[];
  /** You have said yes; they have said something and wait; you have answered; you are leaving and choose how; you have said goodbye. */
  step: 'starting' | 'asked' | 'answered' | 'leaving' | 'parted';
  /** You leave before the end of the way. */
  isEarly: boolean;
  exit: Kind | null;
};

export const setOut = (id: string): Talk => ({ id, said: [], step: 'starting', isEarly: false, exit: null });

/** The turn you are in, from 0; after your answer it is still the same one. */
export const turnOf = ({ said, step }: Talk) => (step === 'asked' ? said.length : said.length - 1);
export const isLastTurn = (talk: Talk) => talk.said.length === findStroll(talk.id).turns.length;

/** What you talk about in this turn: more of the same after a good answer, or something new. */
export function topicOf(talk: Talk): Topic {
  const turn = turnOf(talk);
  return findStroll(talk.id).turns[turn].find(({ when }) => !when || when === talk.said[turn - 1])!;
}

/** The replies you can choose from now, or have chosen from. */
export const repliesTo = (talk: Talk): Record<Kind, Reply> =>
  talk.step === 'leaving' || talk.step === 'parted' ? findStroll(talk.id).exit.replies : topicOf(talk).replies;

export function reply(talk: Talk, kind: Kind): Talk {
  if (talk.step === 'asked') return { ...talk, step: 'answered', said: [...talk.said, kind] };
  return talk.step === 'leaving' ? { ...talk, step: 'parted', exit: kind } : talk;
}

/** On to their next line, or after the last turn to the goodbye. */
export function goOn(talk: Talk): Talk {
  if (talk.step === 'starting') return { ...talk, step: 'asked' };
  if (talk.step !== 'answered') return talk;
  return { ...talk, step: isLastTurn(talk) ? 'leaving' : 'asked' };
}

/** You have to go, wherever you are. Not in the middle of a question. */
export const leaveEarly = (talk: Talk): Talk => (talk.step === 'answered' ? { ...talk, step: 'leaving', isEarly: true } : talk);

/** What you chose last, or null while you choose. */
export const chosenIn = (talk: Talk): Kind | null => (talk.step === 'parted' ? talk.exit : talk.step === 'answered' ? talk.said.at(-1)! : null);

export const isYours = (one: Reply): one is Extract<Reply, { say: string }> => 'say' in one;
export const wordsOf = (one: Reply) => (isYours(one) ? one.say : one.text);
export const phraseIn = (one: Reply): string | null => ('phrase' in one && one.phrase) || null;

const NEAREST = 2;
const FURTHEST = -2;
/** How close they feel to you right now, from -2 to 2. One word too many takes two good answers to mend. */
export const closenessOf = ({ said }: Pick<Talk, 'said'>) =>
  said.reduce((close, kind) => Math.min(NEAREST, Math.max(FURTHEST, close + { good: 1, dull: 0, much: -2 }[kind])), 0);

/** How they will remember it. Without a good goodbye it was never more than fine. */
export function farewellOf({ said, exit }: Pick<Talk, 'said' | 'exit'>): Farewell {
  const sum = said.reduce((all, kind) => all + { good: 1, dull: 0, much: -1 }[kind], exit === 'good' ? 1 : -1);
  if (sum < 0) return 'apart';
  return sum >= 3 && exit === 'good' ? 'close' : 'fine';
}

/** What they are saying: their question, or their answer to yours. */
export function lineOf(talk: Talk): Bilingual {
  const chosen = chosenIn(talk);
  if (chosen) return repliesTo(talk)[chosen].reaction.say;
  const { ask, exit } = findStroll(talk.id);
  if (talk.step === 'starting') return ask.say;
  if (talk.step === 'leaving') return exit[talk.isEarly ? 'early' : 'arrive'].say;
  return topicOf(talk).line.say;
}

/** The very last words. */
export const byeOf = (talk: Talk): Bilingual | null => (talk.step === 'parted' ? findStroll(talk.id).bye[farewellOf(talk)].say : null);

/** What their body says after your reply, or null while you choose. */
export function stageOf(talk: Talk): Bilingual | null {
  return talk.step === 'answered' ? findStroll(talk.id).stages[talk.said.at(-1)!][turnOf(talk)] : null;
}
/** Where on the way you are, for those who read it. */
export function wayOf(talk: Talk): Bilingual | null {
  const { ways } = findStroll(talk.id);
  if (talk.step === 'asked') return ways[turnOf(talk)];
  return talk.step === 'leaving' && !talk.isEarly ? ways.at(-1)! : null;
}
