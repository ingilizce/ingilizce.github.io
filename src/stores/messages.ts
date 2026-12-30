/** Carrying somebody's words: given to you, on the way, passed on, and what the sender says later. How each arrived is in the diary. */
import { create } from 'zustand';
import { folk } from '../game/content';
import { seatOf, spotOf } from '../game/errands';
import { LISTENER, SENDER, findMessage, heardEvent, messageEvent, messages, originalOf, pickMessage, reportFrom, versionOf, versionsOf, type Arrival } from '../game/messages';
import type { Message } from '../game/messagesSchema';
import type { Bilingual } from '../game/schema';
import { shuffle } from '../game/session';
import type { GameState } from '../game/types';
import { offerOf, useErrands } from './errands';
import { useGame } from './game';
import { usePromises } from './promises';
import { useSpoken, type Part } from './spoken';

export type Words = {
  /** Message id. */
  id: string;
  /** Somebody gives it to you; you are on your way; the listener has spoken; you have passed it on. */
  step: 'offered' | 'carried' | 'asked' | 'answered';
  /** The versions in the order you see them, once the listener has spoken. */
  options: Arrival[];
  answer: Arrival | null;
};
/** Around a meeting: somebody at the table tells you what came of a message, or has a new one. */
export type Scene = { kind: 'report'; id: string; how: Arrival } | { kind: 'ask'; id: string; answer: 'taken' | 'left' | null };

type MessagesState = {
  /** One at a time, and never together with an errand or a promise. */
  message: Words | null;
  scene: Scene | null;
  /** Turned down or dropped: not asked for again during this visit. */
  away: string[];

  /** A neighbour gives you a message, if there is one. */
  offer: (who: string) => void;
  accept: () => void;
  /** Turns it down, or drops it on the way. Nobody minds. */
  drop: () => void;
  /** Hear the original again. */
  again: () => void;
  /** You stand before the listener. */
  deliver: () => void;
  answer: (arrival: Arrival) => void;
  /** You walk away or close the page: words that have not arrived stay with you. */
  leave: () => void;
  /** The main key beside somebody. False if it is not about a message. */
  act: (near: string) => boolean;

  /** The scene is on the screen: they say their line. */
  begin: () => void;
  /** Takes the message of the scene along, or leaves it. */
  settle: (answer: 'taken' | 'left') => void;
};

/** The original, as its sender says it. */
const partsOf = ({ from, message }: Message): Part[] => message.map(({ say }) => ({ text: say.en, voice: from }));

const { tell, quiet } = useSpoken.getState();
const YOU = 'you';
const folkIds = folk.map(({ id }) => id);
const atTable = messages.map(({ from }) => from).filter(seatOf);

export const useMessages = create<MessagesState>((set, get) => {
  /** The errands know whether your hands are free. */
  const hold = (message: Words | null) => {
    set({ message });
    useErrands.setState({ isFull: !!message && message.step !== 'answered' });
  };
  const carry = (id: string) => hold({ id, step: 'carried', options: [], answer: null });
  return {
    message: null,
    scene: null,
    away: [],

    offer: (who) => {
      const found = messageFrom(who);
      if (!found) return;
      hold({ id: found.id, step: 'offered', options: [], answer: null });
      tell(partsOf(found), [{ text: found.line.say.en, voice: found.to }]);
    },
    accept: () => {
      const { message } = get();
      if (message?.step !== 'offered') return;
      quiet();
      carry(message.id);
    },
    drop: () => {
      const { message, away } = get();
      if (!message || message.step === 'answered') return;
      quiet();
      set({ away: [...away, message.id] });
      hold(null);
    },
    again: () => {
      const { message } = get();
      if (message) tell(partsOf(findMessage(message.id)));
    },
    deliver: () => {
      const { message } = get();
      if (message?.step !== 'carried') return;
      const one = findMessage(message.id);
      const versions = versionsOf(one);
      hold({ ...message, step: 'asked', options: shuffle(versions.map(({ id }) => id), Math.random) });
      const next: Part[] = versions.flatMap(({ id, text, reaction }) => [...(id !== 'slip' ? [{ text, voice: YOU }] : []), { text: reaction.en, voice: one.to }]);
      tell([{ text: one.line.say.en, voice: one.to }], next);
    },
    answer: (arrival) => {
      const { message } = get();
      if (message?.step !== 'asked' || !message.options.includes(arrival)) return;
      const one = findMessage(message.id);
      const { text, reaction } = versionOf(one, arrival);
      useGame.getState().remember(messageEvent(one.id), arrival);
      hold({ ...message, step: 'answered', answer: arrival });
      const theirs = { text: reaction.en, voice: one.to };
      // You hear what you said, and after a slip what you needed.
      tell(arrival === 'slip' ? [theirs, { text: one.whole.say, voice: YOU }] : [{ text, voice: YOU }, theirs]);
    },
    leave: () => {
      const { message } = get();
      if (!message || message.step === 'carried') return;
      quiet();
      if (message.step === 'asked') carry(message.id);
      else hold(null);
    },
    act: (near) => {
      const { message, accept, deliver, leave } = get();
      if (!message) return false;
      if (message.step === 'offered') accept();
      else if (message.step === 'answered') leave();
      else if (message.step === 'carried') {
        if (!isForHere(message, near)) return false;
        deliver();
      }
      return true;
    },

    begin: () => {
      const { scene } = get();
      if (!scene) return;
      const one = findMessage(scene.id);
      if (scene.kind === 'ask') return tell(partsOf(one));
      // Said once, and hearing it is the end of it.
      useGame.getState().remember(heardEvent(scene.id), 'told');
      tell([{ text: one.later[scene.how].say.en, voice: one.from }]);
    },
    settle: (answer) => {
      const { scene, away } = get();
      if (scene?.kind !== 'ask' || scene.answer || (answer === 'taken' && !hasFreeHands())) return;
      quiet();
      set({ scene: { ...scene, answer } });
      if (answer === 'taken') carry(scene.id);
      else set({ away: [...away, scene.id] });
    },
  };
});

