/** Your name, and the lines that call you by it. In the content it is always written `, {name}`. Pure. */

export const MAX_NAME = 16;
const CALL = ', {name}';

/** Letters only, so that it can be said. Empty if nothing usable is left. */
export function cleanName(raw: string): string {
  const letters = raw
    .normalize('NFC')
    .replaceAll('’', "'")
    .replace(/[^\p{L}\p{M}' -]/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/^[' -]+/, '');
  const short = Array.from(letters).slice(0, MAX_NAME).join('').replace(/[' -]+$/, '');
  return short.replace(/(^|[ -])(\p{Ll})/gu, (_, before, letter) => before + letter.toLocaleUpperCase('tr'));
}

export const callsYou = (text: string) => text.includes(CALL);

/** The line as it is shown. Without a name it is the same line, and nobody is called anything. */
export const address = (text: string, name: string) => text.replace(CALL, () => (name ? `, ${name}` : ''));
