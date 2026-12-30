/** Runs Kitten TTS on WebAssembly, away from the page, so the forest never stutters. One line at a time. */
import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import modelUrl from './kitten.onnx?url';
import data from './lines.json';
import { pronounce } from './pronounce';
import { even, levelsOf, tokensOf, trim, type Clip } from './sound';
import type { Line } from './upcoming';
import voicesUrl from './voices.bin?url';

export type Order = Line & { speed: number };
/** `ready` comes once; after that each order gets a clip, or null if the line cannot be said. */
export type Answer = { ready: true } | { failed: true } | { clip: Clip | null };

const YOU = 'you';
const STYLE = 256;
const lines: Record<string, string> = data.lines;

// GitHub Pages cannot send the headers that threads need.
env.wasm.numThreads = 1;
env.wasm.wasmPaths = { wasm: wasmUrl };

async function download(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.arrayBuffer();
}

const answer = (message: Answer, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

async function load() {
  const [model, voices] = await Promise.all([download(modelUrl), download(voicesUrl)]);
  const session = await InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
  return { session, styles: new Float32Array(voices) };
}

async function say({ text, voice, name, speed }: Order): Promise<Clip | null> {
  const { session, styles } = await loaded;
  const person = data.voices.indexOf(voice === YOU ? data.you : voice);
  const phonemes = pronounce(lines, text, name);
  if (!phonemes || person < 0) return null;
  const tokens = tokensOf(phonemes, data.vocab);
  const row = (person * data.rows + Math.min(tokens.length, data.rows) - 1) * STYLE;
  const { waveform, durations } = await session.run({
    input_ids: new Tensor('int64', BigInt64Array.from(tokens, BigInt), [1, tokens.length]),
    style: new Tensor('float32', styles.slice(row, row + STYLE), [1, STYLE]),
    speed: new Tensor('float32', [speed], [1]),
  });
  const audio = even(trim(waveform.data as Float32Array, durations.data as BigInt64Array));
  return { audio, levels: levelsOf(audio) };
}

const loaded = load();
// The first run is slow, so it is spent on a short line that nobody hears.
const warm = loaded.then(() => say({ text: Object.keys(lines).sort((a, b) => a.length - b.length)[0], voice: YOU, speed: 1 }));
warm.then(
  () => answer({ ready: true }),
  (error) => {
    console.warn('Kitten TTS cannot run here:', error);
    answer({ failed: true });
  },
);

self.onmessage = async ({ data: order }: MessageEvent<Order>) => {
  const clip = await say(order).catch(() => null);
  answer({ clip }, clip ? [clip.audio.buffer, clip.levels.buffer] : []);
};
