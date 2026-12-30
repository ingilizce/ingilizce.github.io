/** One way out for the voices and the music: phones allow few audio contexts, and each one costs power. */
let context: AudioContext | null = null;

export const sharedContext = () => (context ??= new AudioContext());

/** Browsers allow sound only after a click or key, and an iPhone also stops it for a phone call. */
export function wakeContext() {
  if (sharedContext().state !== 'running') sharedContext().resume().catch(() => {});
}
