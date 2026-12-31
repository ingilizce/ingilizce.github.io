/** One way out for the voices and the music: phones allow few audio contexts, and each one costs power. */
let context: AudioContext | null = null;

export const sharedContext = () => (context ??= new AudioContext());

/** The browser holds the sound back until there is a click or a key. Not every browser counts the button of a gamepad. */
export const isSilenced = () => context?.state === 'suspended';

/** Browsers allow sound only after a click or key, and an iPhone also stops it for a phone call. */
export function wakeContext() {
  if (sharedContext().state !== 'running') sharedContext().resume().catch(() => {});
}
