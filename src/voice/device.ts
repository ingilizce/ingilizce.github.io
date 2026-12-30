/** The browser's own voices. They speak until Kitten is ready, and where it cannot run. */
import { address } from '../game/name';

export type Role = 'left' | 'middle' | 'right' | 'you';
export type DevicePart = { text: string; name: string; role: Role; pitch?: number };

const RATE = 0.92;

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

export function deviceSpeak(parts: DevicePart[]) {
  if (!hasDevice()) return;
  speechSynthesis.cancel();
  const all = speechSynthesis.getVoices();
  queue = parts.map(({ text, name, role, pitch }) => {
    const chosen = voiceFor(role, all);
    // Some voices run on a server, and your name must not leave this device.
    const line = new SpeechSynthesisUtterance(address(text, chosen?.localService ? name : ''));
    if (chosen) line.voice = chosen;
    line.lang = chosen?.lang.replace('_', '-') ?? 'en-US';
    line.pitch = pitch ?? CASTING[role].pitch;
    line.rate = RATE;
    return line;
  });
  queue.forEach((line) => speechSynthesis.speak(line));
}
