import { describe, expect, it, test } from 'vitest';
import roomJson from '../content/scenes/read-the-room.json';
import repairJson from '../content/scenes/repair.json';
import { findSituation } from './content';
import { seeded } from './fixture';
import { address, MAX_NAME } from './name';
import { emptyProgress, recordAnswer } from './progress';
import { lastAnswer, offerRepair, partsOf, slipOf } from './repair';
import { fitOf, listeningOf, makeRoom, mixRooms, provesPhrase, roomsFor } from './room';
import { repairSchema, roomSchema, type Slip } from './roomSchema';
import type { Situation } from './schema';
import { planMeeting, scheduleReturn } from './session';
import type { Progress, RoomRound, Round } from './types';

const { people, sets } = roomSchema.parse(roomJson);
const repairs = repairSchema.parse(repairJson).sets;
const situations = ['meeting-disagree', 'greetings', 'small-talk'].map((id) => findSituation(id)!);
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);
const SEEDS = Array.from({ length: 150 }, (_, i) => i);
const roomIn = (rounds: Round[]) => rounds.filter((r) => r.kind === 'room');

describe('content of the rooms', () => {
  it('knows everybody at the table, who wants something else each', () => {
    expect(people.map((one) => one.id).sort()).toEqual(situations[0].cast.map((c) => c.id).sort());
    expectUnique(people.map((one) => one.tone));
  });

  it.each(situations)('has enough for $id: every listener, and now and then the moment decides', ({ id }) => {
    const mine = roomsFor(id);
    expect(mine.length).toBeGreaterThanOrEqual(4);
    expect(new Set(mine.map((set) => set.listener)).size).toBe(3);
    expect(mine.filter((set) => set.stakes)).toHaveLength(1);
    expectUnique(mine.map((set) => set.phraseId));
  });

  it.each(sets)('$id', (set) => {
    const phrase = findSituation(set.situation)!.phrases.find((p) => p.id === set.phraseId)!;
    expect(set.versions[phrase.tone].say).toBe(phrase.text);
    const usual = people.find((one) => one.id === set.listener)!.tone;
    expect(set.best === usual).toBe(!set.stakes);

    const cues = findSituation(set.situation)!.phrases.flatMap((p) => p.cues.map((cue) => cue.line.en));
    expect(cues).not.toContain(set.line.say.en);
    const versions = Object.values(set.versions);
    expectUnique(versions.map((one) => one.say));
    expectUnique(versions.map((one) => one.reaction.say.en));
    for (const text of Object.values(set.line.say)) expect(lengthOf(text)).toBeLessThanOrEqual(90);
    for (const { say, reaction, why } of versions) {
      expect(say.length).toBeLessThanOrEqual(80);
      for (const text of Object.values(reaction.say)) expect(lengthOf(text)).toBeLessThanOrEqual(70);
      expect(`${why.en} ${why.tr}`).not.toMatch(/\bwrong\b|incorrect|yanlış/i);
    }
  });

  it('has unique ids', () => expectUnique([...sets, ...repairs].map((set) => set.id)));
});

describe('content of the repairs', () => {
  it('has two of each kind, so that nothing repeats in a meeting', () => {
    const slips: Slip[] = ['blunt', 'weak', 'unclear', 'beside'];
    for (const slip of slips) expect(repairs.filter((set) => set.slip === slip)).toHaveLength(2);
    expectUnique(repairs.flatMap(({ good, sorry, defend }) => [good.say, sorry.say, defend.say]));
    expectUnique(repairs.flatMap(({ sorry, defend }) => [sorry.reaction.say.en, defend.reaction.say.en]));
  });

  it.each(repairs)('$id fits, and everybody has something to say', ({ good, sorry, defend }) => {
    expect(Object.keys(good.reactions).sort()).toEqual(people.map((one) => one.id).sort());
    for (const { say } of [good, sorry, defend]) expect(say.length).toBeLessThanOrEqual(80);
    for (const { say } of [sorry.reaction, defend.reaction, ...Object.values(good.reactions)]) {
      for (const text of [say.en, say.tr]) expect(lengthOf(text)).toBeLessThanOrEqual(70);
    }
  });
});

const NOW = 1_000 * 86_400_000;
const withBoxes = (situation: Situation, boxOf: (i: number) => number | null): Progress => ({
  ...emptyProgress(),
  phrases: Object.fromEntries(
    situation.phrases.flatMap((p, i) => {
      const box = boxOf(i);
      return box === null ? [] : [[p.id, { box, seen: 4, missed: 1, lastSeen: 0 }]];
    }),
  ),
});

