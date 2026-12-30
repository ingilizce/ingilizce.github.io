/** Small requests after a meeting, and what comes of them: asked, fetched, brought, or raised before a later meeting. What you owe is in the diary. */
import { create } from 'zustand';
import { TABLE } from '../game/errands';
import { feelingOf, findRequest, knotOf, openPromises, openingOf, pickRequest, promiseEvent, raise, thingAt, warmEvent, waysOf, type Matter, type Way } from '../game/promises';
import type { Bilingual } from '../game/schema';
import { shuffle } from '../game/session';
import type { GameState } from '../game/types';
import { useErrands } from './errands';
import { useGame } from './game';
import { useSpoken, type Part } from './spoken';

export type Scene = Matter & {
  /** Ids of what you can say, in the order you see them. */
  options: Way['id'][];
  answer: Way['id'] | null;
};
export type Fetched = {
  /** Request id. */
  id: string;
  /** The neighbour hands it over; you are on your way; the colleague has it. */
  step: 'handed' | 'carried' | 'given';
};

type PromisesState = {
  /** A colleague stops you after a meeting, or raises something before one. */
  scene: Scene | null;
  /** One at a time, and never together with an errand. */
  fetched: Fetched | null;

  /** The scene is on the screen: they say their line. */
  begin: () => void;
  answer: (way: Way['id']) => void;
  /** Gets the thing from whoever has it. */
  fetch: (id: string) => void;
  give: () => void;
  /** Puts it back. Nobody minds: the promise is still open. */
  drop: () => void;
  /** You walk away, or close the page: what you have fetched stays in your hands. */
  leave: () => void;
  /** The main key beside somebody. False if it is not about a promise. */
  act: (near: string) => boolean;
};

const { tell, quiet } = useSpoken.getState();
const YOU = 'you';
const progressNow = () => useGame.getState().progress;

export const usePromises = create<PromisesState>((set, get) => {
  /** The errands know whether your hands are free. */
  const hold = (fetched: Fetched | null) => {
    set({ fetched });
    useErrands.setState({ isFull: !!fetched && fetched.step !== 'given' });
  };
  return {
    scene: null,
    fetched: null,

    begin: () => {
      const { scene } = get();
      if (!scene || scene.answer) return;
      const { who } = findRequest(scene.id);
      const { remember } = useGame.getState();
      // Said once. With nothing to answer, hearing it is the end of it.
      if (scene.kind === 'lapsed') remember(promiseEvent(scene.id), 'lapsed');
      if (scene.kind === 'warm') remember(warmEvent(scene.id), 'told');
      tell([{ text: openingOf(scene).en, voice: who }], waysOf(scene).flatMap((way) => partsOf(way, who)));
    },
    answer: (id) => {
      const { scene } = get();
      const way = scene && !scene.answer && waysOf(scene).find((one) => one.id === id);
      if (!way) return;
      // First the answer: the promise changes with it, and the scene must know why.
      set({ scene: { ...scene, answer: id } });
      useGame.getState().remember(promiseEvent(scene.id), way.leads);
      tell(partsOf(way, findRequest(scene.id).who));
    },
    fetch: (id) => {
      if (get().fetched || useErrands.getState().errand || useErrands.getState().isFull || !knotOf(progressNow(), id)) return;
      const { hand, kept, from, who } = findRequest(id);
      hold({ id, step: 'handed' });
      tell([{ text: hand.say.en, voice: from }], [{ text: kept.say.en, voice: who }]);
    },
    give: () => {
      const { fetched } = get();
      if (!fetched || fetched.step === 'given') return;
      const { kept, who } = findRequest(fetched.id);
      hold({ ...fetched, step: 'given' });
      useGame.getState().remember(promiseEvent(fetched.id), 'kept');
      tell([{ text: kept.say.en, voice: who }]);
    },
    drop: () => {
      if (!get().fetched) return;
      quiet();
      hold(null);
    },
    leave: () => {
      const { fetched } = get();
      if (!fetched || fetched.step === 'carried') return;
      quiet();
      hold(fetched.step === 'handed' ? { ...fetched, step: 'carried' } : null);
    },
    act: (near) => {
      const { fetched, give, leave } = get();
      if (!fetched) return false;
      if (fetched.step !== 'carried') leave();
      else if (near === TABLE) give();
      else return false;
      return true;
    },
  };
});

