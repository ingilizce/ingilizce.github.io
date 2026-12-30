import '../styles/tune.css';
import { useEffect, useRef, useState } from 'react';
import { chosenIn, describeFace, faceFor, modelFor, piecesOf, sentenceOf, type Face } from '../game/tune';
import type { TuneRound } from '../game/types';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import { Heading, lookUp } from './Ask';
import Icon from './Icon';
import { Listener } from './Room';
import { Key } from './Pad';
import { Flip, T } from './text';
import { useGuard } from './useGuard';

/** Screen readers hear the result once the pieces have been left alone for this long, in milliseconds. */
const PAUSE = 600;

const useListener = (round: TuneRound) => useGame((s) => s.situation!.cast.find((member) => member.id === round.speaker)!);

const FEATURES: Record<Face, string> = {
  hurt: 'M7 8.2l3.2 1.6M17 8.2l-3.2 1.6M8.5 12v.1M15.5 12v.1M8.5 17.2c2-1.9 5-1.9 7 0',
  listening: 'M7.2 8.4h2.6M14.2 8.4h2.6M8.5 11.6v.1M15.5 11.6v.1M8.3 15.4c2.1 1.8 5.3 1.8 7.4 0',
  lost: 'M7 9.4h3M14 7l3-.8M8.5 11.8v.1M15.5 11.8v.1M9 16.4l6-.8',
};

/** The face in small, for when the picture is out of sight or there is none. */
function SmallFace({ face }: { face: Face }) {
  return (
    <svg className="small-face" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" />
      <path d={FEATURES[face]} />
    </svg>
  );
}

/** Switch the pieces on and off, watch the listener, and say it when you are happy. */
export default function Tune({ round }: { round: TuneRound }) {
  const on = useGame((s) => s.pieces);
  const { toggle, say } = useGame.getState();
  const { name, seat } = useListener(round);
  const isReady = useGuard();
  const untouched = useRef(on);
  const [heard, setHeard] = useState<{ text: string; face: Face } | null>(null);

  const pieces = piecesOf(round);
  const text = sentenceOf(round, on);
  const face = faceFor(round, on);

  useEffect(() => {
    if (on === untouched.current) return;
    const timer = setTimeout(() => setHeard({ text, face }), PAUSE);
    return () => clearTimeout(timer);
  }, [on]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const piece = pieces[Number(e.key) - 1];
      if (piece) toggle(piece.id);
      // On a button, Enter presses that button.
      if (e.key !== 'Enter' || (e.target as Element).closest?.('button, a')) return;
      e.preventDefault();
      if (isReady()) say();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [round]);

  return (
    <div className="tune">
      <Heading>
        <T en={`Answer ${name}. Switch the pieces on and off. You want to say:`} tr={`${name} cevap bekliyor. Parçaları aç, kapat. Demek istediğin:`} />
      </Heading>
      <div className="intent">
        <Flip text={round.intent} />
      </div>

      <div className="tune-parts" role="group" aria-label="Pieces of your sentence" aria-describedby="tune-help">
        {round.sentence.map((part, i) =>
          typeof part === 'string' ? (
            <span key={i}>{part}</span>
          ) : (
            <button
              key={part.id}
              type="button"
              className="piece"
              aria-pressed={on.includes(part.id)}
              aria-keyshortcuts={`${pieces.indexOf(part) + 1}`}
              // The focus stays where it was, so that Enter still says the sentence after a click.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggle(part.id)}
            >
              <span className="number" aria-hidden="true">
                {pieces.indexOf(part) + 1}
              </span>
              <span>{part.text}</span>
            </button>
          ),
        )}
      </div>

      <div className="tune-result">
        {/* The longest version keeps its place, so that no button moves under a finger. */}
        <div className="tune-text">
          <p>{text}</p>
          <p aria-hidden="true">{sentenceOf(round, pieces.map((piece) => piece.id))}</p>
        </div>

        <div className="tune-face" data-seat={seat}>
          <SmallFace face={face} />
          <p>
            <T {...describeFace(face, name)} />
          </p>
        </div>
      </div>

      <p className="tune-note">
        <T
          en="The face shows how hard it sounds, not whether every piece fits."
          tr="Yüz ne kadar sert duyulduğunu gösterir, her parçanın yerinde olup olmadığını değil."
        />
      </p>

      <Listener id={round.speaker} />

      <div className="actions">
        <button type="button" className="primary" onClick={() => isReady() && say()}>
          <T en="Say it" tr="Söyle" />
          <Key pad="x" />
        </button>
      </div>

      <p id="tune-help" className="sr-only">
        Number keys switch a piece on or off. Enter says the sentence.
      </p>
      {/* Two regions: the face is read only when it changes. */}
      <p className="sr-only" aria-live="polite">
        {heard && `Your sentence: ${heard.text}`}
      </p>
      <p className="sr-only" aria-live="polite">
        {heard && <T {...describeFace(heard.face, name)} />}
      </p>
    </div>
  );
}

/** Under the verdict, where other rounds show their phrase: your sentence, one that lands well, and what your pieces did. */
export function Tuned({ round, answer, isGood }: { round: TuneRound; answer: string; isGood: boolean }) {
  const chosen = chosenIn(round, useGame((s) => s.pieces));
  useEffect(() => void lookUp(), []);
  return (
    <div className="phrase tuned">
      <div>
        <p>
          <T en="You said:" tr="Senin cümlen:" />
        </p>
        <p className={isGood ? 'phrase-text' : 'tuned-mine'}>{answer}</p>
      </div>
      <div>
        <p>{isGood ? <T en="This lands well, too:" tr="Şu da iyi olurdu:" /> : <T en="This lands better:" tr="Şu daha iyi olurdu:" />}</p>
        <p className={isGood ? 'tuned-mine' : 'phrase-text'}>{modelFor(round, answer)}</p>
      </div>
      {chosen.length === 0 ? (
        <p>
          <T en="You used no pieces, only the plain sentence." tr="Hiç parça kullanmadın, cümleyi yalın hâliyle söyledin." />
        </p>
      ) : (
        <ul className="tuned-pieces">
          {chosen.map(({ id, text, kind, does }) => (
            <li key={id} data-kind={kind}>
              <strong>
                {kind === 'spoiler' && <Icon name="almost" />}
                {text.replace(/^[,:] /, '')}
              </strong>
              <Flip text={does} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
