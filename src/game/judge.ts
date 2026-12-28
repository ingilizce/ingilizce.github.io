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

const expand = (word: string) =>
  IRREGULAR[word] ?? ENDINGS.reduce((w, [ending, full]) => w.replace(ending, full), word);

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, ' ')
    .trim()
    .split(' ')
    .map(expand)
    .join(' ')
    .replaceAll("'", '');

/** Does the answer say the phrase? Case, punctuation, spacing and short forms do not matter. */
export const matches = (answer: string, phrase: string) => normalize(answer) === normalize(phrase);
