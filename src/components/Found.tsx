import { useEffect, useRef } from 'react';
import { findKeyword } from '../game/content';
import { places } from '../game/leaves';
import { puzzleOf } from '../game/practice';
import { isMenuOpen } from '../stores/menu';
import { isKept, useWords, type Find } from '../stores/words';
import { LevelUp } from './Level';
import { Key } from './Pad';
import { Blank, Flip, T } from './text';
import { useGuard } from './useGuard';
import { KIND } from './Words';

type Props = { find: Find; inMenu?: boolean };

/** The leaf you have just found: its card, then a few seconds to put the keyword back into its sentence. In the menu each part is a plank. */
export default function Found(props: Props) {
  const step = !props.find.pieces ? 'card' : isKept(props.find) ? 'kept' : 'puzzle';
  // Each step starts fresh, also its guard against double taps.
  return <Step key={`${props.find.word} ${step}`} step={step} {...props} />;
}

function Step({ find, step, inMenu = false }: Props & { step: 'card' | 'puzzle' | 'kept' }) {
  const { goOn, place } = useWords.getState();
  const { pieces, placed, refused, isAgain, grown, risen } = find;
  const word = findKeyword(find.word);
  const { before, after, parts, glue } = puzzleOf(word);
  const isReady = useGuard();
  const heading = useRef<HTMLParagraphElement>(null);
  const wood = (tone: string) => (inMenu ? tone : undefined);
  const inPlace = parts.slice(0, placed);

  // The pressed button is gone by then, so keyboards and screen readers go on from the words.
  useEffect(() => {
    if (step !== 'card' || inMenu) heading.current?.focus({ preventScroll: true });
  }, [step, inMenu]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() !== inMenu || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const piece = pieces?.[Number(e.key) - 1];
      if (piece) place(piece);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pieces, inMenu, place]);

  return (
    <div className="practice is-leaf">
      <div className="bubble found" data-wood={wood('light')}>
        <p ref={heading} tabIndex={-1} className="who">
          {step === 'card' && (
            <>
              <T en="Written on the leaf" tr="Yaprakta yazan" />{' '}
              <span>
                · {word.level} · <T {...KIND[word.kind]} />
              </span>
            </>
          )}
          {step === 'puzzle' && !isAgain && <T en="Now put it back together" tr="Şimdi parçaları yerine koy" />}
          {step === 'puzzle' && isAgain && <T en="You know this one. Put it together from memory" tr="Bunu biliyorsun. Ezberden bir araya getir" />}
          {step === 'kept' && !isAgain && <T en="The leaf is yours" tr="Yaprak artık senin" />}
          {step === 'kept' && isAgain && <T en="Whole again" tr="Yine tamam" />}
        </p>
        {step !== 'puzzle' && <p className="found-word">{word.text}</p>}
        <p lang="tr">{word.tr}</p>
        {step === 'card' && <Flip text={word.meaning} />}
        {step === 'card' ? (
          <p className="example">“{word.example}”</p>
        ) : (
          <p className="puzzle">
            {before}
            {placed > 0 && <strong>{inPlace.join(glue)}</strong>}
            {step === 'puzzle' && (
              <>
                {placed > 0 && glue}
                <Blank />
              </>
            )}
            {after}
          </p>
        )}
        {step === 'kept' && grown !== null && (
          <p className="grown">
            <T en="A new leaf has grown:" tr="Yeni bir yaprak çıktı:" /> <T {...places[grown].where} />.
          </p>
        )}
        {step === 'kept' && <LevelUp level={risen} />}
        {refused.length > 0 && (
          <p className="sr-only">
            <T en={`Not “${refused.at(-1)}”.`} tr={`“${refused.at(-1)}” değil.`} />
          </p>
        )}
      </div>
      {step === 'puzzle' ? (
        <ol className="practice-options">
          {pieces!.map((piece, i) => {
            const isRefused = refused.includes(piece);
            const isUsed = inPlace.includes(piece);
            return (
              <li key={piece} className={isUsed ? 'used' : undefined}>
                <button
                  type="button"
                  className={isRefused ? 'word-choice refused' : 'word-choice'}
                  data-wood={isUsed ? undefined : wood(isRefused ? 'dark' : 'light')}
                  aria-disabled={isRefused || isUsed}
                  aria-keyshortcuts={`${i + 1}`}
                  onClick={() => isReady() && place(piece)}
                >
                  <span className="number" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{piece}</span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <button type="button" className="primary act" data-wood={wood('teal')} onClick={() => isReady() && goOn()}>
          {step === 'card' ? <T en="Try it" tr="Dene" /> : <T en="Go on" tr="Devam et" />}
          {!inMenu && <Key name="E" />}
        </button>
      )}
    </div>
  );
}
