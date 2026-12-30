import { describe, expect, it } from 'vitest';
import json from '../content/scenes/trade.json';
import { findSituation, roadmap } from './content';
import { seeded } from './fixture';
import { findFloor, floorEvent } from './floor';
import { matches } from './judge';
import { address, MAX_NAME } from './name';
import { BACK, beginTrade, CLOSE_FROM, endingOf, findTrade, giftsOf, goOnTrade, isTradeNext, itemsLeft, lastHeadline, MAX_TURNS, notesOf, openPeople, PUSH_AT, sayTrade, TRADE_MOOD, tradeEvent, tradeLines, tradeOptions, tradeStory, truthsOf, turnTrade } from './trade';
import { tradeSchema, type TradeScene } from './tradeSchema';
import type { Mood, Trade } from './types';

const { whys, slips, enough, closings, fates, scenes } = tradeSchema.parse(json);
const situations = roadmap.tracks.flatMap((track) => track.stops).flatMap((stop) => (stop.situation ? [stop.situation] : []));
const cast = findSituation(situations[0])!.cast.map((member) => member.id);
type Moods = Record<string, Mood>;
const CALM: Moods = Object.fromEntries(cast.map((id) => [id, 0 as Mood]));
/** Leaves everything in the order of the content: the good words first. */
const inOrder = () => 0.999999;

const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectShort = (one: { en: string; tr: string }, limit: number) => {
  for (const text of [one.en, one.tr]) expect(lengthOf(text), text).toBeLessThanOrEqual(limit);
};

type Place = { trade: Trade; moods: Moods };
/** One choice, and "Next" if it was said out loud. */
function go({ trade, moods }: Place, id: string): Place {
  if (!tradeOptions(trade).some((option) => option.id === id)) throw new Error(`"${id}" is not offered at "${trade.step}"`);
  const turned = turnTrade(trade, id, inOrder);
  if (turned) return { trade: turned, moods };
  const said = sayTrade(trade, moods, id);
  return { trade: goOnTrade(said.trade, inOrder), moods: said.moods };
}
const start = (scene: TradeScene): Place => ({ trade: beginTrade(scene), moods: CALM });
const play = (scene: TradeScene, ids: string[]) => ids.reduce(go, start(scene));

/**
 * What makes two places the same: whatever can still happen from there. So it leaves out how you got there, to whom a thing went,
 * and which words failed with somebody who no longer negotiates, or about a thing that is gone.
 */
function keyOf({ trade, moods }: Place): string {
  const { step, ending, turns, known, agreed, left, tried } = trade;
  const open = openPeople(trade).map(({ id }) => id);
  const items = itemsLeft(trade).map(({ id }) => id);
  const isAlive = (one: string) => open.some((who) => one.startsWith(`${who}-bad-${known[who]}-`) || items.some((item) => one === `${item}-${who}` || one === `slip-${item}-${who}`));
  return JSON.stringify([step, trade.who, trade.item, ending, turns, open.map((who) => [who, known[who], moods[who]]), agreed.toSorted(), left.toSorted(), items, [...new Set(tried.filter(isAlive))].toSorted()]);
}
/** Everything one can say from here, with what comes before it: whom to turn to, and about what. `see` gets every place on the way. */
function turnsFrom(place: Place, see: (place: Place) => void): Place[] {
  see(place);
  return tradeOptions(place.trade)
    .filter(({ id }) => id !== BACK)
    .flatMap(({ id }) => {
      const next = go(place, id);
      return next.trade.turns === place.trade.turns && !next.trade.ending ? turnsFrom(next, see) : [next];
    });
}
type Found = Place & { next: string[] };
/** Every place that can be reached at the beginning of a turn or at the end. */
function explore(scene: TradeScene, see: (place: Place) => void): Map<string, Found> {
  const found = new Map<string, Found>();
  const open = [start(scene)];
  while (open.length > 0) {
    const place = open.pop()!;
    const key = keyOf(place);
    if (found.has(key)) continue;
    const next = place.trade.ending ? [] : turnsFrom(place, see);
    found.set(key, { ...place, next: [...new Set(next.map(keyOf))] });
    open.push(...next);
  }
  return found;
}

