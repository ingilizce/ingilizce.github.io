import { describe, expect, it, test } from 'vitest';
import recallJson from '../content/scenes/recall.json';
import { findSituation, roadmap } from './content';
import { matches, wordsOf } from './judge';
import { gapsOf, isRemembered, isTypo, judgeRecall, nextHint } from './recall';
import { recallSchema } from './recallSchema';

const phrases = roadmap.tracks.flatMap((t) => t.stops).flatMap((s) => (s.situation ? findSituation(s.situation)!.phrases : []));
const byId = (id: string) => phrases.find((phrase) => phrase.id === id)!;
const judge = (id: string, answer: string) => judgeRecall(answer, byId(id));

describe.each(phrases)('$id', (phrase) => {
  const right = (answer: string) => judgeRecall(answer, phrase).correct;
  const words = phrase.text.split(' ');

  it('may be typed without capitals, punctuation and apostrophes', () => {
    expect(judgeRecall(phrase.text, phrase)).toEqual({ correct: true, why: phrase.use });
    expect(right(phrase.text.toLowerCase().replace(/[^\p{L} ]/gu, ''))).toBe(true);
    expect(right(phrase.text.replaceAll("'", '’').toUpperCase())).toBe(true);
  });

  it('knows its traps', () => {
    for (const trap of phrase.traps) expect(judgeRecall(trap.text, phrase)).toEqual({ correct: false, why: trap.why, trap });
  });

  it('needs every word, no more, in this order and in this form', () => {
    words.forEach((word, i) => {
      expect(right(words.toSpliced(i, 1).join(' ')), `without ${word}`).toBe(false);
      expect(right(words.toSpliced(i, 0, 'to').join(' '))).toBe(false);
      if (i && !matches(word, words[i - 1])) expect(right(words.with(i, words[i - 1]).with(i - 1, word).join(' '))).toBe(false);
      const bare = word.replace(/[^\p{L}']/gu, '');
      for (const ending of ['s', 'd', 'ed', 'ing', 'r', 'n', 't', 'ly']) expect(right(words.with(i, bare + ending).join(' ')), bare + ending).toBe(false);
      for (const ending of ['s', 'd', 't', 'ed', 'ing', 'r']) if (bare.endsWith(ending)) expect(right(words.with(i, bare.slice(0, -ending.length)).join(' ')), `${bare} without ${ending}`).toBe(false);
    });
  });

  it('shows one gap for each word, and hints lead to the end', () => {
    expect(gapsOf(phrase.text, [])).toHaveLength(wordsOf(phrase.text).length);
    const revealed: number[] = [];
    for (let next = nextHint('', phrase.text, revealed); next !== null; next = nextHint('', phrase.text, revealed)) revealed.push(next);
    expect(gapsOf(phrase.text, revealed).map((gap) => gap.text).join(' ')).toBe(phrase.text);
    expect(isRemembered(phrase.text, [])).toBe(true);
    expect(isRemembered(phrase.text, revealed)).toBe(false);
  });
});

test.each([
  ['not-sure-i-agree', 'İ am not sure ı agree with that'],
  ['chat-better-get-back-to-it', 'I would love to, but I had better get back to it'],
  ['greet-hows-it-going', 'morning how is it going'],
  ['chat-must-have-been-tough', "that must've been tough"],
])('%s: “%s” is the same', (id, answer) => expect(judge(id, answer)).toEqual({ correct: true, why: byId(id).use }));

test.each([
  ['enough-time-for-testing', 'That doesnt leave us enuogh time for testing', 'enough'],
  ['differently-but-your-call', "I'd do it diferently, but its your call", 'differently'],
  ['take-another-look', 'Could we take anoother look at the date?', 'another'],
])('%s: “%s” is a slip of the finger, and the right spelling is shown', (id, answer, spelling) => {
  const { correct, note } = judge(id, answer);
  expect(correct).toBe(true);
  expect(note?.en).toContain(`“${spelling}”`);
  expect(note?.tr).toContain(`“${spelling}”`);
});

test.each([
  ['not-sure-i-agree', "I'm not sure I'm agree with that", ['“I\'m”', '“I”']],
  ['not-sure-i-agree', "I not sure I agree with that", ['“I”', '“I\'m”']],
  ['not-sure-i-agree', "I'm not sure I agree with", ['missing', '“that”', '“with”']],
  ['not-sure-i-agree', "not sure I agree with that", ['“I\'m”']],
  ['not-sure-i-agree', "I'm not very sure I agree with that", ['“very”', 'belong']],
  ['not-sure-i-agree', "I'm not sure I agree with that idea", ['“idea”', 'belong']],
  ['take-another-look', 'Could we take another look to the date?', ['“to”', '“at”']],
  ['up-to-a-point', 'I agreed with that, but only up to a point', ['“agreed”', '“agree”']],
  ['greet-dont-think-weve-met', "I don't think we've meet before", ['“meet”', '“met”']],
  ['greet-didnt-catch-your-name', "Sorry, I didn't quiet catch your name", ['“quiet”', '“quite”']],
  ['greet-hows-it-going', 'Morning! How it is going?', ['“How”', "“How's”"]],
  ['chat-better-get-back-to-it', "I'd love to, but I would better get back to it", ['“I would”', "“I'd”"]],
  ['rather-not-commit', "I'll rather not commit to that just yet", ["“I'll”", "“I'd”"]],
  ['chat-is-it-just-me', 'It is just me, or is this coffee stronger than usual?', ['order', '“is it”', '“it is”']],
  ['enough-time-for-testing', "That doesn't leave us enuogh tmie for tseting", ['“tmie”']],
])('%s: “%s” is wrong, and the first difference is named', (id, answer, parts) => {
  const { correct, why } = judge(id, answer);
  expect(correct).toBe(false);
  for (const part of parts) expect(why.en).toContain(part);
  expect(why.tr).not.toContain('undefined');
});

test('a slip inside a known mistake is still that mistake', () => {
  expect(judge('take-another-look', 'Could we look to the date agian?').trap?.kind).toBe('grammar');
});

test('only one small slip, in a longer word, that makes no other word', () => {
  for (const [typed, word] of [['agre', 'agree'], ['tomorow', 'tomorrow'], ['timeing', 'timing'], ['cuold', 'could'], ['weekand', 'weekend']]) expect(isTypo(typed, word), typed).toBe(true);
  for (const [typed, word] of [['agrees', 'agree'], ['agreed', 'agree'], ['name', 'names'], ['worries', 'worried'], ['though', 'thought'], ['thank', 'think'], ['ta', 'at'], ['tiem', 'time'], ['would', 'could'], ['tommorow', 'tomorrow']]) expect(isTypo(typed, word), typed).toBe(false);
});

test('a hint shows the first word that is missing from the draft, and never one twice', () => {
  const { text } = byId('not-sure-i-agree');
  expect(gapsOf(text, [2]).map((gap) => gap.text)).toEqual(["I'_", 'n__', 'sure', 'I', 'a____', 'w___', 't___.']);
  expect(nextHint('', text, [])).toBe(0);
  expect(nextHint('im not', text, [])).toBe(2);
  expect(nextHint("I'm not", text, [2])).toBe(4);
  expect(nextHint("I'm not sure I agree with that", text, [])).toBe(0);
  expect(nextHint("I'm not sure I agree with", text, [0, 1, 2, 4, 5, 6])).toBeNull();
  // Six words are hidden; "I" never was.
  expect(isRemembered(text, [0, 1])).toBe(true);
  expect(isRemembered(text, [0, 1, 2])).toBe(false);
});

test('what they say to a silence fits in a subtitle', () => {
  for (const { say } of recallSchema.parse(recallJson).silence) for (const text of [say.en, say.tr]) expect(text.length).toBeLessThanOrEqual(70);
});
