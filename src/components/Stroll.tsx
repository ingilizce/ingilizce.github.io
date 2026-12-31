import { useEffect, useRef } from 'react';
import { personOf } from '../game/errands';
import { byeOf, chosenIn, findStroll, isYours, lineOf, repliesTo, stageOf, wayOf, wordsOf, type Talk } from '../game/stroll';
import { isMenuOpen } from '../stores/menu';
import { isWaiting, useStroll, type Strolling } from '../stores/stroll';
import Pages from './Pages';
import { Key } from './Pad';
import { Flip, T } from './text';
import { useGuard } from './useGuard';
import { useReadOn } from './useReadOn';
import '../styles/errands.css';
import '../styles/overhear.css';
import '../styles/stroll.css';

type Props = { now: Strolling; inMenu?: boolean };

/** A neighbour asks you to walk with them, and you keep the talk alive on the way. In the menu each part is a plank, and you read the walk. */
export default function Stroll({ now, inMenu = false }: Props) {
  const { id, talk } = now;
  // Each step starts fresh, also its guard against double taps.
  return talk ? <Step key={`${id} ${talk.step} ${talk.said.length}`} now={now} talk={talk} inMenu={inMenu} /> : <Offer key={id} now={now} inMenu={inMenu} />;
}

/** The pressed button is gone by then, so keyboards and screen readers go on from the words. */
function useHeading() {
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return heading;
}

function Offer({ now, inMenu }: Required<Props>) {
  const { accept, decline } = useStroll.getState();
  const { who, to, ask } = findStroll(now.id);
  const isReady = useGuard();
  const heading = useHeading();
  const wood = (tone: string) => (inMenu ? tone : undefined);
  return (
    <div className="practice overhear stroll shows-face">
      <div className="bubble" data-wood={wood('light')}>
        <p ref={heading} tabIndex={-1} className="who">
          <strong>{personOf(who).name}</strong>{' '}
          <span>
            · <T {...to} />
          </span>
        </p>
        <Flip text={ask.say} />
      </div>
      <div className="practice-actions">
        <button type="button" className="primary" data-wood={wood('teal')} onClick={() => isReady() && accept()}>
          <T en="Walk along" tr="Birlikte yürü" />
          <Key name="E" />
        </button>
        <button type="button" className="primary primary--quiet" data-wood={wood('dark')} data-back onClick={() => isReady() && decline()}>
          <T en="Not now" tr="Şimdi olmaz" />
        </button>
      </div>
    </div>
  );
}

function Step({ now, talk, inMenu }: Required<Props> & { talk: Talk }) {
  const { answer, goOn, excuse, leave } = useStroll.getState();
  const { who, to } = findStroll(now.id);
  const { name } = personOf(who);
  const { options, isMoving, isApart } = now;
  const isReady = useGuard();
  const heading = useHeading();
  const replies = talk.step === 'starting' ? null : repliesTo(talk);
  const kind = chosenIn(talk);
  const chosen = kind && replies![kind];
  const isOpen = talk.step === 'asked' || talk.step === 'leaving';
  const canExcuse = talk.step === 'answered';
  const stage = stageOf(talk);
  const way = inMenu ? wayOf(talk) : null;
  const bye = byeOf(talk);
  const wood = (tone: string) => (inMenu ? tone : undefined);
  const card = useRef<HTMLDivElement>(null);
  const readOn = useReadOn(card, inMenu);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() !== inMenu || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = isOpen ? options[Number(e.key) - 1] : undefined;
      if (option) answer(option);
      else if (e.code === 'KeyG' && canExcuse) excuse();
      // In the forest the rabbit listens to this key.
      else if (e.code === 'KeyE' && inMenu) talk.step === 'parted' ? leave() : goOn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const hasYours = isOpen || (chosen && !isMoving);
  return (
    <div ref={card} className={`practice overhear stroll shows-face ${hasYours ? 'practice--sides' : ''} ${isMoving ? 'is-moving' : ''}`}>
      <div className="them">
        <div className="bubble" data-wood={wood('light')}>
          <p ref={heading} tabIndex={-1} className="who">
            <strong>{name}</strong>{' '}
            <span>
              · <T {...to} />
            </span>
          </p>
          {way && (
            <p className="stroll-stage">
              <T {...way} />
            </p>
          )}
          {talk.step === 'starting' ? (
            <p className="stroll-stage">
              <T en="You set out together." tr="Birlikte yola çıkıyorsunuz." />
            </p>
          ) : (
            <Flip text={lineOf(talk)} />
          )}
          {bye && <Flip text={bye} />}
          {stage && !isApart && (
            // Also in the forest: from behind, one sees the distance but not the face.
            <p className="stroll-stage">
              <T {...stage} />
            </p>
          )}
          {isApart && !inMenu && (
            <p className="stroll-stage">
              <T en={`${name} is waiting for you.`} tr={`${name} seni bekliyor.`} />
            </p>
          )}
        </div>
      </div>
      {/* Once you walk on, there is something to look at. */}
      {chosen && !isMoving && (
        <div className="you">
          <div className="bubble bubble--you" data-wood={wood('pale')}>
            <Pages className="lesson">
              <p className="said">
                <span className={isYours(chosen) ? undefined : 'crossed'}>{wordsOf(chosen)}</span>
              </p>
              <Flip text={chosen.why} />
              {kind !== 'good' && (
                <p>
                  {bye ? <T en="A good way out:" tr="İyi bir veda:" /> : <T en="This keeps it alive:" tr="Sohbeti canlı tutan cevap:" />} <strong>{wordsOf(replies!.good)}</strong>
                </p>
              )}
            </Pages>
          </div>
        </div>
      )}
      {isOpen && (
        <div className="you">
          <Pages inMenu={inMenu} className="errand-options">
            {options.map((option, i) => (
              <button key={option} type="button" className="word-choice" data-wood={wood('light')} aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && answer(option)}>
                <span className="number" aria-hidden="true">
                  {i + 1}
                </span>
                <span>{wordsOf(replies![option])}</span>
              </button>
            ))}
          </Pages>
        </div>
      )}
      {!isOpen && (
        <div className="practice-actions">
          <button type="button" className="primary" data-wood={wood('teal')} onClick={() => isReady() && !readOn() && (isWaiting(talk) ? goOn() : leave())}>
            {isWaiting(talk) ? <T en="Go on" tr="Devam et" /> : <T en="Bye!" tr="Görüşürüz!" />}
            <Key name="E" />
          </button>
          {canExcuse && (
            <button type="button" className="primary primary--quiet" data-wood={wood('dark')} aria-keyshortcuts="g" data-back onClick={() => isReady() && excuse()}>
              <T en="I have to go" tr="Gitmem lazım" />
              <Key name="G" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
