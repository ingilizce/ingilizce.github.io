import '../styles/ask.css';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { lessonOf, MAX_QUESTIONS } from '../game/ask';
import type { AskQuestion, AskRound } from '../game/types';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import Icon from './Icon';
import { Key } from './Pad';
import { Flip, T } from './text';
import { useGuard } from './useGuard';
import { restingScroll } from './useRestingScroll';

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The answer is in the picture, and with all the notes one may have scrolled away from it. */
export const lookUp = () => window.scrollTo({ top: restingScroll(), behavior: isStill() ? 'auto' : 'smooth' });
const ICON = { useful: 'right', trap: 'wrong', idle: 'almost' } as const;

const useSpeaker = (round: AskRound) => useGame((s) => s.situation!.cast.find((member) => member.id === round.speaker)!);

/** Each step starts here for keyboards and screen readers, as a round does. */
export function Heading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <h2 ref={heading} tabIndex={-1} className="question">
      {children}
    </h2>
  );
}

/** What was said so far stays here, because the picture shows only the last exchange. */
function Notes({ round, asked }: { round: AskRound; asked: AskQuestion[] }) {
  const { name, seat } = useSpeaker(round);
  return (
    <ul className="notes">
      <li data-seat={seat}>
        <b>{name}:</b>
        <Flip text={round.line} />
      </li>
      {asked.map(({ id, kind, note }) => (
        <li key={id} data-kind={kind}>
          <Icon name={ICON[kind]} />
          <div>
            <Flip text={note} />
            {kind === 'trap' && (
              <p className="notes-price">
                <T en={`${name} cools a little.`} tr={`${name} biraz soğudu.`} />
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

type ListProps = { items: { id: string; text: string }[]; onPick: (id: string) => void; other: ReactNode; onOther: (() => void) | null };

/** What you can say now, and the way to the other step. */
function List({ items, onPick, other, onOther }: ListProps) {
  const isReady = useGuard();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const item = items[Number(e.key) - 1];
      if (item) onPick(item.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, onPick]);

  return (
    <>
      <ol className="choices">
        {items.map(({ id, text }, i) => (
          <li key={id}>
            <button type="button" className="choice" aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && onPick(id)}>
              <span className="number" aria-hidden="true">
                {i + 1}
              </span>
              <span>{text}</span>
            </button>
          </li>
        ))}
      </ol>
      {onOther && (
        <div className="actions">
          <button type="button" className="primary primary--quiet" onClick={() => isReady() && onOther()}>
            {other}
            <Key pad="x" />
          </button>
        </div>
      )}
    </>
  );
}

/** Two steps: ask up to two questions, then promise something. One may go straight to the second, and back while a question is left. */
export default function Ask({ round }: { round: AskRound }) {
  const asked = useGame((s) => s.asked);
  const { ask, commit } = useGame.getState();
  const { name } = useSpeaker(round);
  const [isDeciding, setIsDeciding] = useState(false);
  const canAsk = asked.length < MAX_QUESTIONS;
  const isAsking = canAsk && !isDeciding;
  /** Each step starts afresh. The heading and the list are neighbours, so they need keys of their own. */
  const step = `${isAsking ? 'ask' : 'promise'}-${asked.length}`;

  useEffect(() => {
    if (asked.length > 0) lookUp();
  }, [asked.length]);

  return (
    <>
      <Heading key={`${step}-heading`}>
        {!isAsking ? (
          <T en={`What do you promise ${name}?`} tr={`${name} cevap bekliyor. Neye söz veriyorsun?`} />
        ) : asked.length > 0 ? (
          <T en={`One more question for ${name}?`} tr={`${name} dinliyor. Bir soru daha?`} />
        ) : (
          <T en={`What do you ask ${name} first? Two questions at most.`} tr={`${name} senden söz bekliyor. Önce ne sorarsın? En fazla iki soru.`} />
        )}
      </Heading>
      <div className="intent">
        <Flip text={round.aim} />
      </div>
      {asked.length > 0 && <Notes round={round} asked={asked} />}
      {isAsking ? (
        <List
          key={`${step}-list`}
          items={round.questions.filter((question) => !asked.includes(question)).map(({ id, said }) => ({ id, text: said[0] }))}
          onPick={ask}
          other={<T en="Answer now" tr="Hemen cevap ver" />}
          onOther={() => setIsDeciding(true)}
        />
      ) : (
        <List
          key={`${step}-list`}
          items={round.commitments}
          onPick={commit}
          other={<T en="Ask first" tr="Önce sor" />}
          onOther={canAsk ? () => setIsDeciding(false) : null}
        />
      )}
    </>
  );
}

/** Under the verdict, where other rounds show their phrase: the question that would have told you, or two worth keeping. */
export function Lesson({ round, answer }: { round: AskRound; answer: string }) {
  const asked = useGame((s) => s.asked);
  const { title, questions, isNews } = lessonOf(round, asked, answer);
  useEffect(() => void lookUp(), []);
  return (
    <div className="phrase lesson">
      <p>
        <T {...title} />
      </p>
      {questions.map(({ id, said, note, why }) => (
        <div key={id}>
          <p className="phrase-text">{said[0]}</p>
          {isNews && (
            <p className="note">
              <T {...note} />
            </p>
          )}
          {why && <Flip text={why} />}
        </div>
      ))}
    </div>
  );
}
