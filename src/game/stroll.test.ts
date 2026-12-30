import { describe, expect, it } from 'vitest';
import json from '../content/scenes/strolls.json';
import { findSituation, folk } from './content';
import { ERRANDS } from './errands';
import { gossip, metEvent } from './gossip';
import { MAX_NAME, address } from './name';
import { emptyProgress, recordEvent } from './progress';
import type { Bilingual } from './schema';
import { KINDS, NOT_NOW, STROLLS, byeOf, chosenIn, closenessOf, farewellOf, findStroll, goOn, isLastTurn, isYours, leaveEarly, lineOf, phraseIn, pickStroll, repliesTo, reply, setOut, stageOf, strollEvent, strolls, topicOf, wayOf, wordsOf, type Kind, type Talk } from './stroll';
import { strollsSchema } from './strollSchema';

const HOUR = 3_600_000;
const NOW = 1_000 * 24 * HOUR;
const all = strollsSchema.parse(json);
const phrases = new Map(findSituation('small-talk')!.phrases.map((phrase) => [phrase.id, phrase]));
const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectFits = ({ en, tr }: Bilingual, most: number) => {
  for (const text of [en, tr]) expect(lengthOf(text), text).toBeLessThanOrEqual(most);
};
const CALL = '{name}';

/** Every way through a walk, with what is heard on it. */
function walkAll(id: string, visit: (talk: Talk) => void) {
  const step = (talk: Talk) => {
    visit(talk);
    if (talk.step === 'parted') return;
    if (talk.step === 'asked' || talk.step === 'leaving') return KINDS.forEach((kind) => step(reply(talk, kind)));
    step(goOn(talk));
    if (talk.step === 'answered') step(leaveEarly(talk));
  };
  step(setOut(id));
}
const play = (id: string, ...kinds: Kind[]) => kinds.reduce((talk, kind) => reply(goOn(talk), kind), setOut(id));