/** What somebody who asks well and listens does: find out, then offer what helps, and give nothing away. */
function carefully({ trade }: Place): string {
  const ids = tradeOptions(trade).map(({ id }) => id);
  const { step, who } = trade;
  if (step === 'hear') return 'other';
  if (step === 'choose') return ids.find((id) => id.startsWith('ask-')) ?? ids.find((id) => id.startsWith('offer-')) ?? 'close';
  if (step === 'offer') return itemsLeft(trade).find((item) => item.offers[who!].yes)!.id;
  return { ask: 'good', word: 'if', push: 'open', close: trade.agreed.length > 0 ? 'sum-up' : 'come-back' }[step];
}
function finish(scene: TradeScene, choose: (place: Place) => string): Place {
  let place = start(scene);
  while (!place.trade.ending) place = go(place, choose(place));
  return place;
}

it('belongs to two situations, with the people at their table', () => {
  expectUnique(scenes.map(({ id }) => id));
  expect(scenes).toHaveLength(2);
  for (const scene of scenes) {
    expect(situations).toContain(scene.situation);
    expect(findTrade(scene.situation)!.id).toBe(scene.id);
    expect(tradeEvent(scene)).toBe(`trade-${scene.id}`);
  }
  expect(findTrade('nowhere')).toBeNull();
  expect(findTrade(undefined)).toBeNull();
});

describe.each(scenes)('$id: the content', (scene) => {
  const pair = scene.people.map(({ id }) => id);
  const phrases = findSituation(scene.situation)!.phrases;

  it('has two people who negotiate and one who does not', () => {
    expectUnique([...pair, scene.interrupt.who]);
    for (const id of [...pair, scene.interrupt.who]) expect(cast).toContain(id);
    expect(Object.keys(scene.endings.one).sort()).toEqual([...pair].sort());
    expect(pair).toContain(scene.push.who);
    expect(scene.items.map(({ id }) => id)).toContain(scene.push.takes);
  });

  it('has exactly one thing for each of them, never the same, and something left over', () => {
    expectUnique(scene.items.map(({ id }) => id));
    const right = pair.map((who) => scene.items.filter((item) => item.offers[who].yes).map(({ id }) => id));
    for (const ids of right) expect(ids).toHaveLength(1);
    expectUnique(right.flat());
    expect(scene.items.length).toBeGreaterThan(pair.length);
    // What they ask for is never what they need.
    expect(right.flat()).not.toContain(scene.push.takes);
    for (const { offers } of scene.items) {
      expect(Object.keys(offers).sort()).toEqual([...pair].sort());
      for (const [who, { early, yes, no, slip }] of Object.entries(offers)) {
        expect([yes, no].filter(Boolean)).toHaveLength(1);
        if (yes) expect(early).toBeDefined();
        expect(slips.find(({ id }) => id === slip.id)!.reactions[who]).toBeDefined();
      }
    }
  });

  it('links every good offer with an "if" and a question, and gives without one', () => {
    for (const { offers } of scene.items) {
      for (const { if: linked, gift, slip } of Object.values(offers)) {
        expect(linked.say).toMatch(/^If .+, could you .+\?$/);
        expect(gift.say).not.toMatch(/\bif\b/i);
        expect(matches(linked.say, slip.text)).toBe(false);
        if (slip.id === 'if-will') expect(slip.text).toMatch(/^If [^,]* will /);
        if (slip.id === 'if-would') expect(slip.text).toMatch(/^If [^,]* would /);
        if (slip.id === 'you-must') expect(slip.text).toMatch(/you (must|have to)/);
        if (slip.id === 'give-and-take') expect(slip.text).toMatch(/Deal\?$/);
      }
    }
  });

  it('takes its phrases from its own situation, word for word', () => {
    const goods = [...scene.people.flatMap(({ layers }) => layers.map(({ good }) => good)), scene.push.open];
    for (const { say, phrase } of goods) {
      expect(say ?? phrase).toBeDefined();
      const known = phrases.find(({ id }) => id === phrase);
      if (phrase) expect(known).toBeDefined();
      if (known && say) expect(say).toContain(known.text);
    }
    expect(goods.some(({ phrase }) => phrase)).toBe(true);
  });

  it('fits on the screen', () => {
    expectShort(scene.title, 24);
    expectShort(scene.teaser, 90);
    expectShort(scene.brief, 400);
    expectShort(scene.goal, 200);
    for (const { position, layers, truth } of scene.people) {
      expectShort(position.say, 95);
      expectShort(truth, 230);
      for (const { good, note, bad } of layers) {
        expectShort(note, 130);
        for (const one of [good, ...bad]) {
          expectShort(one.reaction.say, 100);
          expectShort(one.why, 230);
        }
      }
    }
    for (const { name, offers } of scene.items) {
      expectShort(name, 60);
      for (const { if: linked, gift, slip, early, yes, no } of Object.values(offers)) {
        for (const text of [linked.say, gift.say, slip.text]) expect(text.length).toBeLessThanOrEqual(80);
        for (const one of [gift.reaction, early, yes, no]) if (one) expectShort(one.say, 100);
      }
    }
    for (const { headline, story } of [...Object.values(scene.endings.one), scene.endings.kept, scene.endings.paid, scene.endings.none]) {
      expectShort(headline, 40);
      expectShort(story, 280);
    }
  });
});

