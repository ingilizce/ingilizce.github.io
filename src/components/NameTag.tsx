import { useEffect, useId, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { MAX_NAME, cleanName } from '../game/name';
import { useName } from '../stores/name';
import { isPadUsed } from '../stores/pad';
import { Key } from './Pad';
import { NameKeys } from './PadKeys';
import { T } from './text';
import { useFixedHeight } from './useFixedHeight';

type Props = { onDone: () => void; inMenu?: boolean; children?: ReactNode };

/** The tag on your chest, with your name to fill in. */
export function NameForm({ onDone, inMenu = false, children }: Props) {
  const { name, setName } = useName.getState();
  const [draft, setDraft] = useState(name);
  const [isWrong, setIsWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useFixedHeight(input);

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    // In the menu an empty tag takes the name off again.
    if (!cleanName(draft) && !(inMenu && !draft.trim())) {
      setIsWrong(true);
      return input.current?.focus();
    }
    setName(draft);
    onDone();
  };
  return (
    <form className="name-form" onSubmit={submit}>
      <div className="name-tag">
        <label htmlFor={id}>
          <T en="Hello, my name is" tr="Merhaba, benim adım" />
        </label>
        <input
          ref={input}
          id={id}
          type="text"
          value={draft}
          maxLength={MAX_NAME}
          autoComplete="given-name"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-invalid={isWrong}
          aria-describedby={`${id}-note`}
          onChange={(e) => {
            setDraft(e.target.value);
            setIsWrong(false);
          }}
        />
      </div>
      <p id={`${id}-note`} className="name-note" role="status">
        {isWrong && <T en="Write your name with letters, please." tr="Adını harflerle yaz lütfen." />}
      </p>
      <NameKeys
        draft={draft}
        onDraft={(next) => {
          setDraft(next);
          setIsWrong(false);
        }}
        field={input}
      />
      <button type="submit" className="primary" data-wood={inMenu ? 'teal' : undefined}>
        {inMenu ? <T en="Save" tr="Kaydet" /> : <T en="Pin it on and go in" tr="Yakana tak ve gir" />}
        <Key pad="x" />
      </button>
      {children}
    </form>
  );
}

/** Asked once, on the way in. */
export default function NameTag({ onDone }: { onDone: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // On a phone the keyboard would jump up over the words, so there a tap opens it.
    const hasKeys = matchMedia('(pointer: fine)').matches && !isPadUsed();
    (hasKeys ? document.querySelector<HTMLElement>('.name-tag input') : heading.current)?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="opening naming">
      <h1 ref={heading} tabIndex={-1}>
        <T en="First, your name tag" tr="Önce yaka kartın" />
      </h1>
      <p>
        <T en="Greta from HR is making it. What should your colleagues call you?" tr="Kartını İK’dan Greta hazırlıyor. İş arkadaşların sana ne desin?" />
      </p>
      <NameForm onDone={onDone}>
        <button
          type="button"
          className="plain"
          onClick={() => {
            useName.getState().setName('');
            onDone();
          }}
        >
          <T en="Go in without a name" tr="Adını yazmadan gir" />
        </button>
      </NameForm>
      <p className="small">
        <T en="Your name stays on this device. You can change it in the menu." tr="Adın bu cihazdan çıkmaz. Menüden değiştirebilirsin." />
      </p>
    </div>
  );
}
