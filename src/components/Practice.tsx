import { useEffect, useRef } from 'react';
import { findKeyword, folk } from '../game/content';
import { explain } from '../game/practice';
import { isMenuOpen } from '../stores/menu';
import { sceneOf, useWords, type Practice as Current } from '../stores/words';
import { Flip, T } from './text';
import { useGuard } from './useGuard';

type Props = { practice: Current; inMenu?: boolean };

/** A neighbour says something, and one of your keywords completes the answer. In the menu each part is a plank. */
export default function Practice(props: Props) {
  // A new exchange starts fresh, also its guard against double taps.
  return <Exchange key={`${props.practice.word} ${props.practice.who}`} {...props} />;
}

function Exchange({ practice, inMenu = false }: Props) {
  const { answer, practise, stop } = useWords.getState();
  const { options, who } = practice;
  const { word, use, isRight, reaction } = sceneOf(practice);
  const one = folk.find(({ id }) => id === who)!;
  const isReady = useGuard();
  const heading = useRef<HTMLParagraphElement>(null);
  const isAnswered = practice.answer !== null;
  const [before, after] = use.reply.split('___');
  const wood = (tone: string) => (inMenu ? tone : undefined);

  // The pressed button is gone by then, so keyboards and screen readers go on from the words.
  useEffect(() => heading.current?.focus({ preventScroll: true }), [isAnswered]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() !== inMenu || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = options[Number(e.key) - 1];
      if (option) answer(option);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, inMenu, answer]);

  return (
    <div className="practice">
      <div className="bubble" data-wood={wood('light')}>
        <p ref={heading} tabIndex={-1} className="who">
          <strong>{one.name}</strong>{' '}
          <span>
            <T {...one.role} />
          </span>
        </p>
        <Flip key={isAnswered ? 'reaction' : 'line'} text={isAnswered ? reaction : use.line} />
      </div>
      <div className="bubble bubble--you" data-wood={wood('pale')}>
        <p>
          {before}
          {isAnswered ? (
            <strong className={isRight ? undefined : 'crossed'}>{findKeyword(practice.answer!).text}</strong>
          ) : (
            <span className="blank">
              <span className="sr-only">blank</span>
            </span>
          )}
          {after}
        </p>
        {isAnswered && (
          <div className="lesson">
            {!isRight && (
              <>
                <Flip text={explain(findKeyword(practice.answer!))} />
                <p>
                  <T en="You needed" tr="Doğrusu" /> <strong>{word.text}</strong>.
                </p>
              </>
            )}
            <Flip text={word.meaning} />
          </div>
        )}
      </div>
      {isAnswered ? (
        <div className="practice-actions">
          <button type="button" className="primary" data-wood={wood('teal')} onClick={() => isReady() && practise(who)}>
            <T en="Go on" tr="Devam et" />
          </button>
          <button type="button" className="primary primary--quiet" data-wood={wood('dark')} onClick={stop}>
            <T en="Done" tr="Bu kadar" />
          </button>
        </div>
      ) : (
        <ol className="practice-options">
          {options.map((id, i) => (
            <li key={id}>
              <button type="button" className="word-choice" data-wood={wood('light')} aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && answer(id)}>
                <span className="number" aria-hidden="true">
                  {i + 1}
                </span>
                <span>{findKeyword(id).text}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
