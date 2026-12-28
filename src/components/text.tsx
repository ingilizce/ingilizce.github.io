import { createContext, useContext, useState } from 'react';
import type { Bilingual } from '../game/schema';

/** True when the visitor wants the interface in Turkish. */
export const Turkish = createContext(false);

const say = (text: Bilingual, turkish: boolean) =>
  turkish ? <span lang="tr">{text.tr}</span> : <span lang="en">{text.en}</span>;

/** Text in the visitor's chosen language. */
export function T(text: Bilingual) {
  return say(text, useContext(Turkish));
}

/** Text that a tap turns into the other language. */
export function Flip({ text }: { text: Bilingual }) {
  const [flipped, setFlipped] = useState(false);
  const turkish = useContext(Turkish) !== flipped;
  return (
    <button type="button" className="flip" onClick={() => setFlipped(!flipped)}>
      {say(text, turkish)} <LanguageTag turkish={turkish} />
    </button>
  );
}

/** Names the language a tap leads to. */
export function LanguageTag({ turkish }: { turkish: boolean }) {
  return (
    <span className="tag">
      <span aria-hidden="true">{turkish ? 'EN' : 'TR'}</span>
      <span className="sr-only">{turkish ? 'Show in English' : 'Show in Turkish'}</span>
    </span>
  );
}
