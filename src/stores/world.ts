/** The walk between meetings: who is near, who is talking, what is open. The rules of a meeting stay in game.ts. */
import { create } from 'zustand';
import { findSituation, folk, roadmap } from '../game/content';
import { findSpot } from '../game/overhear';
import type { Bilingual } from '../game/schema';
import { useGame } from './game';
import { useOverhear } from './overhear';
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
  /** Someone close enough to talk to: a folk id, or MEETING. Or a place to hide: its id. */
  near: string | null;
  talk: { id: string; line: number } | null;

  enter: () => void;
  setNear: (near: string | null) => void;
  /** Talk to whoever is near, hear the next line, or join the meeting. */
  act: () => void;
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
    useOverhear.getState().leave();
  },
  act: () => {
    const { mode, near, talk } = get();
    const { find, practice, goOn } = useWords.getState();
    if (mode === 'walking' && find) return goOn();
    if (practice) return practice.answer ? get().practise() : undefined;
    if (mode !== 'walking' || !near || useGame.getState().screen !== 'map') return;
    if (near === MEETING) return useGame.getState().openBriefing(tableSituation.id);
    const spot = findSpot(near);
    if (spot) return useOverhear.getState().now ? useOverhear.getState().goOn() : useOverhear.getState().hide(spot.place, spot.id);
    const line = talk ? talk.line + 1 : 0;
    const lines = folk.find((one) => one.id === near)!.lines;
    set({ talk: line < lines.length ? { id: near, line } : null });
  },
  practise: () => {
    const { mode, near } = get();
    if (mode !== 'walking' || !near || near === MEETING || findSpot(near) || useGame.getState().screen !== 'map' || useWords.getState().find) return;
    set({ talk: null });
    useWords.getState().practise(near);
  },
}));

/** What is being said in the forest right now. */
export function helloLine(talk: WorldState['talk']): { name: string; line: Bilingual; isLast: boolean } | null {
  const one = talk && folk.find(({ id }) => id === talk.id);
  return one ? { name: one.name, line: one.lines[talk.line], isLast: talk.line === one.lines.length - 1 } : null;
}

/** The thumb stick, from -1 to 1: x to the right, y forward. Read every frame, so it lives outside React. `rests` until it is pushed anew. */
export const stick = { x: 0, y: 0, rests: false };
