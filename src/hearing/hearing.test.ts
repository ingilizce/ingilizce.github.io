import { readFileSync, statSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { findSituation, roadmap } from '../game/content';
import { roomsFor } from '../game/room';
import { findStory } from '../game/story';
import { createEar } from './ear';
import data from './lines.json';
import { likelihood, pick } from './pick';
import { createSilence } from './silence';

test('every answer of a reply or room round can be heard', () => {
  const situations = roadmap.tracks.flatMap((t) => t.stops).flatMap((s) => (s.situation ? [findSituation(s.situation)!] : []));
  const answers = situations.flatMap((s) => s.phrases.flatMap((p) => [p.text, ...p.traps.map((trap) => trap.text)]));
  answers.push(...situations.flatMap((s) => roomsFor(s.id).flatMap((set) => Object.values(set.versions).map((one) => one.say))));
  answers.push(...situations.flatMap((s) => findStory(s.id)?.turns ?? []).flatMap((turn) => turn.options.flatMap((o) => ('phrase' in o ? [] : ['say' in o ? o.say : o.text]))));
  expect(Object.keys(data).sort(), 'run: uv run assets/voice/build_hearing.py').toEqual([...new Set(answers)].sort());
});

test('the progress of the download knows the size of the models', () => {
  const size = ['encoder', 'decoder'].reduce((sum, part) => sum + statSync(`src/hearing/${part}.onnx`).size, 0);
  const written = /const SIZE = ([\d_]+)/.exec(readFileSync('src/hearing/worker.ts', 'utf8'))![1];
  expect(Number(written.replaceAll('_', ''))).toBe(size);
});

test('the likelihood adds up the chance of each token and of the end', () => {
  // Three tokens in the vocabulary, two steps: token 0, then the end (2).
  const logits = Float32Array.from([Math.log(2), 0, 0, 0, 0, Math.log(8)]);
  expect(likelihood(logits, [0])).toBeCloseTo(Math.log(0.5) + Math.log(0.8), 5);
});

test('an answer counts only when it fits and is clearly ahead', () => {
  const known = [
    { tokens: [5, 6, 7], silent: -20 },
    { tokens: [5, 8, 9], silent: -20 },
  ];
  expect(pick(known, [-4, -12])).toBe(0);
  expect(pick(known, [-12, -4])).toBe(1);
  expect(pick(known, [-4, -5])).toBeNull();
  expect(pick(known, [-18, -30])).toBeNull();
  expect(pick([], [])).toBeNull();
});

test('a long pause after speech is the end; silence, a cough and a short pause are not', () => {
  const run = (parts: [level: number, seconds: number][]) => {
    const hasEnded = createSilence();
    let now = 100;
    for (const [level, seconds] of parts) {
      for (const end = now + seconds; now < end; now += 1 / 60) if (hasEnded(level, now)) return true;
    }
    return false;
  };
  expect(run([[0.002, 1], [0.1, 1], [0.002, 2]])).toBe(true);
  expect(run([[0.02, 1], [0.1, 1], [0.02, 2]])).toBe(true);
  expect(run([[0.002, 10]])).toBe(false);
  expect(run([[0.002, 1], [0.1, 0.1], [0.002, 3]])).toBe(false);
  expect(run([[0.002, 1], [0.1, 1], [0.002, 1], [0.1, 1]])).toBe(false);
});

test('questions are answered in order, and a failure frees everybody who waits', async () => {
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null } as any;
  const progress = vi.fn();
  const ear = createEar(worker, progress);
  const ask = () => ear.which(new Float32Array(1), ['a', 'b']);
  const [first, second, third] = [ask(), ask(), ask()];
  const send = (data: unknown) => worker.onmessage({ data });
  send({ progress: 0.5 });
  send({ ready: true });
  expect(progress.mock.calls).toEqual([[0.5], [1]]);
  send({ said: 1 });
  send({ said: null });
  await expect(first).resolves.toBe(1);
  await expect(second).resolves.toBeNull();
  send({ failed: true });
  await expect(third).rejects.toThrow();
  await expect(ask()).rejects.toThrow();
  expect(worker.terminate).toHaveBeenCalled();
});
