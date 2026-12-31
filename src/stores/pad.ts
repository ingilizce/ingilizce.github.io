/** Whether a gamepad is in use right now, and what its buttons do here. Written by src/input/drive.ts. */
import { create } from 'zustand';
import type { Family } from '../input/pad';

/** What the line at the edge can tell. Their words are in Pad.tsx. */
export type Hint = 'walk' | 'look' | 'choose' | 'type' | 'delete' | 'back' | 'away' | 'page' | 'move' | 'again' | 'goal' | 'places' | 'words' | 'menu' | 'close' | 'sound' | 'screen';

type PadState = {
  /** The last thing touched was a gamepad, not the mouse, the keyboard or the screen. */
  isUsed: boolean;
  family: Family;
  hints: Hint[];
};

export const usePad = create<PadState>(() => ({ isUsed: false, family: 'xbox', hints: [] }));

export const isPadUsed = () => usePad.getState().isUsed;
