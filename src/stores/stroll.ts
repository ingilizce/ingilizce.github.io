/** A walk with a neighbour: asked, on the way, goodbye. Where the talk leads is in game/stroll.ts; who walks where is in scenes/Company.tsx. */
import { create } from 'zustand';
import { openPromises } from '../game/promises';
import { shuffle } from '../game/session';
import * as talks from '../game/stroll';
import { KINDS, NOT_NOW, STROLLS, byeOf, farewellOf, findStroll, isYours, lineOf, phraseIn, pickStroll, repliesTo, setOut, strollEvent, type Kind, type Reply, type Stroll, type Talk } from '../game/stroll';
import { offerOf, useErrands } from './errands';
import { useGame } from './game';
import { isMenuOpen, useMenu } from './menu';
import { messageFrom } from './messages';
import { usePromises } from './promises';
import { useSpoken, type Part } from './spoken';

export type Strolling = {
  /** Stroll id. */
  id: string;
  /** Null until you say yes. */
  talk: Talk | null;
  /** You walk through the forest. False when you read the walk in the menu. */
  isThere: boolean;
  /** The replies, in the order you see them. */
  options: Kind[];
  /** You have pressed "Go on": the two of you walk on, and the next line comes on the way. */
  isMoving: boolean;
  /** You went somewhere else, and they stand and wait. */
  isApart: boolean;
};

type StrollState = {
  now: Strolling | null;
  /** The neighbour asks you, if they would. */
  offer: (who: string) => void;
  accept: () => void;
  /** Turns it down. Nobody asks again for a while. */
  decline: () => void;
  answer: (kind: Kind) => void;
  /** "Go on": in the forest you walk on first, and pressed once more, or from the menu, the next line comes at once. */
  goOn: () => void;
  /** The way itself brings the next line. */
  speak: () => void;
  /** You steer by yourself again. */
  steer: () => void;
  /** Written by the scene: they wait for you, or no longer. */
  wait: (isApart: boolean) => void;
  /** You have to go before you are there. */
  excuse: () => void;
  /** After the goodbye, or without one when something else begins: then it is as if nobody had asked. */
  leave: () => void;
  /** The main key in the forest. False if nobody walks with you. */
  act: () => boolean;
};

const { tell, quiet } = useSpoken.getState();
const YOU = 'you';
const newOptions = () => shuffle(KINDS, Math.random);
const partsOf = (one: Reply, who: string): Part[] => [...(isYours(one) ? [{ text: one.say, voice: YOU }] : []), { text: one.reaction.say.en, voice: who }];

