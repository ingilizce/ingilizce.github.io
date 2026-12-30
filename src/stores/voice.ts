/** What is really being heard, for the faces in the forest. Written by the interface, read by the scene. */
import { create } from 'zustand';
import { LEVEL_RATE } from '../voice/sound';

/** `voice` is a cast or folk id, or 'you'. Times are in seconds of performance.now(). */
export type Heard = { voice: string; from: number; to: number; levels: Float32Array };

type VoiceState = {
  /** True while Kitten speaks for everybody. If not, nobody can tell when a line starts or ends. */
  isLive: boolean;
  heard: Heard | null;
  /** Somebody speaks or is about to, with either kind of voice. The music steps back. */
  isSpeaking: boolean;
  /** The microphone is open or opening. The music is silent, or it would be recorded too. */
  isListening: boolean;
};

export const useVoice = create<VoiceState>(() => ({ isLive: false, heard: null, isSpeaking: false, isListening: false }));

export const heardAt = (heard: Heard | null, now: number) => (heard && now >= heard.from && now < heard.to ? heard : null);

/** How far the mouth is open, from 0 to 1. */
export const levelAt = (heard: Heard | null, now: number) =>
  heardAt(heard, now)?.levels[Math.floor((now - heard!.from) * LEVEL_RATE)] ?? 0;
