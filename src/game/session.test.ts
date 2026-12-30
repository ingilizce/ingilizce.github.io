import { expect, test } from 'vitest';
import { fixture, seeded } from './fixture';
import { matches } from './judge';
import { emptyProgress } from './progress';
import { planMeeting, scheduleReturn } from './session';
import type { PhraseProgress, Progress, Round } from './types';

const DAY = 86_400_000;
const NOW = 1000 * DAY;
const SEEDS = Array.from({ length: 200 }, (_, i) => i);

const at = (box: number, daysAgo: number): PhraseProgress => ({ box, seen: 5, missed: 1, lastSeen: NOW - daysAgo * DAY });
const withPhrases = (phrases: Progress['phrases']): Progress => ({ ...emptyProgress(), phrases });
const idsIn = (rounds: Round[]) => [...new Set(rounds.map((r) => r.phraseId!))].sort();
const kindsOf = (rounds: Round[], id: string) => rounds.filter((r) => r.phraseId === id).map((r) => r.kind);

test('a first meeting: four phrases from the top of the file, easy to hard, never twice in a row', () => {
  for (const seed of SEEDS) {
    const rounds = planMeeting(fixture, emptyProgress(), NOW, seeded(seed));
    expect(idsIn(rounds)).toEqual(['phrase-0', 'phrase-1', 'phrase-2', 'phrase-3']);
    for (const id of idsIn(rounds)) expect(kindsOf(rounds, id)).toEqual(['decode', 'build', 'reply']);
    rounds.slice(1).forEach((r, i) => expect(r.phraseId).not.toBe(rounds[i].phraseId));
  }
});

test('at most two due phrases while there are new ones, missed first; later the weakest', () => {
  const rest = { 'phrase-0': at(2, 9), 'phrase-1': at(1, 0), 'phrase-2': at(0, 0), 'phrase-3': at(1, 4) };
  const mixed = planMeeting(fixture, withPhrases(rest), NOW, seeded(1));
  expect(idsIn(mixed)).toEqual(['phrase-2', 'phrase-3', 'phrase-4', 'phrase-5']);

  const allSeen = Object.fromEntries(fixture.phrases.map((p, i) => [p.id, at(i < 6 ? 2 : 1, 0)]));
  const weakest = planMeeting(fixture, withPhrases(allSeen), NOW, seeded(1));
  expect(idsIn(weakest)).toEqual(['phrase-6', 'phrase-7', 'phrase-8', 'phrase-9']);
});

test('nothing new or due: the phrases of the last meeting wait, however often they were missed', () => {
  const rested = Object.fromEntries(
    fixture.phrases.map((p, i) => [p.id, { box: 1, seen: i < 4 ? 6 : 3, missed: i < 4 ? 2 : 0, lastSeen: NOW }]),
  );
  const again = planMeeting(fixture, withPhrases(rested), NOW, seeded(1));
  expect(idsIn(again)).toEqual(['phrase-4', 'phrase-5', 'phrase-6', 'phrase-7']);
});

test('known phrases skip the easier kinds and the meeting keeps its length', () => {
  const known = withPhrases({ 'phrase-0': at(3, 30), 'phrase-1': at(5, 60) });
  const rounds = planMeeting(fixture, known, NOW, seeded(1));
  expect(kindsOf(rounds, 'phrase-0')).toEqual(['recall', 'reply']);
  expect(kindsOf(rounds, 'phrase-1')).toEqual(['recall']);
  expect(rounds.length).toBeGreaterThanOrEqual(10);
  expect(rounds.length).toBeLessThanOrEqual(12);
});

test('when everything is known, about half of a meeting is typed and the rest is chosen', () => {
  const known = withPhrases(Object.fromEntries(fixture.phrases.map((p) => [p.id, at(5, 60)])));
  const kinds = planMeeting(fixture, known, NOW, seeded(1)).map((r) => r.kind);
  expect(kinds.toSorted()).toEqual([...Array(5).fill('recall'), ...Array(5).fill('reply')]);
});

test('cues do not repeat, tiles never start solved, options move around', () => {
  const places = new Set<number>();
  for (const seed of SEEDS) {
    const rounds = planMeeting(fixture, emptyProgress(), NOW, seeded(seed));
    const lines = rounds.filter((r) => r.kind !== 'decode').map((r) => r.line.en);
    expect(new Set(lines).size).toBe(lines.length);
    for (const round of rounds) {
      const phrase = fixture.phrases.find((p) => p.id === round.phraseId)!;
      if (round.kind === 'build') {
        const real = round.tiles.filter((t) => !phrase.decoys.includes(t.text));
        expect(real).toHaveLength(phrase.chunks.length);
        expect(matches(real.map((t) => t.text).join(' '), phrase.text)).toBe(false);
      } else if ('options' in round) {
        expect(round.options.filter((o) => o.correct)).toHaveLength(1);
        places.add(round.options.findIndex((o) => o.correct));
        if (round.kind === 'decode') expect(round.line.en).toBe(phrase.text);
      }
    }
  }
  expect(places.size).toBe(3);
});

test('a missed phrase returns once, as another kind', () => {
  const random = seeded(7);
  const plan = planMeeting(fixture, emptyProgress(), NOW, random);

  const early = plan.findIndex((r) => r.kind === 'decode');
  const marked = scheduleReturn(plan, early, fixture, random);
  expect(marked).toHaveLength(plan.length);
  expect(marked.filter((r) => r.isReturn).map((r) => [r.phraseId, r.kind])).toEqual([[plan[early].phraseId, 'build']]);

  const late = plan.findIndex((r) => r.kind === 'reply');
  const added = scheduleReturn(plan, late, fixture, random);
  expect(added).toHaveLength(plan.length + 1);
  const back = added.findIndex((r) => r.isReturn);
  expect(back).toBeGreaterThan(late);
  expect(added[back]).toMatchObject({ phraseId: plan[late].phraseId, kind: 'build' });
  expect(plan.map((r) => r.line.en)).not.toContain(added[back].line.en);
  expect(scheduleReturn(added, back, fixture, random)).toBe(added);
});

test('a phrase forgotten while typing comes back in pieces', () => {
  const known = withPhrases(Object.fromEntries(fixture.phrases.map((p) => [p.id, at(5, 60)])));
  const plan = planMeeting(fixture, known, NOW, seeded(3));
  const index = plan.findIndex((r) => r.kind === 'recall');
  const back = scheduleReturn(plan, index, fixture, seeded(3)).find((r) => r.isReturn);
  expect(back).toMatchObject({ phraseId: plan[index].phraseId, kind: 'build' });
});
