import { describe, expect, it, test } from 'vitest';
import dreamJson from '../content/scenes/dream.json';
import { findSituation, roadmap } from './content';
import { canNap, dream, DREAM_ROUNDS, planDream } from './dream';
import { seeded } from './fixture';
import { emptyProgress, recordMeeting } from './progress';
import { dreamSchema } from './recallSchema';

const situations = roadmap.tracks.flatMap((t) => t.stops).flatMap((s) => (s.situation ? [findSituation(s.situation)!] : []));
const phrases = situations.flatMap((s) => s.phrases);

test('the content has its shape, and its lines fit in a subtitle', () => {
  const { polite } = dreamSchema.parse(dreamJson);
  for (const { say } of polite) for (const text of [say.en, say.tr]) expect(text.length).toBeLessThanOrEqual(70);
});

test('every rude line is the one blunt trap of its phrase, word for word', () => {
  expect(new Set(dream.rude.map((one) => one.phrase)).size).toBe(dream.rude.length);
  for (const { phrase, say } of dream.rude) {
    const blunt = phrases.find((one) => one.id === phrase)?.traps.filter((trap) => trap.kind === 'too-blunt');
    expect(blunt?.map((trap) => trap.text), phrase).toEqual([say]);
  }
});

describe.each(situations)('$id', (situation) => {
  const played = recordMeeting(emptyProgress(), situation.id, 'okay');

  it('can be dreamt of once it has been played', () => {
    expect(canNap(situation, emptyProgress())).toBe(false);
    expect(canNap(situation, played)).toBe(true);
  });

  it('becomes six rounds where only the rude line is right, and everybody is offended equally', () => {
    for (let seed = 0; seed < 50; seed++) {
      const rounds = planDream(situation, played, seeded(seed));
      expect(rounds).toHaveLength(DREAM_ROUNDS);
      expect(new Set(rounds.map((round) => round.phraseId)).size).toBe(DREAM_ROUNDS);
      expect(new Set(rounds.map((round) => round.line.en)).size).toBe(DREAM_ROUNDS);
      for (const { id } of situation.cast) expect(rounds.filter((round) => round.speaker === id)).toHaveLength(2);
      const calm = rounds.map((round) => {
        if (round.kind !== 'reply') throw new Error('only rounds with a choice');
        const phrase = situation.phrases.find((one) => one.id === round.phraseId)!;
        const [rude, ...others] = round.options.toSorted((a, b) => Number(b.correct) - Number(a.correct));
        expect(rude).toMatchObject({ correct: true, trap: 'too-blunt' });
        expect(others.map((option) => option.text)).toContain(phrase.text);
        for (const option of others) {
          expect(option).toMatchObject({ correct: false, trap: null });
          expect(option.why.en).toContain(rude.text);
        }
        return others[0].reaction!.en;
      });
      expect(new Set(calm).size).toBe(DREAM_ROUNDS);
    }
  });

  it('starts with phrases you have met', () => {
    const met = dream.rude.filter((one) => situation.phrases.some((phrase) => phrase.id === one.phrase)).slice(-4).map((one) => one.phrase);
    const seen = Object.fromEntries(met.map((id) => [id, { box: 1, seen: 1, missed: 0, lastSeen: 0 }]));
    expect(planDream(situation, { ...played, phrases: seen }, seeded(5)).map((round) => round.phraseId)).toEqual(expect.arrayContaining(met));
  });
});
