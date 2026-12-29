import { useEffect, useState } from 'react';
import { useGame } from '../stores/game';
import { helloLine, useWorld } from '../stores/world';
import { useSaved } from './useSaved';

type Part = { text: string; voice: string };
type Seat = 'left' | 'middle' | 'right';

const YOU = 'you';
const RATE = 0.92;

/** Voice names that fit the people on the set, best first, in the lists of macOS, iOS, Windows, Edge and Chrome. */
const CASTING: Record<Seat | typeof YOU, { names: RegExp[]; pitch: number }> = {
  left: { names: [/samantha/i, /\bava\b/i, /jenny/i, /aria/i, /zira/i, /google us english/i], pitch: 1.06 },
  middle: {
    names: [/daniel/i, /\bguy\b/i, /\balex\b/i, /\btom\b/i, /george/i, /david/i, /english male/i, /arthur/i],
    pitch: 0.82,
  },
  right: {
    names: [/karen/i, /serena/i, /sonia/i, /libby/i, /hazel/i, /english female/i, /moira/i, /tessa/i],
    pitch: 0.92,
  },
  you: { names: [/evan/i, /aaron/i, /\bryan\b/i, /\bmark\b/i, /rishi/i, /allison/i], pitch: 1 },
};

/** Those who only say hello borrow a voice and change its pitch. */
const HELLO: Record<string, { role: Seat; pitch: number }> = {
  greta: { role: 'right', pitch: 1.08 },
  pip: { role: 'left', pitch: 1.35 },
  otto: { role: 'middle', pitch: 0.6 },
};

const isEnglish = (voice: SpeechSynthesisVoice) => /^en/i.test(voice.lang);

function voiceFor(role: keyof typeof CASTING, all: SpeechSynthesisVoice[]) {
  const english = all.filter(isEnglish);
  for (const name of CASTING[role].names) {
    const found = english.find((voice) => name.test(voice.name));
    if (found) return found;
  }
  return english.find((voice) => voice.default) ?? english.find((voice) => /US/.test(voice.lang)) ?? english[0];
}

/** Speaks what the store says. The same words are always on screen, so silence is harmless. */
export function useSpeech() {
  const [muted, setMuted] = useSaved('ingilizce.muted');
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    // Voices often load late, and an empty list may only mean "not yet".
    const check = () => {
      const all = speechSynthesis.getVoices();
      setAvailable(all.length === 0 || all.some(isEnglish));
    };
    check();
    speechSynthesis.addEventListener?.('voiceschanged', check);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', check);
  }, []);

  useEffect(() => {
    if (!available || muted) return;
    // Held here so the browser cannot collect them before they are spoken.
    let queue: SpeechSynthesisUtterance[] = [];

    const speak = (parts: Part[], as?: { role: Seat; pitch: number }) => {
      speechSynthesis.cancel();
      const all = speechSynthesis.getVoices();
      const cast = useGame.getState().situation?.cast ?? [];
      queue = parts.map(({ text, voice }) => {
        const role = as?.role ?? cast.find((member) => member.id === voice)?.seat ?? YOU;
        const chosen = voiceFor(role, all);
        const line = new SpeechSynthesisUtterance(text);
        if (chosen) line.voice = chosen;
        line.lang = chosen?.lang.replace('_', '-') ?? 'en-US';
        line.pitch = as?.pitch ?? CASTING[role].pitch;
        line.rate = RATE;
        return line;
      });
      queue.forEach((line) => speechSynthesis.speak(line));
    };

    const unsubscribe = useGame.subscribe((now, before) => {
      if (now.utterance?.id === before.utterance?.id) return;
      const { utterance, feedback } = now;
      if (!utterance) return speechSynthesis.cancel();
      const reaction = feedback !== before.feedback && feedback?.reaction;
      if (!reaction) return speak([utterance]);
      const reply = { text: reaction.line.en, voice: reaction.speaker };
      // After a miss, `utterance` is the phrase you needed, so it comes last.
      speak(feedback.correct ? [utterance, reply] : [reply, utterance]);
    });
    const unsubscribeWorld = useWorld.subscribe(({ talk }, before) => {
      if (talk === before.talk) return;
      const said = helloLine(talk);
      if (said) speak([{ text: said.line.en, voice: YOU }], HELLO[talk!.id]);
      else speechSynthesis.cancel();
    });
    return () => {
      unsubscribe();
      unsubscribeWorld();
      speechSynthesis.cancel();
    };
  }, [available, muted]);

  return { available, muted, setMuted };
}