describe('the walks in the content', () => {
  it('are one with each neighbour', () => {
    expectUnique(all.map(({ id }) => id));
    expect(all.map(({ who }) => who)).toEqual(folk.map(({ id }) => id));
  });

  it('are talked about afterwards, for better and for worse', () => {
    for (const { id } of all) {
      const news = gossip.filter(({ when }) => when.event === strollEvent(id));
      expect(news.flatMap(({ when }) => when.how).sort()).toEqual(['apart', 'close']);
    }
  });

  it('use small-talk phrases, each once', () => {
    const used = all.flatMap(({ turns, exit }) => [...turns.flat().map(({ replies }) => replies.good), exit.replies.good]).flatMap((one) => phraseIn(one) ?? []);
    expectUnique(used);
    expect(used.length).toBeGreaterThanOrEqual(6);
  });

  describe.each(all)('$id', (stroll) => {
    const topics = stroll.turns.flat();
    const sets = [...topics.map(({ replies }) => replies), stroll.exit.replies];

    it('has a new topic for every turn, and more of the same only after a good answer', () => {
      expectUnique(topics.map(({ id }) => id));
      expect(stroll.turns[0]).toHaveLength(1);
      expect(stroll.turns.filter((turn) => turn.length === 2)).toHaveLength(2);
      for (const turn of stroll.turns) {
        expect(turn.at(-1)!.when).toBeUndefined();
        for (const topic of turn.slice(0, -1)) expect(topic.when).toBe('good');
      }
    });

    it('gives every good answer something to hold on to, and has a real mistake', () => {
      for (const { replies } of topics) {
        // Something added, and the turn goes back.
        expect(replies.good.say.split(/[.!?] /).length, replies.good.say).toBeGreaterThan(1);
        expect(replies.good.say).toMatch(/\?/);
        expect(replies.dull.say).not.toMatch(/\?/);
        expect(replies.dull.say.length).toBeLessThan(32);
      }
      expect(sets.some((set) => KINDS.some((kind) => !isYours(set[kind])))).toBe(true);
    });

    it('contains its phrases word for word', () => {
      for (const { good } of sets) if (phraseIn(good)) expect(good.say).toContain(phrases.get(phraseIn(good)!)!.text);
    });

    it('never calls the learner by name in what they say or in an explanation', () => {
      for (const set of sets)
        for (const kind of KINDS) for (const text of [wordsOf(set[kind]), set[kind].why.en, set[kind].why.tr]) expect(text).not.toContain(CALL);
      for (const { en, tr } of [stroll.to, ...stroll.ways, ...Object.values(stroll.stages).flat()]) expect(en + tr).not.toContain(CALL);
    });

    it('calls them the same way in both languages', () => {
      const said = [stroll.ask, ...topics.map(({ line }) => line), ...sets.flatMap((set) => KINDS.map((kind) => set[kind].reaction)), stroll.exit.arrive, stroll.exit.early, ...Object.values(stroll.bye)];
      for (const { say } of said) {
        const calls = [say.en, say.tr].map((text) => text.split(', {name}').length - 1);
        expect(calls[0], say.en).toBe(calls[1]);
        expect(calls[0]).toBeLessThanOrEqual(1);
        expect((say.en + say.tr).split(CALL).length - 1).toBe(calls[0] + calls[1]);
      }
    });

    it('fits on the screen', () => {
      expectFits(stroll.ask.say, 125);
      expectFits(stroll.to, 30);
      for (const { line } of topics) expectFits(line.say, 120);
      for (const set of sets) {
        for (const kind of KINDS) {
          expect(wordsOf(set[kind]).length, wordsOf(set[kind])).toBeLessThanOrEqual(125);
          expectFits(set[kind].reaction.say, 115);
          expectFits(set[kind].why, 175);
        }
      }
      for (const { say } of [stroll.exit.arrive, stroll.exit.early]) expectFits(say, 135);
      for (const { say } of Object.values(stroll.bye)) expectFits(say, 100);
      for (const text of [...stroll.ways, ...Object.values(stroll.stages).flat()]) expectFits(text, 100);
    });

    it('comes to a goodbye on every way through it', () => {
      const heard = new Set<string>();
      const ends = new Set<string>();
      let most = 0;
      walkAll(stroll.id, (talk) => {
        expect(lineOf(talk).en).toBeTruthy();
        heard.add(lineOf(talk).en);
        most = Math.max(most, talk.said.length);
        if (talk.step === 'asked') {
          const topic = topicOf(talk);
          if (topic.when) expect(talk.said.at(-1)).toBe('good');
          expect(wayOf(talk)).not.toBeNull();
        }
        if (talk.step === 'answered') expect(stageOf(talk)).toBeTruthy();
        if (talk.step === 'parted') {
          ends.add(farewellOf(talk));
          expect(byeOf(talk)!.en).toBeTruthy();
        }
      });
      expect(most).toBe(4);
      expect([...ends].sort()).toEqual(['apart', 'close', 'fine']);
      // Nothing in the content is out of reach.
      const lines = [...topics.flatMap(({ line, replies }) => [line, ...KINDS.map((kind) => replies[kind].reaction)]), stroll.exit.arrive, stroll.exit.early];
      for (const { say } of lines) expect(heard).toContain(say.en);
    });
  });
});