it('has words for whoever closes, slips or has had enough', () => {
  const people = [...new Set(scenes.flatMap((scene) => scene.people.map(({ id }) => id)))].sort();
  expect(Object.keys(enough).sort()).toEqual(people);
  const all = [...closings.deal, ...closings.none];
  expectUnique(all.map(({ id }) => id));
  for (const { reactions, why } of all) {
    expect(Object.keys(reactions).sort()).toEqual(people);
    expectShort(why, 230);
    for (const { say } of Object.values(reactions)) expectShort(say, 80);
  }
  for (const list of Object.values(closings)) expect('say' in list[0]).toBe(true);
  // Every slip is made somewhere, and every reaction to it is needed.
  for (const { id, reactions, why } of slips) {
    const made = scenes.flatMap(({ items }) => items.flatMap(({ offers }) => Object.entries(offers).flatMap(([who, { slip }]) => (slip.id === id ? [who] : []))));
    expect(Object.keys(reactions).sort()).toEqual([...new Set(made)].sort());
    expectShort(why, 230);
  }
  for (const why of [...Object.values(whys), ...Object.values(fates)]) expectShort(why, 230);
});

describe.each(scenes)('$id: every way through it', (scene) => {
  /** Rules that were broken somewhere. There are too many places to `expect` something at each of them. */
  const broken = new Set<string>();
  const must = (rule: string, holds: boolean) => holds || broken.add(rule);
  const isUnique = (values: string[]) => new Set(values).size === values.length;
  const found = explore(scene, ({ trade, moods }) => {
    const { step, gone, agreed, left, known, turns, heard } = trade;
    const options = tradeOptions(trade);
    must('something can be chosen', options.length > 0);
    must('at most five choices, all different', options.length <= 5 && isUnique(options.map(({ id }) => id)));
    must('where you speak there are words', step === 'hear' || step === 'choose' || step === 'offer' || (options.some(({ text }) => text) && options.every(({ id, text }) => text || id === BACK)));

    must('each thing is given once', isUnique(gone.map(({ item }) => item)) && itemsLeft(trade).length + gone.length === scene.items.length);
    const deals = gone.filter(({ how }) => how === 'deal');
    must('a yes is for something', deals.map(({ to }) => to).join() === agreed.join());
    must('a yes is for what they need', deals.every(({ item, to }) => scene.items.find(({ id }) => id === item)!.offers[to].yes));
    must('a yes comes only when you know the reason', agreed.every((who) => known[who] === scene.people.find(({ id }) => id === who)!.layers.length));

    must('the lowest mood is the end, and only that', scene.people.every(({ id }) => left.includes(id) === (moods[id] === -2)));
    must('whoever has had enough is left alone', left.every((who) => !agreed.includes(who) && !options.some(({ id }) => id.endsWith(`-${who}`) && step === 'choose')));
    must('the third one keeps calm', moods[scene.interrupt.who] === 0);
    must('the talk is cut short only at the limit', (heard.speaker === scene.interrupt.who) === (turns === MAX_TURNS && openPeople(trade).length > 0));

    const lines = tradeLines(trade, moods, false);
    must('what may be said next is known, and not more than the voices keep', lines.length > 0 && lines.length <= 30 && isUnique(lines.map(({ text, voice }) => `${voice}: ${text}`)));
  });
  const ends = [...found.values()].filter(({ trade }) => trade.ending);

  it('keeps the rules everywhere', () => {
    expect(found.size).toBeGreaterThan(1000);
    expect([...broken]).toEqual([]);
  });

  it('reaches every ending, and each of the two can be the one who agrees', () => {
    expect(new Set(ends.map(({ trade }) => trade.ending))).toEqual(new Set(Object.keys(scene.endings)));
    expect(new Set(ends.flatMap(({ trade }) => (trade.ending === 'one' ? trade.agreed : [])))).toEqual(new Set(scene.people.map(({ id }) => id)));
    expect(ends.every(({ trade }) => trade.ending === endingOf(trade) && tradeStory(trade).headline.en)).toBe(true);
  });

  it('has no dead end: from everywhere one comes to an end', () => {
    // Backwards from the endings: whatever is not met has no way out.
    const before = new Map<string, string[]>();
    for (const [key, { next }] of found) for (const one of next) before.set(one, [...(before.get(one) ?? []), key]);
    const open = ends.map(keyOf);
    const safe = new Set(open);
    while (open.length > 0) {
      for (const key of before.get(open.pop()!) ?? []) {
        if (safe.has(key)) continue;
        safe.add(key);
        open.push(key);
      }
    }
    expect(safe.size).toBe(found.size);
  });

  it('takes between four and ten turns, and five or more to win anybody', () => {
    const turnsOf = (list: Place[]) => list.map(({ trade }) => trade.turns);
    expect(Math.min(...turnsOf(ends))).toBe(CLOSE_FROM);
    expect(Math.max(...turnsOf(ends))).toBe(MAX_TURNS + 1);
    expect(Math.min(...turnsOf(ends.filter(({ trade }) => trade.agreed.length > 0)))).toBe(CLOSE_FROM + 1);
  });

  it('leaves room for three wasted turns on the best way', () => {
    expect(finish(scene, carefully).trade.turns).toBeLessThanOrEqual(MAX_TURNS + 1 - 3);
  });
});

