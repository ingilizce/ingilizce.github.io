/** Words from one person for another: who has some, how you can pass them on, and what comes of it. Pure: time comes from outside, all else from the diary. */
import messagesJson from '../content/scenes/messages.json';
import { REST } from './errands';
import type { Message, Messages } from './messagesSchema';
import type { Bilingual } from './schema';
import type { Progress } from './types';

export const { ablative, messages } = messagesJson as Messages;

const messagesById = new Map(messages.map((one) => [one.id, one]));
export const findMessage = (id: string): Message => messagesById.get(id)!;

/** The original in one piece. */
export const originalOf = ({ message }: Message): Bilingual => ({ en: message.map(({ say }) => say.en).join(' '), tr: message.map(({ say }) => say.tr).join(' ') });

/** How a message arrived: with everything and in the right tone, with the rudeness, without a fact, or with a mistake or something of yours. */
export type Arrival = 'whole' | 'raw' | 'soft' | 'slip';
export const ARRIVALS: Arrival[] = ['whole', 'raw', 'soft', 'slip'];

/** How it arrived is written into the diary, and that the sender has told you what came of it. */
export const messageEvent = (id: string) => `message-${id}`;
export const heardEvent = (id: string) => `heard-${id}`;

export type Version = {
  id: Arrival;
  text: string;
  /** Good English, even if it says too much. */
  isGood: boolean;
  why: Bilingual;
  reaction: Bilingual;
  /** For each fact of the message, whether it has arrived. */
  arrived: boolean[];
};

/** Everything you can make of a message, the best first. */
export function versionsOf(message: Message): Version[] {
  const all = message.facts.map(() => true);
  const good = (id: Exclude<Arrival, 'slip'>, arrived = all): Version => {
    const { say, why, reaction } = message[id];
    return { id, text: say, isGood: true, why, reaction: reaction.say, arrived };
  };
  const { kind, text, why, reaction } = message.slip;
  return [
    good('whole'),
    good('raw'),
    good('soft', all.map((_, i) => !message.soft.loses.includes(i))),
    { id: 'slip', text, isGood: kind !== 'mistake', why, reaction: reaction.say, arrived: all },
  ];
}
export const versionOf = (message: Message, arrival: Arrival): Version => versionsOf(message).find(({ id }) => id === arrival)!;

export type Report = { message: Message; how: Arrival; at: number };

/** Messages of these people that have arrived, while the sender has not told you yet what came of them. */
const untold = ({ diary }: Progress, senders: string[]): Report[] =>
  messages.flatMap((message) => {
    const passed = diary[messageEvent(message.id)];
    const heard = diary[heardEvent(message.id)];
    const how = ARRIVALS.find((one) => one === passed?.last);
    return how && senders.includes(message.from) && !(heard && heard.at >= passed.at) ? [{ message, how, at: passed.at }] : [];
  });

/** The newest thing one of them has to tell you about a message you passed on. */
export const reportFrom = (progress: Progress, senders: string[]): Report | null => untold(progress, senders).sort((a, b) => b.at - a.at)[0] ?? null;

/** A date in the future means the clock was set back, so it counts as long ago. */
const isFresh = (at: number, now: number) => now >= at && now - at < REST;

/**
 * The message that one of these people has for you now, or null. One at a time: the next one comes when you have heard
 * what became of the last, or after a rest. New ones first, then the one from longest ago. `away` are those you have
 * turned down.
 */
export function pickMessage(progress: Progress, now: number, senders: string[], away: string[]): Message | null {
  if (untold(progress, messages.map(({ from }) => from)).some(({ at }) => isFresh(at, now))) return null;
  const passedAt = ({ id }: Message) => progress.diary[messageEvent(id)]?.at;
  const open = messages.filter((one) => senders.includes(one.from) && !away.includes(one.id) && !isFresh(passedAt(one) ?? -Infinity, now));
  return open.sort((a, b) => (passedAt(a) ?? -1) - (passedAt(b) ?? -1))[0] ?? null;
}

/** The face of whoever hears it, from -2 to 2 like a mood. Without a fact, the listener is happy: nobody has told them. */
export const LISTENER: Record<Arrival, number> = { whole: 1.2, raw: -1.4, soft: 1, slip: -0.4 };
/** The face of the sender later. */
export const SENDER: Record<Arrival, number> = { whole: 1.4, raw: -0.5, soft: -1.4, slip: -0.3 };
