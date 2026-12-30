import { expect, test, vi } from 'vitest';
import folk from '../content/forest-folk.json';
import puzzled from '../content/puzzled.json';
import { findSituation, keywords, roadmap } from '../game/content';
import { address } from '../game/name';
import { fill } from '../game/practice';
import { emptyProgress } from '../game/progress';
import { planMeeting } from '../game/session';
import type { GameState } from '../game/types';
import { heardAt, levelAt } from '../stores/voice';
import { createKitten } from './kitten';
import data from './lines.json';
import { pronounce, soundsOfName } from './pronounce';
import { even, levelsOf, tokensOf, trim, type Clip } from './sound';
import { helloLines, upcoming } from './upcoming';

const situations = roadmap.tracks.flatMap((t) => t.stops).flatMap((stop) => (stop.situation ? [findSituation(stop.situation)!] : []));
/** Every text under a `say` key, at any depth: the rule for all newer content. */
const saidIn = (value: unknown): string[] => {
  if (typeof value !== 'object' || value === null) return [];
  const here = (value as { say?: string | { en: string } }).say;
  return [...(here ? [typeof here === 'string' ? here : here.en] : []), ...Object.values(value).flatMap(saidIn)];
};
const content = Object.values(import.meta.glob<unknown>('../content/**/*.json', { eager: true, import: 'default' }));
const REBUILD = 'run: uv run assets/voice/build_voice.py';

test('everything that can be said has a pronunciation and a voice', () => {
  const spoken = [
    ...content.flatMap(saidIn),
    ...puzzled.map((line) => line.en),
    ...folk.flatMap((one) => one.lines.map((line) => line.en)),
    ...keywords.flatMap((word) => [word.example, ...word.uses.flatMap((use) => [use.line.en, fill(use, word), use.reaction.en])]),
    ...situations.flatMap((s) =>
      s.phrases.flatMap((p) => [
        p.text,
        ...p.cues.flatMap((cue) => [cue.line.en, cue.reaction.en]),
        ...p.traps.map((trap) => trap.reaction.en),
      ]),
    ),
  ];
  const all = spoken.flatMap((text) => [text, address(text, '')]);
  expect(Object.keys(data.lines).sort(), REBUILD).toEqual([...new Set(all)].sort());
  for (const text of Object.keys(data.lines)) {
    const phonemes = pronounce(data.lines, text, 'Ece')!;
    for (const symbol of phonemes) expect(data.vocab).toHaveProperty([symbol]);
    expect(tokensOf(phonemes, data.vocab).length).toBeLessThanOrEqual(data.rows);
  }
  const voices = [data.you, ...folk.map((one) => one.voice), ...situations.flatMap((s) => s.cast.map((c) => c.voice))];
  for (const voice of voices) expect(data.voices, REBUILD).toContain(voice);
});

test('a name is read as Turkish, with sounds the voices know', () => {
  expect(soundsOfName('Mehmet')).toBe('mɛhmˈɛt');
  expect(soundsOfName('Çağla')).toBe('ʧɑlˈɑ');
  expect(soundsOfName('Işıl')).toBe('ɪʃˈɪl');
  expect(soundsOfName('Ayşe Nur')).toBe('Iʃˈɛ nˈuɹ');
  expect(soundsOfName('Zeynep')).toBe('zAnˈɛp');
  expect(soundsOfName('Emma')).toBe('ɛmˈɑ');
  expect(soundsOfName('José')).toBe('ʒɔsˈɛ');
  expect(soundsOfName('Анна')).toBeNull();
  expect(soundsOfName('')).toBeNull();
  for (const symbol of soundsOfName('abcçdefgğhıijklmnoöpqrsştuüvwxyz')!) expect(data.vocab).toHaveProperty([symbol]);
});

test('a name that cannot be read is left out of the sound', () => {
  const line = 'Good morning, {name}. You\'re early.';
  expect(pronounce(data.lines, line, 'Can')).toBe(data.lines[line].replace('{name}', 'ʤˈɑn'));
  const without = data.lines["Good morning. You're early."];
  expect(pronounce(data.lines, line, 'Анна')).toBe(without);
  expect(pronounce(data.lines, line)).toBe(without);
  expect(pronounce(data.lines, 'unknown')).toBeUndefined();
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

function setup() {
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null } as any;
  const kitten = createKitten(worker);
  const asked = () => worker.postMessage.mock.calls.map(([order]: any) => order.text);
  return { worker, kitten, asked, answer: (data: unknown) => worker.onmessage({ data }) };
}
const line = (text: string) => ({ text, voice: 'grace' });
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

test('a new name needs a new clip', async () => {
  const { kitten, worker, answer } = setup();
  const hello = { text: 'Hi, {name}!', voice: 'grace' };
  answer({ ready: true });
  kitten.prepare([{ ...hello, name: 'Ece' }]);
  answer({ clip });
  kitten.prepare([{ ...hello, name: 'Ece' }, { ...hello, name: 'Can' }]);
  expect(worker.postMessage.mock.calls.map(([order]: any) => order.name)).toEqual(['Ece', 'Can']);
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