describe.each(scenes)('$id: how one plays it', (scene) => {
  const pair = scene.people.map(({ id }) => id);

  it('is won by asking, listening and an "if"', () => {
    const { trade, moods } = finish(scene, carefully);
    expect(trade).toMatchObject({ ending: 'kept', left: [], tried: [] });
    expect(giftsOf(trade)).toEqual([]);
    for (const who of pair) expect(moods[who]).toBeGreaterThan(0);
    expect(truthsOf(trade).every(({ isAgreed, questions }) => isAgreed && questions.every(({ isAsked }) => isAsked))).toBe(true);
  });

  it('is lost by perfect offers without a question', () => {
    const { trade } = finish(scene, (place) => {
      const ids = tradeOptions(place.trade).map(({ id }) => id);
      return ids.find((id) => id.startsWith('offer-')) ?? (place.trade.step === 'offer' ? ids[0] : ids.includes('if') ? 'if' : carefully(place));
    });
    expect(trade).toMatchObject({ ending: 'none', agreed: [], left: pair, gone: [] });
  });

  it('is lost by giving, however much one has found out', () => {
    const { trade } = finish(scene, (place) => {
      const ids = tradeOptions(place.trade).map(({ id }) => id);
      return ids.includes('gift') ? 'gift' : ids.includes('give') ? 'give' : place.trade.step === 'offer' ? ids[0] : carefully(place);
    });
    expect(trade.ending).toBe('none');
    expect(itemsLeft(trade)).toEqual([]);
    expect(truthsOf(trade).map(({ fate }) => fate)).toEqual([fates.given, fates.given]);
  });

  it('is lost by rough words, before much is said', () => {
    const { trade } = finish(scene, (place) => {
      const ids = tradeOptions(place.trade).map(({ id }) => id);
      return ids.find((id) => id.startsWith('bad-')) ?? (ids.includes('slam') ? 'slam' : carefully(place));
    });
    expect(trade).toMatchObject({ ending: 'none', left: expect.arrayContaining(pair), known: Object.fromEntries(pair.map((id) => [id, 0])) });
  });

  it('is hard to win by chance', () => {
    const random = seeded(7);
    let won = 0;
    for (let i = 0; i < 400; i++) {
      const { trade } = finish(scene, ({ trade }) => {
        const options = tradeOptions(trade);
        return options[Math.floor(random() * options.length)].id;
      });
      if (trade.ending === 'kept') won++;
    }
    expect(won / 400).toBeLessThan(0.05);
  });

  it('says why a blind offer fails in the same words, whether or not it was the right thing', () => {
    for (const who of pair) {
      for (const { id } of scene.items) {
        const { trade, moods } = [`offer-${who}`, id].reduce(go, play(scene, ['other']));
        const { feedback, moods: after, trade: said } = sayTrade(trade, moods, 'if');
        expect(feedback).toMatchObject({ correct: false, why: whys.early });
        expect(after[who]).toBe(-1);
        // Thanks to the "if", nothing is lost, and the same thing can be offered again.
        expect(said).toMatchObject({ gone: [], tried: [], outcome: { kind: 'early', needed: null } });
      }
    }
  });
});

