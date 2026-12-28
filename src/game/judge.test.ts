import { expect, test } from 'vitest';
import { matches } from './judge';

test.each([
  ["I'm not sure I agree.", 'i am  not sure, I agree'],
  ['I don’t think that’s realistic', "I do not think that is realistic."],
  ["We can't and we won't", 'We cannot and we will not'],
  ["I'd push back; it's early", 'I would push back – it is early'],
])('%s = %s', (a, b) => expect(matches(a, b)).toBe(true));

test.each([
  ['I am not agree', 'I do not agree'],
  ['I agree not', 'I not agree'],
  ["the team's plan", 'the team is plan'],
  ['', 'I agree'],
])('%s ≠ %s', (a, b) => expect(matches(a, b)).toBe(false));