/** Somebody at the table has something for you around the usual practice, unless a promise comes first. News before new messages. */
function sceneFor({ screen, mode, progress }: GameState, before: GameState): Scene | null {
  if (mode !== 'talk' || usePromises.getState().scene) return null;
  const isAfter = screen === 'result' && before.screen === 'meeting';
  if (screen !== 'briefing' && !isAfter) return null;
  const report = reportFrom(progress, atTable);
  if (report) return { kind: 'report', id: report.message.id, how: report.how };
  const found = isAfter && hasFreeHands() ? pickMessage(progress, Date.now(), atTable, useMessages.getState().away) : null;
  return found && { kind: 'ask', id: found.id, answer: null };
}

// Promises listen to the game too, and as their store is made before this one, their scene is already there.
useGame.subscribe((now, before) => {
  if (now.screen === before.screen && now.situation === before.situation && now.mode === before.mode) return;
  const { scene, leave } = useMessages.getState();
  leave();
  if (scene) quiet();
  useMessages.setState({ scene: sceneFor(now, before) });
});

const hasFreeHands = () => {
  const { errand, isFull } = useErrands.getState();
  return !errand && !isFull;
};

/** The message this neighbour has for you now. Whoever has an errand asks for that first, so then somebody else has it. */
export function messageFrom(who: string): Message | null {
  if (!hasFreeHands()) return null;
  const found = pickMessage(useGame.getState().progress, Date.now(), folkIds.filter((id) => !offerOf(id)), useMessages.getState().away);
  return found?.from === who ? found : null;
}

/** You carry it, and whoever has to hear it is here. */
export const isForHere = (message: Words | null, near: string | null) => message?.step === 'carried' && spotOf(findMessage(message.id).to) === near;

/** Somebody waits for your answer, or you for theirs: nothing else is said meanwhile. */
export const isTalking = (message: Words | null): message is Words => !!message && message.step !== 'carried';

/** What you made of it, if you have passed it on. */
export const chosenOf = ({ id, answer }: Words) => answer && versionOf(findMessage(id), answer);

/** Who talks to you about a message on the walk right now, and what they say. */
export function messageLine(): { who: string; say: Bilingual } | null {
  const { message } = useMessages.getState();
  if (!isTalking(message)) return null;
  const one = findMessage(message.id);
  if (message.step === 'offered') return { who: one.from, say: originalOf(one) };
  return { who: one.to, say: chosenOf(message)?.reaction ?? one.line.say };
}
/** The same for the neighbours, whose faces move with a text. */
export function messageSpeech(): { who: string; text: string } | null {
  const line = messageLine();
  return line && { who: line.who, text: line.say.en };
}
/** The same around a meeting. */
export function sceneLine(): { who: string; say: Bilingual } | null {
  const { scene } = useMessages.getState();
  if (!scene) return null;
  const one = findMessage(scene.id);
  return { who: one.from, say: scene.kind === 'report' ? one.later[scene.how].say : originalOf(one) };
}

/** How this one at the table feels about a message right now, from -2 to 2, or null if there is nothing to show. */
export function messageFeeling(who: string): number | null {
  const { message, scene } = useMessages.getState();
  if (message?.answer && findMessage(message.id).to === who) return LISTENER[message.answer];
  return scene?.kind === 'report' && findMessage(scene.id).from === who ? SENDER[scene.how] : null;
}