const rope = scenes.find(({ id }) => id === 'second-rope')!;
const squeak = scenes.find(({ id }) => id === 'squeak')!;
const ask = (who: string, how = 'good') => [`ask-${who}`, how];
const offer = (who: string, item: string, how = 'if') => [`offer-${who}`, item, how];

describe('a turn', () => {
  it('begins with both of them saying no', () => {
    const { trade } = start(rope);
    expect(trade).toMatchObject({ step: 'hear', heard: { speaker: 'victor' }, turns: 0 });
    // Nothing stands in the notes before it was said.
    expect(notesOf(trade).people.map(({ who }) => who)).toEqual(['victor']);
    const second = go({ trade, moods: CALM }, 'other').trade;
    expect(second).toMatchObject({ step: 'choose', heard: { speaker: 'helen' }, turns: 0 });
    expect(notesOf(second).people.map(({ who, learned }) => [who, learned])).toEqual([['victor', []], ['helen', []]]);
    expect(tradeOptions(second).map(({ id }) => id)).toEqual(['ask-victor', 'offer-victor', 'ask-helen', 'offer-helen']);
  });

  it('costs nothing as long as nothing is said', () => {
    const before = play(rope, ['other']);
    const after = ['ask-victor', BACK, 'offer-helen', 'bill', BACK, BACK].reduce(go, before);
    expect(keyOf(after)).toBe(keyOf(before));
  });

  it('with a good question opens them up, and the reason stays in the notes', () => {
    const { trade, moods } = play(rope, ['other', ...ask('victor')]);
    expect(moods.victor).toBe(1);
    expect(notesOf(trade).people[0].learned).toEqual([rope.people[0].layers[0].note]);
    expect(tradeOptions(trade).map(({ id }) => id)).not.toContain('ask-victor');
  });

  it('with a bare "Why?" cools them, and nobody hears it in your voice', () => {
    const { trade, moods } = play(rope, ['other', 'ask-victor']);
    expect(tradeOptions(trade).map(({ text }) => text)).toContain('Why?');
    const { feedback, said, moods: after, trade: next } = sayTrade(trade, moods, 'bad-0-0');
    expect(feedback).toMatchObject({ correct: false, answer: 'Why?', phraseId: null });
    expect(said).toBeNull();
    expect(after.victor).toBe(-1);
    expect(next.outcome).toMatchObject({ kind: 'mistake', trap: 'too-blunt', needed: null });
    // It is not offered a second time.
    const again = go({ trade: goOnTrade(next, inOrder), moods: after }, 'ask-victor').trade;
    expect(tradeOptions(again).map(({ text }) => text)).not.toContain('Why?');
  });

  it('may only bring the easy answer: the hint in it leads to the real one', () => {
    const hinted = play(squeak, ['other', ...ask('maya')]);
    expect(hinted.trade.outcome!.kind).toBe('hinted');
    // Whoever stops here offers the wrong thing.
    const { trade, moods } = ['offer-maya', 'paint'].reduce(go, hinted);
    expect(sayTrade(trade, moods, 'if').feedback.why).toEqual(whys.early);
    const deeper = go(hinted, 'ask-maya');
    const { feedback, proof, trade: opened } = sayTrade(deeper.trade, deeper.moods, 'good');
    expect(feedback).toMatchObject({ answer: 'So, how did that go?', phraseId: 'chat-how-did-that-go' });
    expect(proof).toEqual({ phrase: 'chat-how-did-that-go', isKnown: true });
    expect(opened.outcome!.kind).toBe('opened');
    expect(sayTrade(deeper.trade, deeper.moods, 'bad-1-1').proof).toEqual({ phrase: 'chat-how-did-that-go', isKnown: false });
  });

  it('with an "if" gets a yes for the right thing, and the thing is gone', () => {
    const { trade } = play(rope, ['other', ...ask('victor'), ...offer('victor', 'demo')]);
    expect(trade).toMatchObject({ agreed: ['victor'], gone: [{ item: 'demo', to: 'victor', how: 'deal' }] });
    expect(notesOf(trade).people[0].state).toBe('agreed');
  });

  it('without an "if" gets thanks, a smile and still a no', () => {
    const { trade, moods } = [`offer-victor`, 'demo'].reduce(go, play(rope, ['other', ...ask('victor')]));
    const { feedback, trade: after, moods: then } = sayTrade(trade, moods, 'gift');
    expect(feedback.correct).toBe(true);
    expect(then).toEqual(moods);
    expect(after).toMatchObject({ agreed: [], gone: [{ item: 'demo', to: 'victor', how: 'gift' }] });
    expect(giftsOf(after).map(({ id }) => id)).toEqual(['demo']);
  });

  it('with broken grammar is not understood: the thing is still yours, but not the patience', () => {
    const { trade, moods } = play(rope, ['other', ...ask('victor'), ...offer('victor', 'demo', 'slip-demo-victor')]);
    expect(trade).toMatchObject({ agreed: [], gone: [] });
    expect(moods.victor).toBe(0);
  });

  it('does not repeat an offer that somebody refused with their reason on the table', () => {
    const { trade } = play(rope, ['other', ...ask('helen'), ...offer('helen', 'coffee'), 'open', 'offer-helen']);
    expect(tradeOptions(trade).map(({ id }) => id)).toEqual(['demo', 'bill', BACK]);
  });
});