describe('a talk', () => {
  const [{ id }] = strolls;

  it('goes deeper after a good answer, and needs a new topic after any other', () => {
    const second = findStroll(id).turns[1];
    expect(topicOf(goOn(play(id, 'good'))).id).toBe(second[0].id);
    expect(topicOf(goOn(play(id, 'dull'))).id).toBe(second[1].id);
    expect(topicOf(goOn(play(id, 'much'))).id).toBe(second[1].id);
    expect(topicOf(goOn(play(id, 'good', 'dull'))).id).toBe(topicOf(goOn(play(id, 'much', 'good'))).id);
  });

  it('takes only what fits the moment', () => {
    const talk = setOut(id);
    expect(reply(talk, 'good')).toBe(talk);
    expect(leaveEarly(talk)).toBe(talk);
    const asked = goOn(talk);
    expect(goOn(asked)).toBe(asked);
    expect(leaveEarly(asked)).toBe(asked);
    expect(chosenIn(asked)).toBeNull();
    const answered = reply(asked, 'dull');
    expect(reply(answered, 'good')).toBe(answered);
    expect(chosenIn(answered)).toBe('dull');
    expect(repliesTo(answered)).toBe(topicOf(asked).replies);
  });

  it('ends at the goodbye, which you may also choose earlier', () => {
    const done = play(id, 'good', 'good', 'good', 'good');
    expect(isLastTurn(done)).toBe(true);
    expect(goOn(done)).toMatchObject({ step: 'leaving', isEarly: false });
    const early = leaveEarly(play(id, 'good'));
    expect(early).toMatchObject({ step: 'leaving', isEarly: true });
    expect(lineOf(early)).toBe(findStroll(id).exit.early.say);
    expect(reply(early, 'good')).toMatchObject({ step: 'parted', exit: 'good' });
  });

  it('brings them closer, or not', () => {
    const close = (...said: Kind[]) => closenessOf({ said });
    expect([close(), close('good'), close('good', 'good', 'good'), close('dull')]).toEqual([0, 1, 2, 0]);
    expect([close('much'), close('much', 'much'), close('much', 'good', 'good'), close('good', 'good', 'much')]).toEqual([-2, -2, 0, 0]);
  });

  it('is remembered by its whole length, and by the goodbye', () => {
    const end = (exit: Kind, ...said: Kind[]) => farewellOf({ said, exit });
    expect(end('good', 'good', 'good', 'good', 'good')).toBe('close');
    expect(end('good', 'good', 'dull', 'good', 'dull')).toBe('close');
    expect(end('dull', 'good', 'good', 'good', 'good')).toBe('fine');
    expect(end('good', 'dull', 'dull', 'dull', 'dull')).toBe('fine');
    expect(end('good', 'good')).toBe('fine');
    expect(end('dull', 'dull', 'dull', 'dull', 'dull')).toBe('apart');
    expect(end('good', 'much', 'much', 'much', 'good')).toBe('apart');
  });
});

describe('who asks for a walk', () => {
  const [{ id, who }] = strolls;
  const chats = (times: number, event = metEvent(who)) => ({ [event]: { times, last: 'talk', at: NOW } });
  const asks = (diary: ReturnType<typeof emptyProgress>['diary'], now = NOW) => pickStroll({ ...emptyProgress(), diary }, now, who)?.id ?? null;

  it('is somebody you have talked to a few times, or once if you have practised small talk', () => {
    expect([0, 1, 2, 3, 9].map((times) => asks(times ? chats(times) : {}))).toEqual([null, null, null, id, id]);
    const small = { 'small-talk': { times: 1, last: 'okay', at: NOW } };
    expect(asks(small)).toBeNull();
    expect(asks({ ...small, ...chats(1) })).toBe(id);
    expect(pickStroll(emptyProgress(), NOW, 'maya')).toBeNull();
  });

  it('is nobody for half a day after a walk or a "not now", and the same one waits longer', () => {
    const known = { ...emptyProgress(), diary: Object.assign({}, ...folk.map((one) => chats(5, metEvent(one.id)))) };
    const next = (progress: typeof known, hours: number) => folk.map((one) => !!pickStroll(progress, NOW + hours * HOUR, one.id));
    const refused = recordEvent(known, STROLLS, NOT_NOW, NOW);
    expect(next(refused, 11)).toEqual([false, false, false]);
    expect(next(refused, 13)).toEqual([true, true, true]);
    const walked = recordEvent(recordEvent(known, strollEvent(id), 'close', NOW), STROLLS, 'close', NOW);
    expect(next(walked, 11)).toEqual([false, false, false]);
    expect(next(walked, 13)).toEqual([false, true, true]);
    expect(next(walked, 61)).toEqual([true, true, true]);
    expect(next(recordEvent(known, ERRANDS, 'right', NOW), 0.5)).toEqual([false, false, false]);
    expect(next(recordEvent(known, ERRANDS, 'right', NOW), 2)).toEqual([true, true, true]);
  });
});
