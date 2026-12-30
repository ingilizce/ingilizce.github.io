/** The music as the page sees it: say how loud it should be, and it plays, ducks or stops. */
import { sharedContext, wakeContext } from '../voice/context';
import { claimSession } from '../voice/session';
import { FADE_OUT, LEVEL, PACE, type Volume } from '../voice/volume';
import { createConductor } from './conductor';
import { createSynth } from './synth';

/** Milliseconds between two looks at the clock. */
const TICK = 300;

function createMusic(context: AudioContext) {
  const level = new GainNode(context, { gain: 0 });
  level.connect(context.destination);
  const synth = createSynth(context, level);
  const conductor = createConductor(() => context.currentTime, synth.play);
  let ticking = 0;
  let stopping = 0;
  let bar = 0;

  return (volume: Volume) => {
    const now = context.currentTime;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(LEVEL[volume], now, PACE[volume]);
    clearTimeout(stopping);
    if (volume === 'off') {
      if (!ticking) return;
      level.gain.setValueAtTime(0, now + FADE_OUT);
      stopping = window.setTimeout(() => {
        clearInterval(ticking);
        ticking = 0;
        bar = conductor.bar();
        synth.stop();
        claimSession('music', false);
      }, FADE_OUT * 1000 + 50);
    } else if (!ticking) {
      claimSession('music', true);
      conductor.start(bar);
      conductor.tick();
      ticking = window.setInterval(conductor.tick, TICK);
    }
  };
}

let music: ReturnType<typeof createMusic> | null = null;

/** Without Web Audio nothing happens, and the game goes on in silence. */
export function setMusic(volume: Volume) {
  if (volume === 'off' && !music) return;
  try {
    if (volume !== 'off') wakeContext();
    music ??= createMusic(sharedContext());
    music(volume);
  } catch {}
}
