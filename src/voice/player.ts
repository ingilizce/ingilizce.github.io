import { sharedContext, wakeContext } from './context';
import { claimSession } from './session';
import { SAMPLE_RATE, type Clip } from './sound';

/** Seconds an iPhone gets to change its setting before somebody speaks, or it may swallow the first sound. */
const SETTLE = 0.1;
/** Milliseconds of silence before the setting is given back, so that it does not change between two lines. */
const PATIENCE = 1000;

/** Plays one clip at a time. */
export function createPlayer() {
  let source: AudioBufferSourceNode | null = null;
  let settled = 0;
  let leaving: ReturnType<typeof setTimeout> | undefined;

  const leave = () => {
    clearTimeout(leaving);
    leaving = setTimeout(claimSession, PATIENCE, 'voice', false);
  };

  /** Voices ignore the ring switch until `leave`. Says whether that had to be changed. */
  const enter = () => {
    clearTimeout(leaving);
    return claimSession('voice', true);
  };

  return {
    /** For the browser's own voices, which do not play through here but need the same setting. */
    enter,
    leave,
    /** Browsers allow sound only after a click or key, so call this right inside one. */
    unlock() {
      const hasChanged = enter();
      wakeContext();
      if (hasChanged) settled = sharedContext().currentTime + SETTLE;
    },
    /** Starts a clip and says when it is heard, in seconds of performance.now(). */
    play({ audio }: Clip) {
      const context = sharedContext();
      const buffer = context.createBuffer(1, audio.length, SAMPLE_RATE);
      buffer.copyToChannel(audio, 0);
      const mine = context.createBufferSource();
      source = mine;
      mine.buffer = buffer;
      mine.connect(context.destination);
      mine.onended = () => source === mine && leave();
      const delay = Math.max(0, settled - context.currentTime);
      mine.start(context.currentTime + delay);
      const from = performance.now() / 1000 + delay + (context.outputLatency || 0);
      return { from, to: from + buffer.duration };
    },
    stop() {
      source?.stop();
      source = null;
      leave();
    },
  };
}