describe('a demand', () => {
  const asked = play(rope, ['other', ...ask('victor'), ...ask('helen')]);

  it(`comes after ${PUSH_AT} turns, and one cannot walk around it`, () => {
    expect(asked.trade).toMatchObject({ step: 'push', who: 'victor', heard: { speaker: 'victor', line: rope.push.ask.say } });
    expect(tradeOptions(asked.trade).map(({ id }) => id).toSorted()).toEqual(['give', 'open', 'slam']);
  });

  it('is refused with a phrase that keeps the door open', () => {
    const { proof, moods, said, trade } = sayTrade(asked.trade, asked.moods, 'open');
    expect(proof).toEqual({ phrase: 'afraid-that-wont-work', isKnown: true });
    expect(said).toContain("I'm afraid that won't work for my team.");
    expect(moods).toEqual(asked.moods);
    expect(trade.used).toEqual(['afraid-that-wont-work']);
  });

  it('costs the thing if one gives in, and a mood if one snaps, and then you see the better line', () => {
    const gave = sayTrade(asked.trade, asked.moods, 'give');
    expect(gave.trade.gone).toEqual([{ item: 'coffee', to: 'victor', how: 'gift' }]);
    expect(gave).toMatchObject({ proof: null, trade: { agreed: [], outcome: { kind: 'gave-in', needed: rope.push.open.say } } });
    const slammed = sayTrade(asked.trade, asked.moods, 'slam');
    expect(slammed.moods.victor).toBe(asked.moods.victor - 1);
    expect(slammed.proof).toEqual({ phrase: 'afraid-that-wont-work', isKnown: false });
  });

  it('does not come from somebody who has already agreed, or for something already gone', () => {
    expect(play(rope, ['other', ...ask('victor'), ...offer('victor', 'demo')]).trade.step).toBe('choose');
    expect(play(rope, ['other', ...ask('helen'), ...offer('helen', 'coffee', 'gift')]).trade.step).toBe('choose');
  });
});

