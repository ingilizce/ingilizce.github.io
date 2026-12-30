/** The sounds of the forest as the page and the scene see them: the page says how loud, the scene says where you are and when a foot lands. */
import { sharedContext, wakeContext } from '../voice/context';
import { claimSession } from '../voice/session';
import { FADE_OUT, LEVEL, PACE, type Volume } from '../voice/volume';
import { createSounds, type Ground } from './sounds';

/** Seconds between two birds. */
const PAUSE = { min: 7, max: 22 };

let level: GainNode | null = null;
let sounds: ReturnType<typeof createSounds> | null = null;
let near = 1;
let bird: ReturnType<typeof setTimeout> | undefined;
let ending: ReturnType<typeof setTimeout> | undefined;

function waitForBird() {
  bird = setTimeout(() => {
    sounds?.bird(sharedContext().currentTime + 0.05);
    waitForBird();
  }, (PAUSE.min + (PAUSE.max - PAUSE.min) * Math.random()) * 1000);
}

/** Without Web Audio nothing happens, and the game goes on in silence. */
export function setNature(volume: Volume) {
  if (volume === 'off' && !sounds) return;
  try {
    if (volume !== 'off') wakeContext();
    const context = sharedContext();
    if (!level) {
      level = new GainNode(context, { gain: 0 });
      level.connect(context.destination);
    }
    const now = context.currentTime;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(LEVEL[volume], now, PACE[volume]);
    clearTimeout(ending);
    if (volume === 'off') {
      clearTimeout(bird);
      bird = undefined;
      level.gain.setValueAtTime(0, now + FADE_OUT);
      ending = setTimeout(() => {
        sounds?.end();
        sounds = null;
        claimSession('nature', false);
      }, FADE_OUT * 1000 + 50);
      return;
    }
    if (!sounds) {
      claimSession('nature', true);
      sounds = createSounds(context, level, Math.random);
      sounds.water(near);
    }
    if (bird === undefined) waitForBird();
  } catch {}
}

/** How near the water is, from 0 to 1. */
export function hearWater(next: number) {
  if (Math.abs(next - near) < 0.02) return;
  near = next;
  sounds?.water(near);
}

/** A bird, for when nobody knows what to say. */
export function hearBird() {
  if (sounds && sharedContext().state === 'running') sounds.bird(sharedContext().currentTime + 0.9);
}

export function hearStep(ground: Ground, side: number, loud: number) {
  // A sleeping context would keep every step, and play them all when it wakes up.
  if (sounds && sharedContext().state === 'running') sounds.step(ground, side, loud);
}