const partsOf = ({ text, isGood, reaction }: Way, who: string): Part[] => [...(isGood ? [{ text, voice: YOU }] : []), { text: reaction.en, voice: who }];

/** Only around the usual practice. A dream and a story have their own worries. */
function matterFor({ screen, mode, progress }: GameState, before: GameState): Matter | null {
  if (mode !== 'talk') return null;
  if (screen === 'briefing') {
    const matter = raise(progress, Date.now());
    // However late: they can see that you have it with you.
    return matter?.kind === 'lapsed' && matter.id === usePromises.getState().fetched?.id ? null : matter;
  }
  if (screen !== 'result' || before.screen !== 'meeting') return null;
  const request = pickRequest(progress, Date.now(), Math.random);
  return request && { id: request.id, kind: 'ask', knot: null };
}

useGame.subscribe((now, before) => {
  const { scene, fetched, leave } = usePromises.getState();
  if (now.screen !== before.screen || now.situation !== before.situation || now.mode !== before.mode) {
    // Whatever was left unanswered stays as it was.
    leave();
    if (scene) quiet();
    const matter = matterFor(now, before);
    usePromises.setState({ scene: matter && { ...matter, options: shuffle(waysOf(matter).map(({ id }) => id), Math.random), answer: null } });
  } else if (now.progress !== before.progress) {
    // Kept meanwhile, or the progress was deleted, loaded from a file or changed in another tab.
    if (scene && !scene.answer && !isStillOpen(scene)) {
      quiet();
      usePromises.setState({ scene: null });
    }
    if (fetched && fetched.step !== 'given' && !knotOf(now.progress, fetched.id)) usePromises.getState().drop();
  }
});

/** Whether what they want an answer to is still so. */
function isStillOpen({ id, kind, knot }: Scene) {
  if (kind === 'lapsed' || kind === 'warm') return true;
  if (kind !== 'ask') return knotOf(progressNow(), id) === knot;
  const { who } = findRequest(id);
  return !openPromises(progressNow()).some(({ request }) => request.who === who);
}

/** You have it with you, and here it can be handed over. */
export const isGift = (fetched: Fetched | null, near: string | null) => fetched?.step === 'carried' && near === TABLE;
/** Somebody is handing it over, or has just got it: nothing else is said meanwhile. */
export const isHandover = (fetched: Fetched | null): fetched is Fetched => !!fetched && fetched.step !== 'carried';

/** What you could fetch here, if your hands are free. */
export function thingFor(near: string) {
  const { errand, isFull } = useErrands.getState();
  return errand || isFull || usePromises.getState().fetched ? null : thingAt(progressNow(), near);
}

/** What is said when the thing changes hands, and by whom. */
export function handoverLine(fetched: Fetched | null): { who: string; say: Bilingual } | null {
  if (!isHandover(fetched)) return null;
  const { from, hand, who, kept } = findRequest(fetched.id);
  return fetched.step === 'handed' ? { who: from, say: hand.say } : { who, say: kept.say };
}
/** What somebody says to you about a promise right now, in the forest or around a meeting. */
export function lineNow(): { who: string; say: Bilingual } | null {
  const { scene, fetched } = usePromises.getState();
  return handoverLine(fetched) ?? (scene && { who: findRequest(scene.id).who, say: wayOf(scene)?.reaction ?? openingOf(scene) });
}
/** The same for the neighbours, whose faces move with a text. */
export function handoverSpeech(): { who: string; text: string } | null {
  const line = handoverLine(usePromises.getState().fetched);
  return line && { who: line.who, text: line.say.en };
}

/** What you said in this scene, if you have said something. */
export const wayOf = (scene: Scene): Way | null => waysOf(scene).find(({ id }) => id === scene.answer) ?? null;

/** How this one feels about your promise right now, from -2 to 2, or null if there is nothing to show. */
export function feelingNow(who: string): number | null {
  const { scene, fetched } = usePromises.getState();
  if (fetched?.step === 'given' && findRequest(fetched.id).who === who) return 1.5;
  return scene && findRequest(scene.id).who === who ? feelingOf(scene, wayOf(scene)) : null;
}