export const useStroll = create<StrollState>((set, get) => {
  const change = (part: Partial<Strolling>) => {
    const { now } = get();
    if (now) set({ now: { ...now, ...part } });
  };
  /** They say something, and you can choose. */
  const open = (talk: Talk) => {
    const { who } = findStroll(talk.id);
    change({ talk, options: newOptions(), isMoving: false });
    const replies = repliesTo(talk);
    tell([{ text: lineOf(talk).en, voice: who }], KINDS.flatMap((kind) => partsOf(replies[kind], who)));
  };

  useGame.subscribe(({ screen }, before) => {
    if (screen !== before.screen) get().leave();
  });
  // The rest of the menu only makes you both stand still. This page has walks of its own.
  useMenu.subscribe(({ page }) => {
    if (page === 'places' && get().now?.isThere) get().leave();
  });

  return {
    now: null,

    offer: (who) => {
      const stroll = get().now ? null : strollFor(who);
      if (!stroll) return;
      set({ now: { id: stroll.id, talk: null, isThere: !isMenuOpen(), options: [], isMoving: false, isApart: false } });
      tell([{ text: stroll.ask.say.en, voice: who }], [{ text: stroll.turns[0][0].line.say.en, voice: who }]);
    },
    accept: () => {
      const { now, speak } = get();
      if (!now || now.talk) return;
      quiet();
      change({ talk: setOut(now.id), isMoving: now.isThere });
      // In the forest the first line comes after the first steps.
      if (!now.isThere) speak();
    },
    decline: () => {
      const { now } = get();
      if (!now || now.talk) return;
      quiet();
      set({ now: null });
      useGame.getState().remember(STROLLS, NOT_NOW);
    },
    answer: (kind) => {
      const { now } = get();
      if (!now?.talk || (now.talk.step !== 'asked' && now.talk.step !== 'leaving')) return;
      const { who } = findStroll(now.id);
      const chosen = repliesTo(now.talk)[kind];
      const talk = talks.reply(now.talk, kind);
      change({ talk, isMoving: false });
      const { answerPhrase, remember } = useGame.getState();
      const phrase = phraseIn(chosen);
      if (phrase) answerPhrase(phrase, true);
      const bye = byeOf(talk);
      if (bye) {
        const how = farewellOf(talk);
        remember(strollEvent(now.id), how);
        remember(STROLLS, how);
      }
      const next = bye ? null : talks.goOn(talk);
      tell([...partsOf(chosen, who), ...(bye ? [{ text: bye.en, voice: who }] : [])], next ? [{ text: lineOf(next).en, voice: who }] : []);
    },
    goOn: () => {
      const { now, speak } = get();
      if (!now?.talk || !isWaiting(now.talk)) return;
      if (now.isThere && !now.isMoving) change({ isMoving: true });
      else speak();
    },
    speak: () => {
      const { now } = get();
      if (now?.talk && isWaiting(now.talk)) open(talks.goOn(now.talk));
    },
    steer: () => {
      if (get().now?.isMoving) change({ isMoving: false });
    },
    wait: (isApart) => {
      const { now } = get();
      if (now && now.isApart !== isApart) change({ isApart });
    },
    excuse: () => {
      const { now } = get();
      if (now?.talk?.step === 'answered') open(talks.leaveEarly(now.talk));
    },
    leave: () => {
      if (!get().now) return;
      set({ now: null });
      quiet();
    },
    act: () => {
      const { now, accept, goOn, leave } = get();
      if (!now?.isThere) return false;
      if (!now.talk) accept();
      else if (now.talk.step === 'parted') leave();
      else goOn();
      return true;
    },
  };
});

/** The walk this neighbour would ask you to join. Nobody does while something waits for you: a favour, a parcel, a message or a promise. */
export function strollFor(who: string): Stroll | null {
  const { progress } = useGame.getState();
  const { errand, isFull } = useErrands.getState();
  const isBusy = errand || isFull || usePromises.getState().fetched || offerOf(who) || messageFrom(who) || openPromises(progress).length > 0;
  return isBusy ? null : pickStroll(progress, Date.now(), who);
}

/** Who walks beside you, or null. */
export function companion(): string | null {
  const { now } = useStroll.getState();
  return now?.isThere && now.talk ? findStroll(now.id).who : null;
}

/** It is their turn to say something new, and you walk until they do. */
export const isWaiting = ({ step }: Talk) => step === 'starting' || step === 'answered';

/** What the neighbour says right now, for the face: without sound it moves with the text. */
export function strollSpeech(): { who: string; text: string } | null {
  const { now } = useStroll.getState();
  if (!now?.isThere) return null;
  const { who, ask } = findStroll(now.id);
  if (!now.talk) return { who, text: ask.say.en };
  if (now.talk.step === 'starting') return null;
  return { who, text: [lineOf(now.talk).en, byeOf(now.talk)?.en].filter(Boolean).join(' ') };
}

/** Whoever you face: they ask you for a walk, or you say goodbye. On the way you both look ahead. */
export function strollPartner(): string | null {
  const { now } = useStroll.getState();
  return now?.isThere && (!now.talk || now.talk.step === 'parted') ? findStroll(now.id).who : null;
}