describe.each(situations)('mixing rooms into $id', (situation) => {
  const levels: [string, (random: () => number) => (i: number) => number | null][] = [
    ['new', () => () => null],
    ['known by heart', () => () => 5],
    ['half known', (random) => () => (random() < 0.5 ? null : Math.floor(random() * 6))],
  ];
  it.each(levels)('two rooms, no round more, nothing next to itself: %s', (_, boxes) => {
    for (const seed of SEEDS) {
      const random = seeded(seed);
      const plan = planMeeting(situation, withBoxes(situation, boxes(random)), NOW, random);
      const before = structuredClone(plan);
      const rounds = mixRooms(plan, roomsFor(situation.id), random);
      expect(plan).toEqual(before);
      expect(rounds).toHaveLength(plan.length);
      const rooms = roomIn(rounds);
      expect(rooms).toHaveLength(2);
      expect(rooms.filter((r) => r.stakes).length).toBeLessThanOrEqual(1);
      expectUnique(rounds.map((r) => r.id));
      rounds.slice(1).forEach((r, i) => expect(r.phraseId).not.toBe(rounds[i].phraseId));
      // Every phrase of the plan is still practised.
      for (const { phraseId } of plan) expect(rounds.map((r) => r.phraseId)).toContain(phraseId);
      // Whoever answers everything well still gets the best ending.
      const moods: Record<string, number> = {};
      for (const r of rounds) if (r.kind !== 'decode') moods[r.speaker] = Math.min(2, (moods[r.speaker] ?? 0) + 1);
      expect(Object.values(moods).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(4);
    }
  });

  it('starts with rooms around the phrases just learned', () => {
    for (const seed of SEEDS) {
      const random = seeded(seed);
      const plan = planMeeting(situation, emptyProgress(), NOW, random);
      for (const room of roomIn(mixRooms(plan, roomsFor(situation.id), random))) {
        expect(plan.map((r) => r.phraseId)).toContain(room.phraseId);
      }
    }
  });
});

test('without rooms the plan stays as it is', () => {
  const plan = planMeeting(situations[0], emptyProgress(), NOW, seeded(1));
  expect(mixRooms(plan, roomsFor('elsewhere'), seeded(1))).toEqual(plan);
});

test('a missed phrase comes back in a room only if it is the version that fits', () => {
  const [situation] = situations;
  const plan = planMeeting(situation, emptyProgress(), NOW, seeded(3));
  let [kept, added] = [0, 0];
  for (const set of roomsFor(situation.id)) {
    const at = plan.findIndex((r) => r.phraseId === set.phraseId && r.kind === 'reply');
    if (at < 0) continue;
    const rounds = plan.with(at, makeRoom(set, seeded(1)));
    const missed = rounds.findIndex((r) => r.phraseId === set.phraseId && r.kind === 'build');
    const back = scheduleReturn(rounds, missed, situation, seeded(1));
    const returns = back.filter((r) => r.isReturn);
    expect(returns.map((r) => r.phraseId)).toEqual([set.phraseId]);
    const isFit = set.versions[set.best].say === situation.phrases.find((p) => p.id === set.phraseId)!.text;
    expect(returns[0].kind).toBe(isFit ? 'room' : 'reply');
    expect(back).toHaveLength(rounds.length + (isFit ? 0 : 1));
    if (isFit) kept++;
    else added++;
  }
  expect(kept).toBeGreaterThan(0);
  expect(added).toBeGreaterThan(0);
});

const roomOf = (id: string): RoomRound => makeRoom(sets.find((set) => set.id === id)!, seeded(1));
const sayIn = (round: RoomRound, tone: string) => round.options.find((o) => o.tone === tone)!.text;

test('the verdict is about the listener, or about the moment', () => {
  const verdict = (id: string, tone: string, name: string) => {
    const round = roomOf(id);
    return fitOf(round, { answer: sayIn(round, tone) }, name).en;
  };
  expect(verdict('room-day-one', 'soft', 'Victor')).toBe('Too soft for Victor');
  expect(verdict('room-day-one', 'neutral', 'Victor')).toBe('Not direct enough for Victor');
  expect(verdict('room-day-one', 'firm', 'Victor')).toBe('Just right for Victor');
  expect(verdict('room-april-flowers', 'neutral', 'Maya')).toBe('Too dry for Maya');
  expect(verdict('room-skip-the-test', 'firm', 'Helen')).toBe('Too hard for Helen');
  expect(verdict('room-torn-rope', 'soft', 'Maya')).toBe('Too soft for this moment');
});

test('only the phrase itself, chosen where it fits and met before, counts as known', () => {
  const round = roomOf('room-april-flowers');
  const phrase = situations[0].phrases.find((p) => p.id === round.phraseId)!;
  const met = recordAnswer(emptyProgress(), phrase.id, true, NOW);
  expect(provesPhrase(round, phrase.text, phrase, met)).toBe(true);
  expect(provesPhrase(round, phrase.text, phrase, emptyProgress())).toBe(false);
  expect(provesPhrase(round, sayIn(round, 'firm'), phrase, met)).toBe(false);
  const other = roomOf('room-day-one');
  const soft = situations[0].phrases.find((p) => p.id === other.phraseId)!;
  expect(provesPhrase(other, soft.text, soft, recordAnswer(met, soft.id, true, NOW))).toBe(false);
});

test('there is a note for everybody, and none for strangers', () => {
  for (const { id } of situations[0].cast) expect(listeningOf(id)?.tr).toBeTruthy();
  expect(listeningOf('ada')).toBeUndefined();
});

test('the kind of slip comes from the mistake, or from the tone', () => {
  const plan = planMeeting(situations[0], emptyProgress(), NOW, seeded(1));
  const reply = plan.find((r) => r.kind === 'reply')!;
  expect(slipOf(reply, 'x', 'too-blunt')).toBe('blunt');
  expect(slipOf(reply, 'x', 'word-for-word')).toBe('unclear');
  expect(slipOf(reply, 'x', 'off-topic')).toBe('beside');
  expect(slipOf(reply, 'x', null)).toBe('unclear');
  const maya = roomOf('room-april-flowers');
  expect(slipOf(maya, sayIn(maya, 'firm'), null)).toBe('blunt');
  const victor = roomOf('room-day-one');
  expect(slipOf(victor, sayIn(victor, 'soft'), null)).toBe('weak');
});

test('a repair: one good way that says the phrase again, and never the same set twice in a row', () => {
  const slipped = { slip: 'blunt', speaker: 'maya', needed: 'The phrase.', before: 1 } as const;
  for (const seed of SEEDS) {
    const first = offerRepair({ ...slipped, offered: [] }, seeded(seed))!;
    expect(first.options.filter((o) => o.correct).map((o) => [o.kind, o.said.at(-1)])).toEqual([['good', 'The phrase.']]);
    expect(first).toMatchObject({ before: 1, chosen: null });
    const second = offerRepair({ ...slipped, offered: [first.id] }, seeded(seed))!;
    expect(second.id).not.toBe(first.id);
    expect(offerRepair({ ...slipped, offered: [first.id, second.id] }, seeded(seed))!.id).toBe(first.id);
  }
  expect(offerRepair({ ...slipped, speaker: 'ada', offered: [] }, seeded(1))).toBeNull();
});

test('what is said, in order: after a hit, a miss, a room and a repair', () => {
  const line = { en: 'Hm.', tr: 'Hm.' };
  const utterance = { text: 'The phrase.', voice: 'you', id: 1 };
  const feedback = { correct: true, answer: 'The phrase.', phraseId: 'x', why: line, reaction: { speaker: 'maya', line } };
  const before = { feedback: null, repair: null };
  const texts = (now: Parameters<typeof partsOf>[0], old: Parameters<typeof partsOf>[1] = before) => partsOf(now, old).map((p) => p.text);
  expect(texts({ utterance, feedback, repair: null })).toEqual(['The phrase.', 'Hm.']);
  const miss = { ...feedback, correct: false, answer: 'No way.' };
  expect(texts({ utterance, feedback: miss, repair: null })).toEqual(['Hm.', 'The phrase.']);
  expect(texts({ utterance: { ...utterance, text: 'No way.' }, feedback: miss, repair: null })).toEqual(['No way.', 'Hm.']);

  const repair = offerRepair({ slip: 'weak', speaker: 'maya', needed: 'The phrase.', before: 0, offered: [] }, seeded(1))!;
  const good = repair.options.find((o) => o.correct)!;
  const mended = { utterance, feedback: miss, repair: { ...repair, chosen: good } };
  expect(texts(mended, { feedback: miss, repair })).toEqual([good.said[0], 'The phrase.', good.reaction.line.en]);
  expect(lastAnswer(mended)).toBe(good);
  // Heard again: only the last line.
  expect(texts(mended, mended)).toEqual(['The phrase.']);
  expect(texts({ utterance: null, feedback: null, repair: null })).toEqual([]);
});
