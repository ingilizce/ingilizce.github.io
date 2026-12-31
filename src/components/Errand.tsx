import { useEffect, useRef } from 'react';
import { findErrand, people, personOf } from '../game/errands';
import { answersOf, isFor, useErrands, type Carry } from '../stores/errands';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import { useWords } from '../stores/words';
import { tableSituation, useWorld } from '../stores/world';
import Icon from './Icon';
import Pages from './Pages';
import { Key } from './Pad';
import { Flip, T } from './text';
import { useGuard } from './useGuard';
import { useReadOn } from './useReadOn';
import '../styles/errands.css';

type Props = {
  errand: Carry;
  /** In the menu each part is a plank, and nobody has to walk. */
  inMenu?: boolean;
};

/** A neighbour asks you a favour, or somebody gets what you carry and waits for an answer. */
export default function Errand(props: Props) {
  const { id, step } = props.errand;
  // Each step starts fresh, also its guard against double taps.
  return step === 'offered' ? <Offer key={id} {...props} /> : <Delivery key={`${id} ${step}`} {...props} />;
}

/** The pressed button is gone by then, so keyboards and screen readers go on from the words. */
function useHeading() {
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return heading;
}

function Offer({ errand, inMenu = false }: Props) {
  const { accept, deliver, drop } = useErrands.getState();
  const { from, ask, item } = findErrand(errand.id);
  const isReady = useGuard();
  const heading = useHeading();
  const wood = (tone: string) => (inMenu ? tone : undefined);
  const take = () => {
    if (!isReady()) return;
    accept();
    if (inMenu) deliver();
  };
  return (
    <div className="practice">
      <div className="bubble" data-wood={wood('light')}>
        <p ref={heading} tabIndex={-1} className="who">
          <strong>{personOf(from).name}</strong>{' '}
          <span>
            · <T {...item} />
          </span>
        </p>
        <Flip text={ask.say} />
      </div>
      <div className="practice-actions">
        <button type="button" className="primary" data-wood={wood('teal')} onClick={take}>
          <T en="I'll take it" tr="Götürürüm" />
        </button>
        <button type="button" className="primary primary--quiet" data-wood={wood('dark')} data-back onClick={() => isReady() && drop()}>
          <T en="Not now" tr="Şimdi olmaz" />
        </button>
      </div>
    </div>
  );
}

function Delivery({ errand, inMenu = false }: Props) {
  const { answer, leave } = useErrands.getState();
  const { from, to, line, item } = findErrand(errand.id);
  const { right, chosen } = answersOf(errand);
  const { options } = errand;
  const isReady = useGuard();
  const heading = useHeading();
  const wood = (tone: string) => (inMenu ? tone : undefined);
  const neighbour = personOf(from).name;
  const card = useRef<HTMLDivElement>(null);
  const readOn = useReadOn(card, inMenu);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() !== inMenu || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = options[Number(e.key) - 1];
      if (option) answer(option);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, inMenu, answer]);

  const goBack = () => {
    if (!isReady() || readOn()) return;
    leave();
    if (inMenu) useWorld.getState().talkTo(from);
  };
  return (
    <div ref={card} className="practice practice--sides">
      <div className="them">
        <div className="bubble" data-wood={wood('light')}>
          <p ref={heading} tabIndex={-1} className="who">
            <strong>{personOf(to).name}</strong>{' '}
            <span>
              · <T {...item} />
            </span>
          </p>
          <Flip text={chosen ? chosen.reaction : line.say} />
        </div>
      </div>
      {chosen ? (
        <>
          <div className="you">
            <div className="bubble bubble--you" data-wood={wood('pale')}>
              <Pages className="lesson">
                <p className="said">
                  <span className={chosen.isRight ? undefined : 'crossed'}>{chosen.text}</span>
                </p>
                <Flip text={chosen.why} />
                {!chosen.isRight && (
                  <p>
                    <T en="You needed:" tr="Doğrusu:" /> <strong>{right.text}</strong>
                  </p>
                )}
                {!inMenu && (
                  <p>
                    <T en={`${neighbour} would like to hear how it went.`} tr={`${neighbour} nasıl geçtiğini merak ediyor.`} />
                  </p>
                )}
              </Pages>
            </div>
          </div>
          <div className="practice-actions">
            <button type="button" className="primary" data-wood={wood('teal')} onClick={goBack}>
              {inMenu ? <T en={`Back to ${neighbour}`} tr={`${people[from].dative} dön`} /> : <T en="Go on" tr="Devam et" />}
            </button>
          </div>
        </>
      ) : (
        <div className="you">
          <Pages inMenu={inMenu} className="errand-options">
            {options.map((text, i) => (
              <button key={text} type="button" className="word-choice" data-wood={wood('light')} aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && answer(text)}>
                <span className="number" aria-hidden="true">
                  {i + 1}
                </span>
                <span>{text}</span>
              </button>
            ))}
          </Pages>
        </div>
      )}
    </div>
  );
}

/** The words of the button that hands it over. */
export function GiveTo({ errand }: { errand: Carry }) {
  const { to } = findErrand(errand.id);
  return <T en={`Give it to ${personOf(to).name}`} tr={`${people[to].dative} ver`} />;
}

/** At the table the meeting stays one key away, also with something in your hands. */
export function JoinToo() {
  const join = () => useGame.getState().openBriefing(tableSituation.id);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyJ' || isMenuOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      join();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <button type="button" className="primary primary--quiet act act--second" onClick={join}>
      <T en="Join the meeting" tr="Toplantıya katıl" />
      <Key name="J" />
    </button>
  );
}

/** What you carry, for whom and where they are, in sight while you walk. */
export function Carried() {
  const errand = useErrands((s) => s.errand);
  const isHere = useWorld((s) => isFor(errand, s.near));
  // On a phone, the card of a leaf needs the room.
  const isBusy = useWords((s) => !!s.find || !!s.practice);
  const isShown = errand?.step === 'carried' && !isHere && !isBusy;
  const one = errand && findErrand(errand.id);
  return (
    <div role="status" className="carried-place">
      {isShown && one && (
        <div className="carried">
          <p>
            <strong>
              <T {...one.item} />
            </strong>
            <span>
              <T en={`For ${personOf(one.to).name}`} tr={people[one.to].dative} />, <T {...people[one.to].where} />
            </span>
          </p>
          <button type="button" onClick={useErrands.getState().drop}>
            <Icon name="wrong" />
            <span className="sr-only">
              <T en="Drop this errand" tr="Bu işi bırak" />
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
