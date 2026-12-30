/** How loud whatever plays behind the voices may be: it steps back while somebody speaks, and is silent for the microphone. */
export type Volume = 'off' | 'low' | 'full';

export const LEVEL: Record<Volume, number> = { off: 0, low: 0.3, full: 1 };
/** How fast it gets there: seconds until about two thirds of the way. */
export const PACE: Record<Volume, number> = { off: 0.02, low: 0.12, full: 0.8 };
/** Seconds until 'off' is silent. The microphone waits for it. */
export const FADE_OUT = 0.15;
