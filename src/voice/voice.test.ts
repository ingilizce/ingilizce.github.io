import { expect, test, vi } from 'vitest';
import folk from '../content/forest-folk.json';
import puzzled from '../content/puzzled.json';
import { findSituation, roadmap } from '../game/content';
import { emptyProgress } from '../game/progress';
import { planMeeting } from '../game/session';
import type { GameState } from '../game/types';
import { heardAt, levelAt } from '../stores/voice';
import { createKitten } from './kitten';
import data from './lines.json';
import { even, levelsOf, raise, tokensOf, trim, type Clip } from './sound';
import { helloLines, upcoming } from './upcoming';

const situations = roadmap.tracks.flatMap((t) => t.stops).flatMap((stop) => (stop.situation ? [findSituation(stop.situation)!] : []));
const REBUILD = 'run: uv run assets/voice/build_voice.py';

test('everything that can be said has a pronunciation and a voice', () => {
  const spoken = [
    ...puzzled.map((line) => line.en),
    ...folk.flatMap((one) => one.lines.map((line) => line.en)),
    ...situations.flatMap((s) =>
      s.phrases.flatMap((p) => [
        p.text,
        ...p.cues.flatMap((cue) => [cue.line.en, cue.reaction.en]),
        ...p.traps.map((trap) => trap.reaction.en),
      ]),
    ),
  ];
  expect(Object.keys(data.lines).sort(), REBUILD).toEqual([...new Set(spoken)].sort());
  for (const phonemes of Object.values(data.lines)) {
    for (const symbol of phonemes) expect(data.vocab).toHaveProperty([symbol]);
    expect(tokensOf(phonemes, data.vocab).length).toBeLessThanOrEqual(data.rows);
  }
  const voices = [data.you, ...folk.map((one) => one.voice), ...situations.flatMap((s) => s.cast.map((c) => c.voice))].map((voice) => voice.name);
  for (const voice of voices) expect(data.voices, REBUILD).toContain(voice);
});

test('whatever a round can lead to is prepared', () => {
  const [situation] = situations;
  const rounds = planMeeting(situation, emptyProgress(), 0, () => 0.5);
  rounds.forEach((round, index) => {
    const state = { screen: 'meeting', situation, rounds, index, feedback: null } as unknown as GameState;
    const lines = upcoming(state);
    const texts = lines.map((line) => line.text);
    for (const { text } of lines) expect(data.lines).toHaveProperty([text]);
    if (round.kind === 'reply') for (const option of round.options) expect(texts).toContain(option.reaction!.en);
    if (round.kind === 'build') expect(texts).toContain(round.reaction.en);
    if (rounds[index + 1]) expect(texts.at(-1)).toBe(rounds[index + 1].line.en);
  });
});

test('sound is cut, evened out and measured', () => {
  const wave = Float32Array.from({ length: 24000 }, (_, i) => (i < 18000 ? 0.02 * Math.sin(i / 10) : 0));
  const audio = even(trim(wave, BigInt64Array.from([10n, 20n, 10n])));
  expect(audio.length).toBe(24000 - 9 * 600);
  expect(audio[0]).toBe(0);
  expect(Math.max(...audio)).toBeGreaterThan(0.1);
  const levels = levelsOf(audio);
  expect(levels[10]).toBeGreaterThan(0.9);
  expect(levels.at(-1)).toBe(0);
  const heard = { voice: 'maya', from: 5, to: 6, levels };
  expect(heardAt(heard, 4.9)).toBeNull();
  expect(levelAt(heard, 5.2)).toBe(levels[12]);
  expect(levelAt(heard, 6)).toBe(0);
});

test('a higher voice is a shorter sound', () => {
  const audio = Float32Array.from([0, 1, 2, 3, 4, 5, 6]);
  expect([...raise(audio, 1.5)]).toEqual([0, 1.5, 3, 4.5]);
  expect(raise(audio, 1)).toBe(audio);
});

function setup() {
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null } as any;
  const kitten = createKitten(worker);
  const asked = () => worker.postMessage.mock.calls.map(([order]: any) => order.text);
  return { worker, kitten, asked, answer: (data: unknown) => worker.onmessage({ data }) };
}
const line = (text: string) => ({ text, voice: { name: 'edith' as const, pitch: 1 } });
const clip = {} as Clip;

test('lines are made one at a time, and a new list replaces the old one', async () => {
  const { kitten, asked, answer } = setup();
  kitten.prepare([line('a'), line('b')]);
  expect(asked()).toEqual([]);
  answer({ ready: true });
  await expect(kitten.works).resolves.toBe(true);
  expect(asked()).toEqual(['a']);
  kitten.prepare([line('c'), line('a'), line('c')]);
  const c = kitten.clip(line('c'));
  answer({ clip });
  answer({ clip });
  expect(asked()).toEqual(['a', 'c']);
  await expect(c).resolves.toBe(clip);
  await expect(kitten.clip(line('a'))).resolves.toBe(clip);
});

test('a failure frees everybody who waits', async () => {
  const { kitten, worker, answer } = setup();
  kitten.prepare(helloLines(folk[0] as Parameters<typeof helloLines>[0]));
  const waiting = kitten.clip(line('a'));
  answer({ failed: true });
  await expect(waiting).resolves.toBeNull();
  await expect(kitten.works).resolves.toBe(false);
  await expect(kitten.clip(line('b'))).resolves.toBeNull();
  expect(kitten.isReady()).toBe(false);
  expect(worker.terminate).toHaveBeenCalled();
});