describe('the goodbye', () => {
  const both = play(rope, ['other', ...ask('victor'), ...ask('helen'), 'open', ...offer('victor', 'demo'), ...offer('helen', 'bill')]);

  it('comes by itself when nobody is left to win, with whoever agreed last', () => {
    expect(both.trade).toMatchObject({ step: 'close', who: 'helen', agreed: ['victor', 'helen'] });
    expect(tradeOptions(both.trade).map(({ id }) => id).toSorted()).toEqual(['one-more-thing', 'sum-up', 'we-are-agree']);
    expect(go(both, 'sum-up').trade.ending).toBe('kept');
    expect(go(both, 'we-are-agree').trade.ending).toBe('kept');
  });

  it('can still cost you the last thing you had', () => {
    expect(go(both, 'one-more-thing').trade).toMatchObject({ ending: 'paid', gone: expect.arrayContaining([{ item: 'coffee', to: 'helen', how: 'gift' }]) });
  });

  it('is not needed when both have had enough', () => {
    const { trade } = play(rope, ['other', ...ask('victor', 'bad-0-0'), ...ask('victor', 'bad-0-1'), ...ask('helen', 'bad-0-0'), ...ask('helen', 'bad-0-1')]);
    expect(trade).toMatchObject({ ending: 'none', turns: 4, left: ['victor', 'helen'], heard: { speaker: 'helen', line: enough.helen.say } });
  });

  it('without a deal can leave the door open or slam it', () => {
    const { trade, moods } = play(rope, ['other', ...ask('victor'), ...ask('helen'), 'open', ...offer('helen', 'demo'), 'close']);
    expect(trade).toMatchObject({ step: 'close', who: 'victor' });
    expect(sayTrade(trade, moods, 'come-back')).toMatchObject({ moods, trade: { outcome: { kind: 'parted' } } });
    expect(sayTrade(trade, moods, 'dont-need-you').moods.victor).toBe(moods.victor - 1);
    expect(go({ trade, moods }, BACK).trade.step).toBe('choose');
  });
});

it('remembers how it ended, for the next time', () => {
  expect(lastHeadline(rope, 'kept')).toEqual(rope.endings.kept.headline);
  expect(lastHeadline(rope, 'one')!.en).toBeTruthy();
  expect(lastHeadline(rope, undefined)).toBeNull();
  expect(lastHeadline(rope, 'something-old')).toBeNull();
  expect(Object.keys(TRADE_MOOD).sort()).toEqual(Object.keys(rope.endings).sort());
});

it('takes turns with "Take the floor" in the list of places', () => {
  const floor = floorEvent(findFloor(rope.situation)!);
  const memory = (at: number) => ({ times: 1, last: 'kept', at });
  const next = (diary: Record<string, ReturnType<typeof memory>>) => isTradeNext(rope.situation, { diary });
  expect(next({})).toBe(false);
  expect(next({ [floor]: memory(1) })).toBe(true);
  expect(next({ [floor]: memory(1), [tradeEvent(rope)]: memory(2) })).toBe(false);
  expect(next({ [floor]: memory(3), [tradeEvent(rope)]: memory(2) })).toBe(true);
  // Where there is no negotiation, nothing changes.
  const [other] = situations.filter((id) => !findTrade(id));
  expect(isTradeNext(other, { diary: { [floorEvent(findFloor(other)!)]: memory(1) } })).toBe(false);
});

it('has everything ready that the best way needs', () => {
  for (const scene of scenes) {
    let place = start(scene);
    while (!place.trade.ending) {
      const id = carefully(place);
      if (!turnTrade(place.trade, id, inOrder)) {
        const texts = tradeLines({ ...place.trade, step: place.trade.step === 'ask' || place.trade.step === 'word' ? 'choose' : place.trade.step, who: place.trade.step === 'push' || place.trade.step === 'close' ? place.trade.who : null }, place.moods, false).map(({ text }) => text);
        const { feedback, said } = sayTrade(place.trade, place.moods, id);
        expect(texts).toContain(said);
        expect(texts).toContain(feedback.reaction!.line.en);
      }
      place = go(place, id);
    }
  }
  expect(openPeople(start(rope).trade)).toHaveLength(2);
});
