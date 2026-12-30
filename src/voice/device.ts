/** The browser's own voices. They speak until Kitten is ready, and where it cannot run. */
import { address } from '../game/name';

export type Role = 'left' | 'middle' | 'right' | 'you';
export type DevicePart = { text: string; name: string; role: Role; pitch?: number; isFast?: boolean };

const RATE = 0.92;
const FAST = 1.2;
/** Letters per second, slower than any voice reads. */
const SLOWEST = 7;

/** Voice names that fit the people on the set, best first, in the lists of macOS, iOS, Windows, Edge and Chrome. */
const CASTING: Record<Role, { names: RegExp[]; pitch: number }> = {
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

export const isEnglish = (voice: SpeechSynthesisVoice) => /^en/i.test(voice.lang);

function voiceFor(role: Role, all: SpeechSynthesisVoice[]) {
  const english = all.filter(isEnglish);
  for (const name of CASTING[role].names) {
    const found = english.find((voice) => name.test(voice.name));
    if (found) return found;
  }
  return english.find((voice) => voice.default) ?? english.find((voice) => /US/.test(voice.lang)) ?? english[0];
}

// Held here so the browser cannot collect them before they are spoken.
let queue: SpeechSynthesisUtterance[] = [];

export const hasDevice = () => 'speechSynthesis' in window;

export function deviceStop() {
  if (hasDevice()) speechSynthesis.cancel();
}

/**
 * `onOver` is called when all is said, or when nothing can be said. After deviceStop it means nothing any more.
 * `onPart` is called when a part begins, in browsers that tell.
 */
export function deviceSpeak(parts: DevicePart[], onOver: () => void, onPart: (index: number) => void = () => {}) {
  if (!hasDevice()) return onOver();
  speechSynthesis.cancel();
  const all = speechSynthesis.getVoices();
  queue = parts.map(({ text, name, role, pitch, isFast }, i) => {
    const chosen = voiceFor(role, all);
    // Some voices run on a server, and your name must not leave this device.
    const line = new SpeechSynthesisUtterance(address(text, chosen?.localService ? name : ''));
    if (chosen) line.voice = chosen;
    line.lang = chosen?.lang.replace('_', '-') ?? 'en-US';
    line.pitch = pitch ?? CASTING[role].pitch;
    line.rate = isFast ? FAST : RATE;
    line.onstart = () => onPart(i);
    return line;
  });
  const last = queue.at(-1)!;
  last.onend = last.onerror = onOver;
  // Some browsers forget to say that a voice has ended.
  const letters = parts.reduce((sum, { text }) => sum + text.length, 0);
  setTimeout(onOver, (letters / SLOWEST + 3) * 1000);
  queue.forEach((line) => speechSynthesis.speak(line));
}
