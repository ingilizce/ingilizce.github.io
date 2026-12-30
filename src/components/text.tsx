import { createContext, useContext, useState } from 'react';
import { address } from '../game/name';
import type { Bilingual } from '../game/schema';
import { useName } from '../stores/name';

/** True when the visitor wants the interface in Turkish. */
export const Turkish = createContext(false);

/** One language of a text. Everything people say is shown through this, so that they call you by your name. */
export function Say({ text, turkish }: { text: Bilingual; turkish: boolean }) {
  const name = useName((s) => s.name);
  return turkish ? <span lang="tr">{address(text.tr, name)}</span> : <span lang="en">{address(text.en, name)}</span>;
}

/** Text in the visitor's chosen language. */
export function T(text: Bilingual) {
  return <Say text={text} turkish={useContext(Turkish)} />;
}

/** Text that a tap turns into the other language. */
export function Flip({ text }: { text: Bilingual }) {
  const [flipped, setFlipped] = useState(false);
  const turkish = useContext(Turkish) !== flipped;
  return (
    <button type="button" className="flip" onClick={() => setFlipped(!flipped)}>
      <Say text={text} turkish={turkish} /> <LanguageTag turkish={turkish} />
    </button>
  );
}

/** A hole in a sentence. Made of letters, so that it can also be carved. */
export function Blank() {
  return (
    <span className="blank">
      <span aria-hidden="true">_____</span>
      <span className="sr-only">blank</span>
    </span>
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
