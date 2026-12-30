/** The walk between meetings: who is near, who is talking, what is open. The rules of a meeting stay in game.ts. */
import { create } from 'zustand';
import { PHONE } from '../game/calls';
import { findSituation, folk, roadmap } from '../game/content';
import { findSpot } from '../game/overhear';
import type { Bilingual } from '../game/schema';
import { useCalls } from './calls';
import { isOpen, useErrands } from './errands';
import { useGame } from './game';
import { startChat, useGossip } from './gossip';
import { isTalking, useMessages } from './messages';
import { useOverhear } from './overhear';
import { isHandover, usePromises } from './promises';
import { useStroll } from './stroll';
import { useWords } from './words';

/** The situation played at the table in the clearing. */
export const tableSituation = findSituation(roadmap.tracks.flatMap((t) => t.stops).find((stop) => stop.situation)!.situation!)!;

export const MEETING = 'meeting';

type WorldState = {
  /** 'opening' shows the title over the forest; 'walking' gives you the rabbit. */
  mode: 'opening' | 'walking';
  /** How much of the forest has arrived, from 0 to 1. */
  loaded: number;
  /** False until the first picture is drawn. */
  isReady: boolean;
  /** The 3D scene cannot run here; everything is then reached through the list of places. */
  hasFailed: boolean;
  /** Someone close enough to talk to: a folk id, or MEETING. Or a place to hide: its id. Or PHONE. */
  near: string | null;
  talk: { id: string; line: number } | null;

  enter: () => void;
  setNear: (near: string | null) => void;
  /** Talk to whoever is near, hear the next line, or join the meeting. */
  act: () => void;
  /** Talk to a neighbour or hear their next line, wherever you are: the list of places uses it too. */
  talkTo: (id: string) => void;
  /** Use your keywords with whoever is near. */
  practise: () => void;
};

export const useWorld = create<WorldState>((set, get) => ({
  mode: 'opening',
  loaded: 0,
  isReady: false,
  hasFailed: false,
  near: null,
  talk: null,

  enter: () => set({ mode: 'walking' }),
  setNear: (near) => {
    if (near === get().near) return;
    // Walking away ends the conversation.
    set({ near, talk: null });
    useWords.getState().stop();
    useErrands.getState().leave();
    usePromises.getState().leave();
    useMessages.getState().leave();
    useOverhear.getState().leave();
    useCalls.getState().leave();
    useStroll.getState().leave();
  },
  act: () => {
    const { mode, near, talkTo } = get();
    const { find, practice, goOn } = useWords.getState();
    if (mode === 'walking' && find) return goOn();
    if (practice) return practice.answer ? get().practise() : undefined;
    if (mode !== 'walking' || !near || useGame.getState().screen !== 'map') return;
    if (useStroll.getState().act()) return;
    if (useErrands.getState().act(near) || usePromises.getState().act(near) || useMessages.getState().act(near)) return;
    if (near === MEETING) return useGame.getState().openBriefing(tableSituation.id);
    const spot = findSpot(near);
    if (spot) return useOverhear.getState().now ? useOverhear.getState().goOn() : useOverhear.getState().hide(spot.place, spot.id);
    if (near === PHONE) return useCalls.getState().now ? useCalls.getState().goOn() : useCalls.getState().pickUp(true);
    talkTo(near);
  },
  talkTo: (id) => {
    const { talk } = get();
    const line = talk?.id === id ? talk.line + 1 : 0;
    const { lines, asks } = line > 0 ? useGossip.getState().chat! : startChat(id);
    const isOver = line >= lines.length;
    set({ talk: isOver ? null : { id, line } });
    if (!isOver || !asks) return;
    // Only one of them has something to ask.
    useErrands.getState().offer(id);
    useMessages.getState().offer(id);
    useStroll.getState().offer(id);
  },
  practise: () => {
    const { mode, near } = get();
    if (mode !== 'walking' || !near || near === MEETING || near === PHONE || findSpot(near) || useGame.getState().screen !== 'map') return;
    if (useWords.getState().find || isOpen(useErrands.getState().errand) || isHandover(usePromises.getState().fetched) || isTalking(useMessages.getState().message) || useStroll.getState().now) return;
    set({ talk: null });
    useWords.getState().practise(near);
  },
}));

/** What is being said in the forest right now. */
export function helloLine(talk: WorldState['talk']): { name: string; line: Bilingual; isLast: boolean } | null {
  const one = talk && folk.find(({ id }) => id === talk.id);
  if (!one) return null;
  const { chat } = useGossip.getState();
  const { lines, asks } = chat?.who === one.id ? chat : { lines: one.lines, asks: false };
  return { name: one.name, line: lines[talk.line], isLast: talk.line === lines.length - 1 && !asks };
}

/** The thumb stick, from -1 to 1: x to the right, y forward. Read every frame, so it lives outside React. `rests` until it is pushed anew. */
export const stick = { x: 0, y: 0, rests: false };

/** The other stick of a gamepad looks around: x to the right, y up. Its triggers come closer (`zoom` below 0) or go back. From -1 to 1, read every frame. */
export const gaze = { x: 0, y: 0, zoom: 0 };

/** You are on your feet in the forest. */
export const isWalking = () => {
  const { mode, hasFailed } = useWorld.getState();
  return mode === 'walking' && !hasFailed && useGame.getState().screen === 'map';
};
