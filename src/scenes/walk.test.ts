import { describe, expect, it } from 'vitest';
import forest from './forest.json';
import { canStep, findPath, groundAt, heightAt, isOnBoards, move, waterNear, type Point } from './walk';

const spawn = (): Point => ({ x: forest.spawn[0], z: forest.spawn[1] });
const [clearingX, clearingZ] = forest.clearing;

describe('walking', () => {
  it('starts on dry ground', () => {
    expect(heightAt(forest.spawn[0], forest.spawn[1])).toBeGreaterThan(0.2);
  });

  it('knows what is under your feet and how near the water is', () => {
    expect(isOnBoards(...(forest.spawn as [number, number]))).toBe(true);
    expect(isOnBoards(clearingX, clearingZ + 2.6)).toBe(false);
    const [hillX, hillZ] = forest.folk.badger;
    expect(waterNear(forest.spawn[0], forest.spawn[1])).toBeGreaterThan(0.8);
    expect(waterNear(hillX, hillZ)).toBeLessThan(waterNear(clearingX, clearingZ) + 0.2);
    for (const far of [0, 5, 10, 15, 20, 25]) expect(waterNear(far, far)).toBeGreaterThanOrEqual(0);
  });

  it('never enters the water or anything solid, whichever way you run', () => {
    let lowest = Infinity;
    let closest = Infinity;
    for (let turn = 0; turn < 24; turn++) {
      const at = spawn();
      const angle = (turn / 24) * 2 * Math.PI;
      for (let i = 0; i < 500; i++) {
        move(at, Math.cos(angle) * 0.1, Math.sin(angle) * 0.1);
        lowest = Math.min(lowest, heightAt(at.x, at.z));
        for (const [x, z, r] of forest.blocks) closest = Math.min(closest, Math.hypot(at.x - x, at.z - z) - r);
      }
    }
    expect(lowest).toBeGreaterThan(0);
    expect(closest).toBeGreaterThan(0);
  });

  it('does not jump over things in one slow frame', () => {
    const at = { x: clearingX, z: clearingZ + 2.6 };
    move(at, 0, -5);
    expect(Math.hypot(at.x - clearingX, at.z - clearingZ)).toBeGreaterThan(0.95);
  });

  it('crosses the bridge on its boards', () => {
    const { start, end } = forest.bridge;
    const middle = { x: (start[0] + end[0]) / 2, z: (start[1] + end[1]) / 2 };
    expect(groundAt(middle.x, middle.z)).toBeLessThan(0);
    expect(heightAt(middle.x, middle.z)).toBeGreaterThan(1.5);
    expect(canStep(middle, middle.x, middle.z + 1.2)).toBe(false);
  });
});

describe('finding the way', () => {
  const places: [string, number[], number][] = [
    ['the meeting', forest.clearing, 2.2],
    ['the badger', forest.folk.badger, 1.2],
    ['the hedgehog', forest.folk.hedgehog, 1.2],
    ['the frog', forest.folk.frog, 3],
    ['the dock', [forest.dock.x - 1, forest.dock.z + 2], 0.6],
    ['the far end of the bridge', forest.bridge.end, 0.8],
  ];
  it.each(places)('leads to %s', (_, [x, z], near) => {
    const at = spawn();
    const path = findPath(at, { x, z });
    // Walk it as the player does, not only on paper.
    for (const goal of path) {
      for (let i = 0; i < 600 && Math.hypot(goal.x - at.x, goal.z - at.z) > 0.15; i++) {
        const d = Math.hypot(goal.x - at.x, goal.z - at.z);
        const pace = Math.min(0.05, d);
        move(at, ((goal.x - at.x) / d) * pace, ((goal.z - at.z) / d) * pace);
      }
    }
    expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(near);
  });
});
