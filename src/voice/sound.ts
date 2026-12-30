/** What Kitten TTS needs before the model runs, and what we do with its sound afterwards. No model and no browser here. */

export const SAMPLE_RATE = 24000;
/** Mouth positions per second. */
export const LEVEL_RATE = 60;

/** One spoken line: its sound, and how far the mouth is open (0 to 1) at each moment. */
export type Clip = { audio: Float32Array<ArrayBuffer>; levels: Float32Array<ArrayBuffer> };

const [START, END] = [0, 10];
/** Root mean square, about that of a podcast. */
const LOUDNESS = 0.11;

/** The model takes numbers, one per phoneme, between marks for the start and the end. */
export function tokensOf(phonemes: string, vocab: Record<string, number>): number[] {
  return [START, ...Array.from(phonemes, (symbol) => vocab[symbol]).filter((id) => id !== undefined), END, START];
}

/** Cuts the silence the model leaves at the end and fades both ends, so nothing clicks. As in Kitten's own code. */
export function trim(wave: Float32Array, durations: BigInt64Array): Float32Array<ArrayBuffer> {
  const frames = durations.reduce((sum, d) => sum + Number(d), 0);
  const frame = Math.max(1, Math.round(wave.length / Math.max(frames, 1)));
  const tail = Math.max(0, Number(durations.at(-1)) - 1) * frame;
  const audio = Float32Array.from(tail + frame < wave.length ? wave.subarray(0, wave.length - tail) : wave, (v) =>
    Math.max(-1, Math.min(1, v)),
  );
  const fade = Math.min(120, audio.length >> 3);
  for (let i = 0; i < fade; i++) {
    audio[i] *= i / fade;
    audio[audio.length - 1 - i] *= i / fade;
  }
  return audio;
}

/** Plays the sound faster, which makes it higher. The model speaks slower to make up for it. */
export function raise(audio: Float32Array<ArrayBuffer>, pitch: number): Float32Array<ArrayBuffer> {
  if (pitch === 1) return audio;
  return Float32Array.from({ length: Math.floor((audio.length - 1) / pitch) }, (_, i) => {
    const at = i * pitch;
    const left = Math.floor(at);
    return audio[left] + (audio[left + 1] - audio[left]) * (at - left);
  });
}

/** Brings every voice to the same loudness, without letting any peak distort. Changes `audio` itself. */
export function even(audio: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const loudness = Math.sqrt(audio.reduce((sum, v) => sum + v * v, 0) / audio.length);
  const peak = audio.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  if (peak === 0) return audio;
  const gain = Math.min(LOUDNESS / loudness, 0.97 / peak);
  for (let i = 0; i < audio.length; i++) audio[i] *= gain;
  return audio;
}

/** Loudness over time, for the mouth. A quiet voice opens it as far as a loud one. */
export function levelsOf(audio: Float32Array): Float32Array<ArrayBuffer> {
  const step = SAMPLE_RATE / LEVEL_RATE;
  const levels = new Float32Array(Math.ceil(audio.length / step));
  for (let i = 0; i < levels.length; i++) {
    const part = audio.subarray(i * step, (i + 1) * step);
    levels[i] = Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  }
  // Vowels, not the single loudest moment, should open it fully.
  const full = levels.toSorted()[Math.floor(levels.length * 0.92)] || 1;
  return levels.map((level) => Math.min(1, Math.max(0, level / full - 0.08) / 0.92));
}
