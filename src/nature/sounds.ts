/** What the forest sounds like: wind, water, birds and your feet. All made from noise and plain waves. */

/** Loudness, balanced by measuring. The voices have an RMS of 0.11 and the music 0.03; wind and water together stay under 0.01. */
const WIND = 0.045;
const LEAVES = 0.006;
const WATER = 0.05;
const BIRD = 0.02;
const STEP = { grass: 0.22, wood: 0.13 };

export type Ground = keyof typeof STEP;

export function createSounds(context: BaseAudioContext, output: AudioNode, random: () => number) {
  const between = (low: number, high: number) => low + (high - low) * random();
  const noise = new AudioBuffer({ length: context.sampleRate * 7, sampleRate: context.sampleRate });
  noise.copyToChannel(Float32Array.from({ length: noise.length }, () => random() * 2 - 1), 0);

  /** Noise that never ends, as loud as `level`, rising and falling with slow waves of these speeds (in Hz). */
  function breath(type: BiquadFilterType, frequency: number, Q: number, level: number, waves: number[], pan: number, to: AudioNode = output) {
    const loud = new GainNode(context, { gain: level });
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    source.connect(new BiquadFilterNode(context, { type, frequency, Q })).connect(loud).connect(new StereoPannerNode(context, { pan })).connect(to);
    source.start(0, between(0, 7));
    const swells = waves.map((speed) => {
      const swell = new OscillatorNode(context, { frequency: speed });
      swell.connect(new GainNode(context, { gain: (level * 0.75) / waves.length })).connect(loud.gain);
      swell.start();
      return swell;
    });
    return [source, ...swells];
  }

  /** Swells for `rise` seconds and dies away in `fall`. It starts and ends at zero, so it never clicks. */
  function burst(source: AudioScheduledSourceNode, at: number, loud: number, rise: number, fall: number, ...through: AudioNode[]) {
    const shape = new GainNode(context, { gain: 0 });
    shape.gain.setValueAtTime(0, at);
    shape.gain.linearRampToValueAtTime(loud, at + rise);
    shape.gain.exponentialRampToValueAtTime(loud / 500, at + rise + fall);
    shape.gain.linearRampToValueAtTime(0, at + rise + fall + 0.01);
    [shape, ...through, output].reduce((from: AudioNode, to) => from.connect(to), source);
    source.start(at);
    source.stop(at + rise + fall + 0.02);
    source.onended = () => [source, shape, ...through].forEach((node) => node.disconnect());
  }
  const hiss = () => new AudioBufferSourceNode(context, { buffer: noise, playbackRate: between(0.8, 1.2) });
  const filter = (type: BiquadFilterType, frequency: number, Q: number) => new BiquadFilterNode(context, { type, frequency, Q });

  const shore = new GainNode(context, { gain: 0 });
  shore.connect(output);
  const endless = [
    ...breath('bandpass', 420, 0.5, WIND, [0.07, 0.113], -0.2),
    ...breath('bandpass', 3400, 0.6, LEAVES, [0.09, 0.17], 0.3),
    ...breath('bandpass', 850, 0.7, WATER, [0.19, 0.31], 0.1, shore),
  ];

  return {
    /** From 0, far inland, to 1, over the water. */
    water(near: number) {
      shore.gain.setTargetAtTime(near, context.currentTime, 0.6);
    },
    /** A few short whistles from somewhere in the trees. */
    bird(at: number) {
      const pan = between(-0.7, 0.7);
      const home = between(2300, 3300);
      const loud = BIRD * between(0.5, 1);
      const notes = Math.floor(between(2, 5));
      for (let i = 0; i < notes; i++) {
        const length = between(0.07, 0.14);
        const pitch = home * between(0.92, 1.1);
        const whistle = new OscillatorNode(context, { frequency: pitch });
        whistle.frequency.setValueAtTime(pitch, at);
        whistle.frequency.exponentialRampToValueAtTime(pitch * between(0.82, 1.16), at + length);
        burst(whistle, at, loud, 0.02, length, new StereoPannerNode(context, { pan }));
        at += length + between(0.05, 0.13);
      }
    },
    /** One foot comes down. `side` is -1 for the left one and 1 for the right one; `loud` goes up to 1. */
    step(ground: Ground, side: number, loud: number) {
      const at = context.currentTime;
      // No two steps are the same.
      const level = STEP[ground] * loud * between(0.7, 1);
      const pan = () => new StereoPannerNode(context, { pan: side * 0.12 });
      if (ground === 'wood') {
        const pitch = between(165, 195) * (side < 0 ? 1 : 1.07);
        const board = new OscillatorNode(context, { type: 'triangle', frequency: pitch });
        burst(board, at, level * 0.7, 0.004, 0.09, pan());
        burst(hiss(), at, level * 2, 0.003, 0.05, filter('bandpass', between(700, 880), 1.2), pan());
      } else {
        burst(hiss(), at, level, 0.012, 0.075, filter('bandpass', between(900, 1300), 0.7), pan());
      }
    },
    end: () => endless.forEach((source) => source.stop()),
  };
}
