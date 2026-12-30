/** Short forms that do not follow the endings below. */
const IRREGULAR: Record<string, string> = {
  "won't": 'will not',
  "can't": 'can not',
  "shan't": 'shall not',
  "let's": 'let us',
  cannot: 'can not',
};

const ENDINGS: [RegExp, string][] = [
  [/n't$/, ' not'],
  [/'m$/, ' am'],
  [/'re$/, ' are'],
  [/'ve$/, ' have'],
  [/'ll$/, ' will'],
  [/'d$/, ' would'],
  // Only after these words: elsewhere it is a possessive ("the team's plan").
  [/^(it|that|there|here|what|who|where|how|he|she)'s$/, '$1 is'],
];

/** "I'd better" is "I had better"; everywhere else in our lines 'd is "would". */
const expand = (word: string, next: string) =>
  word.endsWith("'d") && next === 'better'
    ? word.replace(/'d$/, ' had')
    : (IRREGULAR[word] ?? ENDINGS.reduce((w, [ending, full]) => w.replace(ending, full), word));

/** A word as it is written, and the plain words it stands for: "I'm" is "i" and "am". */
export type Word = { text: string; parts: string[] };

/** A Turkish keyboard writes ı and İ where English has i and I. */
export function wordsOf(text: string): Word[] {
  const words = text.replace(/[ıİ]/g, (i) => (i === 'İ' ? 'I' : 'i')).replace(/[‘’ʼ`´]/g, "'").match(/[\p{L}\p{N}']+/gu) ?? [];
  const small = words.map((word) => word.toLowerCase());
  return words.map((word, i) => ({
    text: word,
    parts: expand(small[i], small[i + 1] ?? '')
      .replaceAll("'", '')
      .split(' ')
      .filter(Boolean),
  }));
}

const normalize = (text: string) => wordsOf(text).flatMap(({ parts }) => parts).join(' ');

/** Does the answer say the phrase? Case, punctuation, spacing and short forms do not matter. */
export const matches = (answer: string, phrase: string) => normalize(answer) === normalize(phrase);
