import { SAMPLE_RATE, type Clip } from './sound';

/** Plays one clip at a time. */
export function createPlayer() {
  let context: AudioContext | null = null;
  let source: AudioBufferSourceNode | null = null;

  return {
    /** Browsers allow sound only after a click or key, so call this right inside one. */
    unlock() {
      // On an iPhone, speak even if the ring switch is off, as the browser's own voices do.
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      context ??= new AudioContext();
      if (context.state !== 'running') context.resume().catch(() => {});
    },
    /** Starts a clip and says when it is heard, in seconds of performance.now(). */
    play({ audio }: Clip) {
      const buffer = context!.createBuffer(1, audio.length, SAMPLE_RATE);
      buffer.copyToChannel(audio, 0);
      source = context!.createBufferSource();
      source.buffer = buffer;
      source.connect(context!.destination);
      source.start();
      const from = performance.now() / 1000 + (context!.outputLatency || 0);
      return { from, to: from + buffer.duration };
    },
    stop() {
      source?.stop();
      source = null;
    },
  };
}
