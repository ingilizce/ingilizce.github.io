/** How a line is pronounced. Lines come ready from build_voice.py; a name is only known here, so it is read as Turkish. */
import { address, callsYou } from '../game/name';

/** Turkish letters in the sounds an English voice knows. Ğ only makes room between vowels. */
const SOUNDS: Record<string, string> = {
  a: 'ɑ', b: 'b', c: 'ʤ', ç: 'ʧ', d: 'd', e: 'ɛ', f: 'f', g: 'ɡ', ğ: '', h: 'h', ı: 'ɪ', i: 'i', j: 'ʒ', k: 'k', l: 'l', m: 'm',
  n: 'n', o: 'ɔ', ö: 'ɜ', p: 'p', q: 'k', r: 'ɹ', s: 's', ş: 'ʃ', t: 't', u: 'u', ü: 'u', v: 'v', w: 'w', x: 'ks', y: 'j', z: 'z',
};
/** English writes these glides as one sound. */
const GLIDES: [RegExp, string][] = [[/ɑj(?![ɑɛɪiɔɜu])/g, 'I'], [/ɛj(?![ɑɛɪiɔɜu])/g, 'A'], [/ɔj(?![ɑɛɪiɔɜu])/g, 'Y']];

const soundOf = (letter: string) => SOUNDS[letter] ?? SOUNDS[letter.normalize('NFD')[0]];

/** Null if the name has letters we cannot read. */
export function soundsOfName(name: string): string | null {
  const words = name.toLocaleLowerCase('tr').normalize('NFC').replaceAll("'", '').split(/[ -]+/).filter(Boolean);
  const said = words.map((word) => {
    const sounds = Array.from(word, soundOf);
    if (sounds.includes(undefined as never)) return null;
    let text = sounds.join('').replace(/(.)\1/gu, '$1');
    for (const [glide, sound] of GLIDES) text = text.replace(glide, sound);
    // Turkish names carry the stress at the end.
    return text.replace(/([ɑɛɪiɔɜuIAY])(?=[^ɑɛɪiɔɜuIAY]*$)/u, 'ˈ$1');
  });
  return said.length === 0 || said.includes(null) ? null : said.join(' ');
}

/** The phonemes of a line, or undefined if it is not one of ours. A name we cannot read is left out. */
export function pronounce(lines: Record<string, string>, text: string, name = ''): string | undefined {
  if (!callsYou(text)) return lines[text];
  const sounds = soundsOfName(name);
  return sounds ? lines[text]?.replace('{name}', () => sounds) : lines[address(text, '')];
}
