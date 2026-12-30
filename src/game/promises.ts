/** What you agree to at work, and how it comes back to you. Pure: chance and time come from outside, all else from the diary. */
import promisesJson from '../content/scenes/promises.json';
import type { Promises, Request } from './promisesSchema';
import type { Bilingual } from './schema';
import { shuffle } from './session';
import type { Memory, Progress } from './types';

export const { places, requests } = promisesJson as Promises;

const requestsById = new Map(requests.map((one) => [one.id, one]));
export const findRequest = (id: string): Request => requestsById.get(id)!;

/** An open promise: firm, loose, or with a new date, which is always firm. Each is a knot on the rope in the forest. */
export type Knot = 'firm' | 'loose' | 'moved';
/** What is written into the diary: a knot, or how it ended. */
export type State = Knot | 'declined' | 'kept' | 'broken' | 'admitted' | 'lapsed';

export const promiseEvent = (id: string) => `promise-${id}`;
/** They have mentioned what you did, at a later meeting. */
export const warmEvent = (id: string) => `thanked-${id}`;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** How long they wait. A firm "today" is over after a working day, so also tomorrow morning; "tomorrow" lasts until then. */
const WAIT: Record<Knot, number> = { firm: 8 * HOUR, loose: 12 * HOUR, moved: 18 * HOUR };
/** After this nobody waits any more, and it is only a joke. */
const LAPSE = 30 * DAY;
/** A kept promise is mentioned again when it is not news any more. */
const LATER = 8 * HOUR;
/** Nobody stops you after every meeting. */
export const SOMETIMES = 0.5;
/** Whoever has had an answer or a thing from you leaves you alone for a while, and asks for the same thing much later. */
const QUIET = 12 * HOUR;
const REST = 7 * DAY;

/** A date in the future means the clock was set back. Waiting for it could take years, so the time counts as over. */
const isOver = (at: number, span: number, now: number) => now < at || now - at >= span;
const isKnot = (how: string | undefined): how is Knot => how === 'firm' || how === 'loose' || how === 'moved';
const memoryOf = (progress: Progress, id: string): Memory | undefined => progress.diary[promiseEvent(id)];

/** The knot on the rope, or null if nothing is open. */
export function knotOf(progress: Progress, id: string): Knot | null {
  const how = memoryOf(progress, id)?.last;
  return isKnot(how) ? how : null;
}

export type Open = { request: Request; knot: Knot; at: number };
/** Everything you still owe somebody, the oldest first. */
export const openPromises = (progress: Progress): Open[] =>
  requests
    .flatMap((request) => {
      const knot = knotOf(progress, request.id);
      return knot ? [{ request, knot, at: memoryOf(progress, request.id)!.at }] : [];
    })
    .sort((a, b) => a.at - b.at);

/** Somebody has asked you for something, and you have answered. */
export const hasAnswered = (progress: Progress) => requests.some(({ id }) => memoryOf(progress, id));

/** What a neighbour has for you to fetch. */
export const thingAt = (progress: Progress, from: string): Request | null => openPromises(progress).find(({ request }) => request.from === from)?.request ?? null;

/** Who stops you after a meeting, and for what: never somebody you owe something, or nobody at all. */
export function pickRequest(progress: Progress, now: number, random: () => number): Request | null {
  if (random() >= SOMETIMES) return null;
  const isFree = (who: string) =>
    requests.every((one) => {
      const memory = memoryOf(progress, one.id);
      return one.who !== who || !memory || (!isKnot(memory.last) && isOver(memory.at, QUIET, now));
    });
  const askedAt = ({ id }: Request) => memoryOf(progress, id)?.at ?? -1;
  const open = requests.filter((one) => isFree(one.who) && (askedAt(one) < 0 || isOver(askedAt(one), REST, now)));
  return shuffle(open, random).sort((a, b) => askedAt(a) - askedAt(b))[0] ?? null;
}

export type Matter = {
  /** Request id. */
  id: string;
  /** They ask for something; you have not brought it; not even by the new date; long ago; or they are still glad. */
  kind: 'ask' | 'due' | 'last' | 'lapsed' | 'warm';
  /** What you had promised. */
  knot: Knot | null;
};

/** What somebody brings up before a meeting: one thing at a time, and what you owe comes before kind words. */
export function raise(progress: Progress, now: number): Matter | null {
  const [late] = openPromises(progress).filter(({ knot, at }) => isOver(at, WAIT[knot], now));
  if (late) {
    const { request, knot, at } = late;
    return { id: request.id, kind: now - at >= LAPSE ? 'lapsed' : knot === 'moved' ? 'last' : 'due', knot };
  }
  const glad = requests.find(({ id }) => {
    const memory = memoryOf(progress, id);
    const told = progress.diary[warmEvent(id)];
    return memory?.last === 'kept' && isOver(memory.at, LATER, now) && !(told && told.at >= memory.at);
  });
  return glad ? { id: glad.id, kind: 'warm', knot: null } : null;
}

export type Way = {
  id: 'firm' | 'loose' | 'no' | 'trap' | 'ask-time' | 'honest' | 'bad' | 'admit' | 'again';
  text: string;
  /** Good English, so it can be heard. */
  isGood: boolean;
  /** What it does to the promise. */
  leads: State;
  why: Bilingual;
  reaction: Bilingual;
};

/** What you can say to it. Empty where there is nothing to answer. */
export function waysOf({ id, kind, knot }: Matter): Way[] {
  const request = findRequest(id);
  const good = (way: Exclude<Way['id'], 'trap' | 'bad'>, leads: State): Way => {
    const { say, why, reaction } = request[way];
    return { id: way, text: say, isGood: true, leads, why, reaction: reaction.say };
  };
  if (kind === 'ask') {
    const { text, means, why, reaction } = request.trap;
    return [good('firm', 'firm'), good('loose', 'loose'), good('no', 'declined'), { id: 'trap', text, isGood: false, leads: means, why, reaction: reaction.say }];
  }
  if (kind !== 'due' && kind !== 'last') return [];
  const { text, why, reaction } = request.bad;
  const bad: Way = { id: 'bad', text, isGood: false, leads: 'broken', why, reaction: reaction[knot === 'loose' ? 'loose' : 'firm'].say };
  return kind === 'due' ? [good('ask-time', 'moved'), good('honest', 'moved'), bad] : [good('admit', 'admitted'), good('again', 'broken'), bad];
}

/** How they begin. */
export function openingOf({ id, kind, knot }: Matter): Bilingual {
  const { ask, due, late, warm } = findRequest(id);
  if (kind === 'ask') return ask.say;
  if (kind === 'lapsed') return late.say;
  return kind === 'warm' ? warm.say : due[knot!].say;
}

/** Their face, from -2 to 2 like a mood; null while they only ask. Who was only told "I'll see" minds less. */
export function feelingOf(matter: Matter, way: Way | null): number | null {
  const isLoose = matter.knot === 'loose';
  if (!way) return { ask: null, due: isLoose ? -0.2 : -0.8, last: -0.8, lapsed: 1, warm: 1.5 }[matter.kind];
  if (way.id === 'trap') return way.leads === 'firm' ? 1.5 : -1;
  if (way.leads === 'broken') return isLoose ? -0.4 : -1.4;
  return { firm: 1.5, loose: 0.5, declined: 0, moved: 0.6, admitted: 0.3, kept: 1.5, lapsed: 1 }[way.leads];
}
