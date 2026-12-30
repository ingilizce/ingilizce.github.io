/** Records one answer from the microphone. The sound never leaves the device. */
import { FADE_OUT } from '../voice/volume';
import { claimSession } from '../voice/session';
import { createSilence } from './silence';

const RATE = 16000;
/** Seconds. The longest answer takes about six. */
const LONGEST = 15;

export type Recording = {
  /** The sound at 16 kHz, once the learner stops or `finish` is called. Null if cancelled. */
  sound: Promise<Float32Array<ArrayBuffer> | null>;
  finish: () => void;
  cancel: () => void;
};

export const canRecord = () =>
  !!navigator.mediaDevices?.getUserMedia &&
  typeof MediaRecorder === 'function' &&
  typeof AudioContext === 'function' &&
  typeof WebAssembly === 'object' &&
  typeof Worker === 'function';

async function decode(blob: Blob) {
  const context = new OfflineAudioContext(1, 1, RATE);
  const buffer = await context.decodeAudioData(await blob.arrayBuffer());
  return new Float32Array(buffer.getChannelData(0));
}

/** Asks for the microphone and starts. Call it right inside a click. `onLevel` gets the loudness on every frame. */
export async function record(onLevel: (level: number) => void): Promise<Recording> {
  // Made before waiting for permission, while the click still counts.
  const context = new AudioContext();
  claimSession('microphone', true);
  // The music fades out meanwhile. Permission usually takes as long, so this costs nothing.
  const quiet = new Promise((resolve) => setTimeout(resolve, FADE_OUT * 1000));
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (error) {
    claimSession('microphone', false);
    void context.close();
    throw error;
  }
  await quiet;

  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  let isCancelled = false;
  let frame = 0;

  const finish = () => {
    if (recorder.state !== 'inactive') recorder.stop();
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => {
      cancelAnimationFrame(frame);
      clearTimeout(limit);
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
      claimSession('microphone', false);
      resolve();
    };
  });
  recorder.ondataavailable = ({ data }) => parts.push(data);
  const limit = setTimeout(finish, LONGEST * 1000);

  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const wave = new Float32Array(analyser.fftSize);
  const hasEnded = createSilence();
  const watch = () => {
    frame = requestAnimationFrame(watch);
    // A sleeping context hears nothing; the learner can still press the button.
    if (context.state !== 'running') return;
    analyser.getFloatTimeDomainData(wave);
    const level = Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / wave.length);
    onLevel(level);
    if (hasEnded(level, performance.now() / 1000)) finish();
  };
  recorder.start();
  watch();

  return {
    sound: stopped.then(() => (isCancelled ? null : decode(new Blob(parts, { type: recorder.mimeType })))),
    finish,
    cancel: () => {
      isCancelled = true;
      finish();
    },
  };
}
