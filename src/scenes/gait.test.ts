import { describe, expect, it } from 'vitest';
import { bodyAt, footAt, gaitAt, spring, swing } from './gait';

const BALL = { y: -0.014, z: 0.092 };
const ANKLE = 0.032;
const SPEEDS = [0.3, 0.75, 1.2, 1.8, 2.5];
const foot = (phase: number, speed: number) => footAt(phase, gaitAt(speed), BALL, ANKLE);
/** The ball of the foot, which carries the weight. */
const ballAt = (phase: number, speed: number) => {
  const { y, z, pitch } = foot(phase, speed);
  const down = Math.max(0, pitch);
  return { y: y + BALL.y * Math.cos(down) - BALL.z * Math.sin(down), z: z + BALL.y * Math.sin(down) + BALL.z * Math.cos(down) };
};

describe('gait', () => {
  it.each(SPEEDS)('does not slide on the ground at %s m/s', (speed) => {
    const { duty, stride } = gaitAt(speed);
    const spots = Array.from({ length: 20 }, (_, i) => (i / 20) * duty * 0.999).map((p) => ballAt(p, speed).z + p * stride);
    expect(Math.max(...spots) - Math.min(...spots)).toBeLessThan(0.001);
  });

  it.each(SPEEDS)('moves without jumps and never below the ground at %s m/s', (speed) => {
    const steps = 400;
    for (let i = 0; i < steps; i++) {
      const [a, b] = [foot(i / steps, speed), foot((i + 1) / steps, speed)];
      expect(Math.hypot(a.y - b.y, a.z - b.z)).toBeLessThan(0.02);
      expect(Math.abs(a.pitch - b.pitch)).toBeLessThan(0.08);
      expect(Math.abs(a.toes - b.toes)).toBeLessThan(0.08);
      expect(ballAt(i / steps, speed).y).toBeGreaterThan(ANKLE + BALL.y - 0.001);
    }
  });

  it('always has a foot on the ground in a walk, and flies in a run', () => {
    expect(gaitAt(0.5).duty).toBeGreaterThan(0.5);
    expect(gaitAt(2.5).duty).toBeLessThan(0.5);
    const { duty } = gaitAt(2.5);
    expect(bodyAt(duty / 2, gaitAt(2.5)).up).toBeLessThan(bodyAt(duty / 2 + 0.25, gaitAt(2.5)).up);
  });

  it('swings loose parts the same way at any frame rate, and lets them rest', () => {
    const run = (rate: number, seconds: number) => {
      const s = spring();
      for (let i = 0; i < rate * seconds; i++) swing(s, 1, 95, 8, 1 / rate);
      return s.at;
    };
    expect(run(30, 0.4)).toBeCloseTo(run(120, 0.4), 5);
    expect(run(60, 0.4)).toBeGreaterThan(1);
    expect(run(10, 4)).toBeCloseTo(1, 3);
  });
});
