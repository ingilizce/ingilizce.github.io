import { describe, expect, it } from 'vitest';
import { glide, glideTo } from './live';

const after = (rate: number, seconds: number) => {
  const g = glide();
  for (let i = 0; i < rate * seconds; i++) glideTo(g, 1, 0.4, { still: false, delta: 1 / rate });
  return g.at;
};

describe('glideTo', () => {
  it('is the same at any frame rate', () => {
    expect(after(20, 0.3)).toBeCloseTo(after(120, 0.3), 6);
  });

  it('starts gently, arrives and never goes past', () => {
    const g = glide();
    let before = 0;
    const steps = Array.from({ length: 180 }, () => {
      const at = glideTo(g, 1, 0.4, { still: false, delta: 1 / 60 });
      const step = at - before;
      before = at;
      return step;
    });
    expect(steps[0]).toBeLessThan(Math.max(...steps) / 2);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(g.at).toBeCloseTo(1, 4);
    expect(g.at).toBeLessThanOrEqual(1);
  });

  it('is there at once for visitors who prefer no movement', () => {
    expect(glideTo(glide(), 1, 0.4, { still: true, delta: 1 / 60 })).toBe(1);
  });
});
