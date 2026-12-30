/** Kitten TTS as the page sees it: ask for lines, get clips. The model itself runs in worker.ts. */
import type { Clip } from './sound';
import type { Line } from './upcoming';
import type { Answer, Order } from './worker';

/** A little slower than normal, for learners. */
const SPEED = 0.92;
/** As people talk among themselves, where catching it is the exercise. */
const FAST = 1.25;
/** Clips kept for a repeat: about 15 MB. */
const KEEP = 40;

const keyOf = ({ text, voice, name = '', isFast = false }: Line) => `${voice}|${name}|${isFast}|${text}`;

export type Kitten = ReturnType<typeof createKitten>;

export function createKitten(worker: Pick<Worker, 'postMessage' | 'onmessage' | 'onerror' | 'terminate'>) {
  let state: 'loading' | 'ready' | 'failed' = 'loading';
  let queue: Line[] = [];
  let busy: Line | null = null;
  const clips = new Map<string, Clip | null>();
  const waiting = new Map<string, ((clip: Clip | null) => void)[]>();
  let settle: (works: boolean) => void;
  /** Whether Kitten runs on this device. */
  const works = new Promise<boolean>((resolve) => (settle = resolve));

  const pump = () => {
    if (state !== 'ready' || busy) return;
    busy = queue.shift() ?? null;
    if (busy) worker.postMessage({ ...busy, speed: busy.isFast ? FAST : SPEED } satisfies Order);
  };
  const deliver = (line: Line, clip: Clip | null) => {
    const key = keyOf(line);
    clips.set(key, clip);
    if (clips.size > KEEP) clips.delete(clips.keys().next().value!);
    waiting.get(key)?.forEach((resolve) => resolve(clip));
    waiting.delete(key);
  };
  const fail = () => {
    if (state === 'failed') return;
    state = 'failed';
    queue = [];
    waiting.forEach((all) => all.forEach((resolve) => resolve(null)));
    waiting.clear();
    worker.terminate();
    settle(false);
  };

  worker.onerror = fail;
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ('failed' in data) return fail();
    if ('ready' in data) {
      state = 'ready';
      settle(true);
    } else if (busy) {
      deliver(busy, data.clip);
      busy = null;
    }
    pump();
  };

  return {
    works,
    isReady: () => state === 'ready',
    /** Makes these lines, first things first. Whatever was still to do is forgotten. */
    prepare(lines: Line[]) {
      if (state === 'failed') return;
      const seen = new Set(busy && [keyOf(busy)]);
      queue = lines.filter((line) => {
        const key = keyOf(line);
        const isNew = !seen.has(key) && !clips.has(key);
        seen.add(key);
        return isNew;
      });
      pump();
    },
    /** The clip of a line that is being prepared; null if it cannot be said. */
    clip(line: Line): Promise<Clip | null> {
      const key = keyOf(line);
      const made = clips.get(key);
      if (made !== undefined || state === 'failed') return Promise.resolve(made ?? null);
      return new Promise((resolve) => waiting.set(key, [...(waiting.get(key) ?? []), resolve]));
    },
  };
}
