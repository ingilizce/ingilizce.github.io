/** How an animal on two legs walks and runs. Plain numbers in, plain numbers out; a phase of 1 is one step with each foot. */

const { sin, cos, PI } = Math;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => clamp01(t) ** 2 * (3 - 2 * clamp01(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (phase: number) => phase - Math.floor(phase);

export type Gait = {
  /** 0 walk, 1 run. */
  run: number;
  /** Metres for both feet. */
  stride: number;
  /** Share of the time a foot is on the ground. Below a half, both are in the air in between. */
  duty: number;
};

/** Faster means longer steps, not only quicker ones. */
export function gaitAt(speed: number): Gait {
  const run = smooth((speed - 0.7) / 1.3);
  return { run, stride: 0.3 + 0.33 * speed, duty: mix(0.62, 0.3, run) };
}

/** Where the ankle is, from the middle of the body and the ground. On the ground a foot stays where it is while the body passes over it. */
export function footAt(phase: number, { run, stride, duty }: Gait, ball: { y: number; z: number }, ankle: number) {
  const p = wrap(phase);
  const travel = stride * duty;
  const front = travel * 0.46;
  const push = mix(0.65, 0.85, run);
  const strike = mix(-0.28, -0.08, run);
  let z: number;
  let pitch: number;
  let lift = 0;
  let toes: number;
  if (p < duty) {
    const t = p / duty;
    z = front - travel * t;
    // Heel first, then flat, then off over the toes.
    pitch = strike * (1 - smooth(t / 0.22)) + push * smooth((t - 0.5) / 0.5) ** 1.3;
    toes = -Math.max(0, pitch);
  } else {
    const t = (p - duty) / (1 - duty);
    // Leaves and lands at the speed of the ground, so nothing jerks.
    const pull = (-travel / duty) * (1 - duty);
    z = mix(front - travel, front, t * t * (3 - 2 * t)) + pull * t * (1 - t) * (1 - 2 * t);
    lift = mix(0.05, 0.125, run) * sin(PI * t ** 0.8) ** 1.25;
    pitch = mix(push, strike, smooth((t - 0.12) / 0.75)) + mix(0.1, 0.4, run) * sin(PI * clamp01(t / 0.6));
    toes = mix(-push, -0.12, smooth(t / 0.4)) * (1 - smooth((t - 0.75) / 0.25));
  }
  // Heel up: the foot turns over its ball. Toes up: over its heel.
  const down = Math.max(0, pitch);
  const y = ankle + ball.y * (1 - cos(down)) + ball.z * sin(down) + Math.max(0, -pitch) * 0.04 + lift;
  return { y, z: z + ball.z * (1 - cos(down)) - ball.y * sin(down), pitch, toes };
}

/** Hips: `up` in metres, `sway` to the left, `yaw` and `roll` in radians. */
export function bodyAt(phase: number, { run, duty }: Gait) {
  const left = 2 * PI * (phase - duty / 2);
  // A walk is highest over the standing leg; a run is lowest there and flies in between.
  return {
    up: mix(0.008, -0.03, run) * cos(2 * left) - mix(0.007, 0.012, run),
    sway: mix(0.02, 0.01, run) * cos(left),
    yaw: -mix(0.1, 0.17, run) * cos(2 * PI * phase),
    roll: mix(0.05, 0.035, run) * cos(left),
  };
}

/** An arm that swings forward at phase 0, in radians from hanging down; the forearm follows a little late. */
export function armAt(phase: number, { run }: Gait) {
  return {
    upper: mix(0.02, -0.2, run) + mix(0.34, 0.75, run) * cos(2 * PI * phase),
    bend: mix(0.42, 1.45, run) + mix(0.16, 0.3, run) * cos(2 * PI * (phase - 0.08)),
  };
}

export type Spring = { at: number; speed: number };
export const spring = (): Spring => ({ at: 0, speed: 0 });

/** Pulls a loose part towards a goal; it arrives late and swings past. The same at any frame rate. */
export function swing(s: Spring, goal: number, stiffness: number, damping: number, delta: number) {
  const parts = Math.max(1, Math.ceil(delta * 240));
  const dt = delta / parts;
  for (let i = 0; i < parts; i++) {
    s.speed += ((goal - s.at) * stiffness - s.speed * damping) * dt;
    s.at += s.speed * dt;
  }
  return s.at;
}
