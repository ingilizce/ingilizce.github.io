/** Moonshine as the page sees it: give it a sound and the possible answers. The model itself runs in worker.ts. */
import type { Question, Reply } from './worker';

export type Ear = ReturnType<typeof createEar>;

export function createEar(
  worker: Pick<Worker, 'postMessage' | 'onmessage' | 'onerror' | 'terminate'>,
  onProgress: (progress: number) => void,
) {
  let hasFailed = false;
  /** Questions are answered in the order they were asked. */
  let waiting: { resolve: (said: number | null) => void; reject: (error: Error) => void }[] = [];

  const fail = () => {
    hasFailed = true;
    waiting.forEach(({ reject }) => reject(new Error('Moonshine cannot run here')));
    waiting = [];
    worker.terminate();
  };
  worker.onerror = fail;
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if ('failed' in data) fail();
    else if ('progress' in data) onProgress(data.progress);
    else if ('ready' in data) onProgress(1);
    else waiting.shift()?.resolve(data.said);
  };

  return {
    /** The place of the answer that was said, or null when it is not clear. Rejects if the model cannot run. */
    which(sound: Float32Array<ArrayBuffer>, answers: string[]): Promise<number | null> {
      if (hasFailed) return Promise.reject(new Error('Moonshine cannot run here'));
      return new Promise((resolve, reject) => {
        waiting.push({ resolve, reject });
        worker.postMessage({ sound, answers } satisfies Question, [sound.buffer]);
      });
    },
  };
}
