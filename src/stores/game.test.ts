import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fixture, seeded } from '../game/fixture';
import { parseProgress } from '../game/progress';
import type { PhraseRound, Round } from '../game/types';
import { useGame } from './game';

vi.mock('../game/content', () => ({
  findSituation: (id: string) => (id === fixture.id ? fixture : null),
}));

const s = () => useGame.getState();
/** The test situation has no scenes to ask in. */
const round = () => s().rounds[s().index] as PhraseRound;
let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  vi.spyOn(Math, 'random').mockImplementation(seeded(1));
  useGame.setState(useGame.getInitialState(), true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function begin() {
  s().openBriefing(fixture.id);
  s().start();
}
function build(r: Extract<Round, { kind: 'build' }>, texts: string[]) {
  for (const text of texts) s().placeTile(r.tiles.find((t) => t.text === text)!.id);
  s().say();
}
function answer(correct: boolean) {
  const r = round();
  const phrase = fixture.phrases.find((p) => p.id === r.phraseId)!;
  if (r.kind === 'build') build(r, correct ? phrase.chunks : phrase.chunks.toReversed());
  else if (r.kind === 'recall') s().recall(correct ? phrase.text : 'I like it.');
  else s().choose(r.options.find((o) => o.correct === correct)!.id);
}
/** Plays to the end; `isRight` decides each answer from its number and round. */
function play(isRight: (n: number, r: Round) => boolean) {
  begin();
  let n = 0;
  for (; s().screen === 'meeting'; n++) {
    if (n > 20) throw new Error('the meeting does not end');
    answer(isRight(n, round()));
    s().next();
  }
  return n;
}
const moodSum = () => Object.values(s().moods).reduce((a: number, b) => a + b, 0);

test('actions in a wrong state do nothing', () => {
  const start = s();
  s().start();
  s().choose('x');
  s().placeTile('x');
  s().say();
  s().recall('x');
  s().hint('');
  s().giveUp();
  s().next();
  s().repeat();
  s().openBriefing('unknown');
  expect(s()).toEqual(start);

  begin();
  s().next();
  s().openBriefing(fixture.id);
  expect(s()).toMatchObject({ screen: 'meeting', index: 0 });
  answer(true);
  const answered = s();
  answer(false);
  expect(s()).toEqual(answered);
});

test('the speaker starts, you answer with the phrase, repeat says it again', () => {
  begin();
  expect(s().utterance).toMatchObject({ text: round().line.en, voice: round().speaker });
  while (round().kind === 'decode') {
    answer(true);
    expect(s().utterance?.voice).toBe(round().speaker);
    s().next();
  }
  answer(false);
  const said = s().utterance!;
  expect(said).toMatchObject({ voice: 'you', text: fixture.phrases.find((p) => p.id === round().phraseId)!.text });
  s().repeat();
  expect(s().utterance).toMatchObject({ text: said.text, voice: 'you' });
  expect(s().utterance!.id).not.toBe(said.id);
});

test('only the person you answer changes mood', () => {
  play((_, r) => {
    const { moods } = s();
    const right = r.kind !== 'build';
    answer(right);
    const change = r.kind === 'decode' ? 0 : right ? 1 : -1;
    expect(s().moods).toEqual({ ...moods, [r.speaker]: Math.max(-2, Math.min(2, moods[r.speaker] + change)) });
    return right;
  });
});

test('tiles can be placed, moved and removed', () => {
  begin();
  while (round().kind !== 'build') {
    answer(true);
    s().next();
  }
  const [a, b, c] = (round() as Extract<Round, { kind: 'build' }>).tiles.map((t) => t.id);
  s().say();
  expect(s().feedback).toBeNull();
  s().placeTile(a);
  s().placeTile(b);
  s().placeTile(c, 0);
  expect(s().built).toEqual([c, a, b]);
  s().placeTile(c, 1);
  expect(s().built).toEqual([a, c, b]);
  s().removeTile(a);
  expect(s().built).toEqual([c, b]);
});

test('a wrong sentence is explained: known mistake, extra piece, missing piece, order', () => {
  const texts = (r: Round) => fixture.phrases.find((p) => p.id === r.phraseId)!.chunks;
  const changes: ((chunks: string[]) => string[])[] = [
    (c) => [...c, 'am'],
    (c) => ['am', ...c],
    (c) => c.slice(1),
    (c) => c.toReversed(),
  ];
  const whys = changes.map((change) => {
    s().openMap();
    begin();
    while (round().kind !== 'build') {
      answer(true);
      s().next();
    }
    build(round() as Extract<Round, { kind: 'build' }>, change(texts(round())));
    expect(s().feedback?.correct).toBe(false);
    expect(s().feedback?.reaction?.line.tr).toBeTruthy();
    return s().feedback!.why.en;
  });
  expect(whys[0]).toBe('Extra am');
  expect(whys[1]).toContain('“am”');
  expect(new Set(whys).size).toBe(4);
});

test('endings: perfect is great, one slip is still fine, all wrong is bad', () => {
  for (let seed = 0; seed < 100; seed++) {
    vi.mocked(Math.random).mockImplementation(seeded(seed));
    play(() => true);
    expect(s().ending).toBe('great');
    expect(s().missed).toEqual([]);

    s().resetProgress();
    play((n) => n !== seed % 12);
    expect(s().ending).not.toBe('bad');
    expect(s().missed).toHaveLength(1);

    s().resetProgress();
    play(() => false);
    expect(s().ending).toBe('bad');
    expect(moodSum()).toBeLessThan(0);
    s().resetProgress();
  }
});

test('a week of daily play: every phrase is met, each day differs, a missed phrase is back the next day', () => {
  const start = Date.now();
  const clock = vi.spyOn(Date, 'now');
  let yesterday: string[] = [];
  let missed: string[] = [];
  for (let day = 0; day < 7; day++) {
    clock.mockReturnValue(start + day * 22 * 3_600_000);
    const hadNew = fixture.phrases.some((p) => !s().progress.phrases[p.id]);
    play((n) => n !== 0);
    const today = [...new Set(s().rounds.map((r) => r.phraseId!))];
    expect(today).toEqual(expect.arrayContaining(missed));
    if (hadNew) expect(today.filter((id) => yesterday.includes(id)).length).toBeLessThanOrEqual(2);
    yesterday = today;
    missed = s().missed;
  }
  expect(Object.keys(s().progress.phrases)).toHaveLength(fixture.phrases.length);
});

test('any mix of answers finishes, over many meetings with growing progress', () => {
  const random = seeded(99);
  for (let game = 0; game < 300; game++) {
    const skill = random();
    const length = play(() => random() < skill);
    expect(length).toBeGreaterThanOrEqual(10);
    expect(length).toBeLessThanOrEqual(16);
    expect(s().ending).not.toBeNull();
  }
  expect(s().progress.situations[fixture.id].played).toBe(300);
});

test('every answer is saved at once; hydrate, import and reset work', () => {
  begin();
  answer(false);
  const id = round().phraseId;
  expect(parseProgress([...stored.values()][0])?.phrases[id]).toMatchObject({ seen: 1, missed: 1 });

  const saved = s().exportProgress();
  useGame.setState(useGame.getInitialState(), true);
  expect(s().progress.phrases).toEqual({});
  s().hydrate();
  expect(s().exportProgress()).toBe(saved);

  expect(s().importProgress('{"version":1}')).toBe(false);
  expect(s().exportProgress()).toBe(saved);
  s().resetProgress();
  expect(s().progress.phrases).toEqual({});
  expect(s().importProgress(saved)).toBe(true);
  expect(s().progress.phrases[id].missed).toBe(1);
});
