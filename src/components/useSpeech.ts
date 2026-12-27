import { useEffect, useState } from 'react';
import { useLesson } from '../stores/lesson';
import { useSaved } from './useSaved';

const RATE = 0.85;
/** A blocked utterance is only worth retrying while it is still relevant. */
const RETRY_WINDOW = 4000;

/** macOS lists joke voices among the en-US ones, so good voices are preferred by name. */
const GOOD = /samantha|ava|allison|aria|jenny|zira|daniel|kate|serena|karen/i;

const score = (v: SpeechSynthesisVoice) =>
  (/^en[-_]US/i.test(v.lang) ? 2 : /^en[-_]GB/i.test(v.lang) ? 1 : 0) +
  (v.localService ? 8 : 0) +
  (GOOD.test(v.name) ? 4 : 0) +
  (v.default ? 4 : 0);

/** undefined: the list has not loaded yet. null: loaded, but it has no English voice. */
const englishVoice = (): SpeechSynthesisVoice | null | undefined => {
  const all = speechSynthesis.getVoices();
  if (!all.length) return undefined;
  return all.filter((v) => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] ?? null;
};

/** Speaks every store utterance. The same text is always on screen, so silence is harmless. */
export function useSpeech() {
  const [muted, setMuted] = useSaved<boolean>('ingilizce:muted', false);
  const [available, setAvailable] = useState(() => 'speechSynthesis' in window);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    // Voices often load late; reading them once also starts the loading.
    const onVoices = () => setAvailable(englishVoice() !== null);
    onVoices();
    synth.addEventListener?.('voiceschanged', onVoices);
    return () => synth.removeEventListener?.('voiceschanged', onVoices);
  }, []);

  useEffect(() => {
    if (!available || muted) return;
    const synth = window.speechSynthesis;
    let waiting: { text: string; at: number } | null = null;
    // Held here so the browser cannot collect it before its events fire.
    let current: SpeechSynthesisUtterance | null = null;

    const speak = (text: string, at = Date.now()) => {
      const voice = englishVoice();
      if (voice === null) return;
      if (synth.speaking || synth.pending) synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (voice) u.voice = voice;
      u.lang = voice?.lang.replace('_', '-') ?? 'en-US';
      u.rate = RATE;
      u.onstart = () => {
        if (current === u) waiting = null;
      };
      waiting = { text, at };
      current = u;
      synth.speak(u);
    };

    // Browsers may refuse speech until a gesture has finished: try again then.
    const retry = () => {
      if (!waiting || synth.speaking || synth.pending) return;
      const { text, at } = waiting;
      waiting = null;
      if (Date.now() - at < RETRY_WINDOW) speak(text, at);
    };
    const unsubscribe = useLesson.subscribe((s, before) => {
      if (s.utterance && s.utterance !== before.utterance) speak(s.utterance.text);
    });
    window.addEventListener('pointerup', retry);
    window.addEventListener('keyup', retry);
    return () => {
      unsubscribe();
      window.removeEventListener('pointerup', retry);
      window.removeEventListener('keyup', retry);
      waiting = null;
      synth.cancel();
    };
  }, [available, muted]);

  return { available, muted, setMuted };
}
