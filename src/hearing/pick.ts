/** Which answer was said. No model here, so it can be tested. */

/** `silent` is how likely the model finds the answer when it hears nothing. */
export type Known = { tokens: number[]; silent: number };

export const START = 1;
export const END = 2;

/**
 * How much more likely, per token, the sound makes the answer. Measured with 24 Turkish speakers reading English:
 * this keeps 93% of what they said and lets 5% of other speech through.
 */
const MIN_FIT = 1.1;
/** How far the best answer must be ahead. Some traps differ from the phrase by one word. */
const MIN_LEAD = 2;

/** The log likelihood of an answer, from the scores of every token [step, vocabulary] after START and each token. */
export function likelihood(logits: Float32Array, tokens: number[]) {
  const steps = [...tokens, END];
  const size = logits.length / steps.length;
  return steps.reduce((sum, token, step) => {
    const row = logits.subarray(step * size, (step + 1) * size);
    const top = row.reduce((a, b) => Math.max(a, b), -Infinity);
    const all = row.reduce((total, value) => total + Math.exp(value - top), 0);
    return sum + row[token] - top - Math.log(all);
  }, 0);
}

/** The place of the answer that was said, or null when it is not clear. A wrong guess costs more than asking again. */
export function pick(known: Known[], scores: number[]): number | null {
  const [best, second] = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
  if (best === undefined) return null;
  const fit = (scores[best] - known[best].silent) / (known[best].tokens.length + 1);
  const lead = second === undefined ? Infinity : scores[best] - scores[second];
  return fit >= MIN_FIT && lead >= MIN_LEAD ? best : null;
}
