/** Runs Moonshine on WebAssembly, away from the page. It tells which of the given answers was said. */
import { InferenceSession, Tensor, env } from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import decoderUrl from './decoder.onnx?url';
import encoderUrl from './encoder.onnx?url';
import data from './lines.json';
import { START, likelihood, pick, type Known } from './pick';

export type Question = { sound: Float32Array<ArrayBuffer>; answers: string[] };
/** `progress` goes from 0 to 1 until `ready`; after that each question gets a place in `answers`, or null. */
export type Reply = { progress: number } | { ready: true } | { failed: true } | { said: number | null };

const RATE = 16000;
/** Both models together. The page's server sends them compressed, so its own lengths do not help. */
const SIZE = 27_728_331;
const lines: Record<string, Known> = data;

// GitHub Pages cannot send the headers that threads need.
env.wasm.numThreads = 1;
env.wasm.wasmPaths = { wasm: wasmUrl };

const reply = (message: Reply) => self.postMessage(message);

let received = 0;
async function download(url: string) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${response.status} ${url}`);
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(part, controller) {
      const before = Math.floor((received / SIZE) * 100);
      received += part.length;
      if (Math.floor((received / SIZE) * 100) > before) reply({ progress: Math.min(1, received / SIZE) });
      controller.enqueue(part);
    },
  });
  const bytes = await new Response(response.body.pipeThrough(count)).arrayBuffer();
  return InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] });
}

const loaded = Promise.all([download(encoderUrl), download(decoderUrl)]);

async function hear({ sound, answers }: Question) {
  const [encoder, decoder] = await loaded;
  const known = answers.map((text) => lines[text]);
  if (known.some((line) => !line)) return null;
  const { [encoder.outputNames[0]]: state } = await encoder.run({
    input_values: new Tensor('float32', sound, [1, sound.length]),
  });
  const scores: number[] = [];
  for (const { tokens } of known) {
    const input = [START, ...tokens];
    const { logits } = await decoder.run(
      { input_ids: new Tensor('int64', BigInt64Array.from(input, BigInt), [1, input.length]), encoder_hidden_states: state },
      ['logits'],
    );
    scores.push(likelihood(logits.data as Float32Array, tokens));
  }
  return pick(known, scores);
}

// The first run is slow, so it is spent on silence while the learner is still speaking.
loaded
  .then(() => hear({ sound: new Float32Array(RATE), answers: Object.keys(lines).slice(0, 1) }))
  .then(
    () => reply({ ready: true }),
    (error) => {
      console.warn('Moonshine cannot run here:', error);
      reply({ failed: true });
    },
  );

self.onmessage = async ({ data: question }: MessageEvent<Question>) => {
  reply({ said: await hear(question).catch(() => null) });
};
