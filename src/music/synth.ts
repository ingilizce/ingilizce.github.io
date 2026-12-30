/** The instruments: a soft mallet, a round bass, a warm pad and two light ticks. All made from plain waves and noise. */
import { BEAT } from './conductor';
import { seeded, type Note, type Part } from './tune';

/** Loudness of each instrument, balanced by measuring. The voices have an RMS of 0.11; all of this together has about 0.03. */
const GAIN: Record<Part, number> = { lead: 0.17, bass: 0.13, pad: 0.028, shaker: 0.12, wood: 0.11 };
/** From left to right, -1 to 1. The voices are in the middle. */
const PLACE: Record<Part, number> = { lead: -0.15, bass: 0, pad: 0, shaker: 0.3, wood: -0.35 };
/** Nothing above this is needed, and it is what tires the ear. In Hz. */
const BRIGHTEST = 3200;

const hertz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

export type Synth = ReturnType<typeof createSynth>;

export function createSynth(context: BaseAudioContext, output: AudioNode) {
  const filter = (type: BiquadFilterType, frequency: number, Q: number, to: AudioNode) => {
    const node = new BiquadFilterNode(context, { type, frequency, Q });
    node.connect(to);
    return node;
  };
  const all = filter('lowpass', BRIGHTEST, 0.5, output);
  const place = (part: Part, to: AudioNode = all) => {
    const node = new StereoPannerNode(context, { pan: PLACE[part] });
    node.connect(to);
    return node;
  };
  const inputs: Record<Part, AudioNode> = {
    lead: place('lead'),
    bass: filter('lowpass', 420, 0.5, place('bass')),
    pad: filter('lowpass', 900, 0.5, place('pad')),
    shaker: filter('bandpass', 2600, 0.8, place('shaker')),
    wood: place('wood'),
  };
  // A quiet echo between the trees, only for the mallet.
  const echo = new DelayNode(context, { delayTime: BEAT * 0.75 });
  const again = new GainNode(context, { gain: 0.28 });
  inputs.lead.connect(new GainNode(context, { gain: 0.22 })).connect(echo);
  echo.connect(filter('lowpass', 1500, 0.5, again));
  again.connect(echo);
  again.connect(all);

  const random = seeded(1);
  const noise = new AudioBuffer({ length: context.sampleRate / 4, sampleRate: context.sampleRate });
  noise.copyToChannel(Float32Array.from({ length: noise.length }, () => random() * 2 - 1), 0);

  const playing = new Set<AudioScheduledSourceNode>();

  /** One wave that swells for `rise` seconds, is held for `hold` and dies away in `fall`. It always starts and ends at zero, so it never clicks. */
  function sound(source: AudioScheduledSourceNode, to: AudioNode, at: number, loud: number, rise: number, hold: number, fall: number) {
    const shape = new GainNode(context, { gain: 0 });
    const falls = at + rise + hold;
    shape.gain.setValueAtTime(0, at);
    shape.gain.linearRampToValueAtTime(loud, at + rise);
    shape.gain.setValueAtTime(loud, falls);
    shape.gain.exponentialRampToValueAtTime(loud / 1000, falls + fall);
    shape.gain.linearRampToValueAtTime(0, falls + fall + 0.02);
    source.connect(shape).connect(to);
    source.start(at);
    source.stop(falls + fall + 0.03);
    playing.add(source);
    source.onended = () => {
      playing.delete(source);
      source.disconnect();
      shape.disconnect();
    };
  }
  const wave = (type: OscillatorType, frequency: number, detune = 0) => new OscillatorNode(context, { type, frequency, detune });

  return {
    play({ part, pitch, loud, beats }: Note, at: number) {
      const to = inputs[part];
      const level = loud * GAIN[part];
      const frequency = hertz(pitch);
      if (part === 'lead') {
        // Low bars of a marimba ring longer. The second wave, two octaves up, is the knock of the mallet.
        const fall = 1.5 * (440 / frequency) ** 0.5;
        sound(wave('sine', frequency), to, at, level, 0.006, 0, fall);
        sound(wave('sine', frequency * 3.95), to, at, level * 0.2, 0.004, 0, fall / 6);
      } else if (part === 'bass') {
        // A triangle has overtones, which is all that a small phone speaker plays of it.
        sound(wave('triangle', frequency), to, at, level, 0.02, 0.15, beats * BEAT);
      } else if (part === 'pad') {
        // It fades while the next chord swells.
        sound(wave('triangle', frequency, pitch % 2 ? 4 : -4), to, at, level, 0.9, beats * BEAT - 0.9, 1.6);
      } else if (part === 'wood') {
        sound(wave('sine', frequency), to, at, level, 0.003, 0, 0.09);
      } else {
        sound(new AudioBufferSourceNode(context, { buffer: noise }), to, at, level, 0.018, 0, 0.09);
      }
    },
    /** Ends all notes at once, also those still to come. Fade out first. */
    stop() {
      playing.forEach((source) => {
        source.stop();
        source.disconnect();
      });
      // Notes that never started may never say that they ended.
      playing.clear();
    },
  };
}
