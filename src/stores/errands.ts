/** Carrying something for a neighbour: asked, on the way, delivered. What you know and what happened is saved in game.ts. */
import { create } from 'zustand';
import { ERRANDS, answersFor, errandEvent, findErrand, optionsFor, phraseOf, pickErrand, spotOf } from '../game/errands';
import type { Errand } from '../game/errandsSchema';
import { useGame } from './game';
import { useSpoken, type Part } from './spoken';

export type Carry = {
  /** Errand id. */
  id: string;
  /** The neighbour asks; you are on your way; the listener has spoken; you have answered. */
  step: 'offered' | 'carried' | 'asked' | 'answered';
  /** What you can say, once the listener has spoken. */
  options: string[];
  answer: string | null;
};

type ErrandsState = {
  /** One at a time. */
  errand: Carry | null;
  /** Turned down or dropped: not asked for again during this visit. */
  away: string[];
  /** You carry something you have promised, or a message, so there is no room for a parcel. Set by promises.ts and messages.ts. */
  isFull: boolean;

  /** The neighbour asks you, if there is something to ask. */
  offer: (who: string) => void;
  accept: () => void;
  /** Turns it down, or drops it on the way. Nobody minds. */
  drop: () => void;
  /** Hands it over. */
  deliver: () => void;
  answer: (text: string) => void;
  /** You walk away or close the page: an unfinished delivery stays in your hands. */
  leave: () => void;
  /** The main key beside somebody. False if it is not about an errand. */
  act: (near: string) => boolean;
};

const { tell, quiet } = useSpoken.getState();
const YOU = 'you';

export const useErrands = create<ErrandsState>((set, get) => ({
  errand: null,
  away: [],
  isFull: false,

  offer: (who) => {
    const found = offerOf(who);
    if (!found) return;
    set({ errand: { id: found.id, step: 'offered', options: [], answer: null } });
    tell([{ text: found.ask.say.en, voice: who }], [{ text: found.line.say.en, voice: found.to }]);
  },
  accept: () => {
    const { errand } = get();
    if (errand?.step !== 'offered') return;
    quiet();
    set({ errand: { ...errand, step: 'carried' } });
  },
  drop: () => {
    const { errand, away } = get();
    if (!errand || errand.step === 'answered') return;
    quiet();
    set({ errand: null, away: [...away, errand.id] });
  },
  deliver: () => {
    const { errand } = get();
    if (errand?.step !== 'carried') return;
    const one = findErrand(errand.id);
    const options = optionsFor(one, Math.random);
    set({ errand: { ...errand, step: 'asked', options } });
    const next: Part[] = answersFor(one).filter(({ text }) => options.includes(text)).map(({ reaction }) => ({ text: reaction.en, voice: one.to }));
    tell([{ text: one.line.say.en, voice: one.to }], [{ text: phraseOf(one).text, voice: YOU }, ...next]);
  },
  answer: (text) => {
    const { errand } = get();
    if (errand?.step !== 'asked' || !errand.options.includes(text)) return;
    const { to, phrase } = findErrand(errand.id);
    const { chosen, right } = answersOf({ ...errand, answer: text });
    const { answerPhrase, remember } = useGame.getState();
    const how = chosen!.isRight ? 'right' : 'wrong';
    answerPhrase(phrase, chosen!.isRight);
    remember(errandEvent(errand.id), how);
    remember(ERRANDS, how);
    set({ errand: { ...errand, step: 'answered', answer: text } });
    const mine = { text: right.text, voice: YOU };
    const theirs = { text: chosen!.reaction.en, voice: to };
    // After a miss, the phrase you needed comes last.
    tell(chosen!.isRight ? [mine, theirs] : [theirs, mine]);
  },
  leave: () => {
    const { errand } = get();
    if (!errand || errand.step === 'carried') return;
    quiet();
    set({ errand: errand.step === 'asked' ? { ...errand, step: 'carried', options: [] } : null });
  },
  act: (near) => {
    const { errand, accept, deliver, leave } = get();
    if (!errand) return false;
    if (errand.step === 'offered') accept();
    else if (errand.step === 'answered') leave();
    else if (errand.step === 'carried') {
      if (!isFor(errand, near)) return false;
      deliver();
    }
    return true;
  },
}));

// A meeting ends whatever was going on in the forest.
useGame.subscribe(({ screen }, before) => {
  if (screen !== before.screen) useErrands.getState().leave();
});

/** What `who` would ask you now. Nobody does while you carry something. */
export function offerOf(who: string): Errand | null {
  const { errand, away, isFull } = useErrands.getState();
  return errand || isFull ? null : pickErrand(useGame.getState().progress, Date.now(), who, away);
}

/** You carry it, and here it can be handed over. */
export const isFor = (errand: Carry | null, near: string | null) => errand?.step === 'carried' && spotOf(findErrand(errand.id).to) === near;

/** Somebody waits for your answer, or you for theirs: nothing else is said meanwhile. */
export const isOpen = (errand: Carry | null): errand is Carry => !!errand && errand.step !== 'carried';

/** The answers of an errand: yours, if you gave one, and the right one. */
export function answersOf({ id, answer }: Carry) {
  const all = answersFor(findErrand(id));
  return { right: all[0], chosen: all.find((one) => one.text === answer) ?? null };
}

/** Who talks to you about an errand right now, and what they say. */
export function errandSpeech(errand: Carry | null): { who: string; text: string } | null {
  if (!isOpen(errand)) return null;
  const { from, to, ask, line } = findErrand(errand.id);
  if (errand.step === 'offered') return { who: from, text: ask.say.en };
  return { who: to, text: answersOf(errand).chosen?.reaction.en ?? line.say.en };
}
