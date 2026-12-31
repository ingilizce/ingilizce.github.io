import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { gapsOf } from '../game/recall';
import type { Round } from '../game/types';
import { useGame } from '../stores/game';
import { isPadUsed } from '../stores/pad';
import '../styles/recall.css';
import { Key } from './Pad';
import { RecallKeys } from './PadKeys';
import { T } from './text';
import { useFixedHeight } from './useFixedHeight';
import { useGuard } from './useGuard';

type RecallRound = Extract<Round, { kind: 'recall' }>;

/** Longer than any phrase, short enough for a subtitle. */
const MAX_LENGTH = 120;

/** You know this one: type it. The first letter of each word is all you see. */
export default function Recall({ round }: { round: RecallRound }) {
  const phrase = useGame((s) => s.situation!.phrases.find((p) => p.id === round.phraseId)!);
  const revealed = useGame((s) => s.revealed);
  const { recall, hint, giveUp } = useGame.getState();
  const [draft, setDraft] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const isReady = useGuard();
  const id = useId();
  useFixedHeight(field);

  // On a phone the keyboard would jump up over the words, so there a tap opens it.
  useEffect(() => {
    if (matchMedia('(pointer: fine)').matches && !isPadUsed()) field.current?.focus({ preventScroll: true });
  }, []);

  const gaps = gapsOf(phrase.text, revealed);
  const isAllShown = gaps.every((gap) => gap.isOpen);
  const say = () => isReady() && recall(draft);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!e.repeat) say();
  };

  return (
    <div className="recall">
      <div id={`${id}-intent`} className="recall-intent">
        <p lang="tr">{round.intent.tr}</p>
        <p lang="en" className="recall-meaning">
          {round.intent.en}
        </p>
      </div>
      <p id={`${id}-gaps`} className="recall-gaps" lang="en">
        {gaps.map(({ text, isOpen, letters }, i) => (
          <span key={i}>
            <span aria-hidden={!isOpen} data-shown={revealed.includes(i) || undefined}>
              {text}
            </span>
            {!isOpen && <span className="sr-only">{`${text[0]}, ${letters} letters`}</span>}{' '}
          </span>
        ))}
      </p>
      <textarea
        ref={field}
        className="recall-field"
        lang="en"
        rows={2}
        value={draft}
        maxLength={MAX_LENGTH}
        aria-label="Your answer"
        aria-describedby={`${id}-intent ${id}-gaps`}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="sentences"
        spellCheck={false}
        enterKeyHint="send"
        onChange={(e) => setDraft(e.target.value.replaceAll('\n', ' '))}
        onKeyDown={onKeyDown}
      />
      <RecallKeys draft={draft} gaps={gaps} onDraft={setDraft} field={field} />
      <div className="recall-actions">
        <button type="button" className="primary" aria-disabled={!draft.trim()} onClick={say}>
          <T en="Say it" tr="Söyle" />
          <Key pad="x" />
        </button>
        <button
          type="button"
          className="primary primary--quiet"
          aria-disabled={isAllShown}
          // The field keeps the focus, so the keyboard of a phone stays open.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => hint(draft)}
        >
          <T en="Show a word" tr="Bir kelime göster" />
          <Key pad="y" />
        </button>
        <button type="button" className="plain" onClick={() => isReady() && giveUp()}>
          <T en="I don’t remember" tr="Hatırlamıyorum" />
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {revealed.length > 0 && `Hint: ${gaps[revealed.at(-1)!].text}`}
      </p>
    </div>
  );
}
