import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { MEETING, helloLine, stick, tableSituation, useWorld } from '../stores/world';
import { folk } from '../game/content';
import { useGame } from '../stores/game';
import Icon from './Icon';
import Places from './Places';
import { Flip, T } from './text';

/** The title over the forest, before you walk in. */
function Opening({ onPlaces }: { onPlaces: () => void }) {
  const { enter } = useWorld.getState();
  const hasFailed = useWorld((s) => s.hasFailed);
  const openBriefing = useGame((s) => s.openBriefing);
  return (
    <div className="opening">
      <h1>
        <span>Practise hard conversations in English.</span>
        <span className="in-turkish" lang="tr">
          Zor konuşmaların provasını İngilizce yap.
        </span>
      </h1>
      <p>
        <T
          en="You are a rabbit with a job and a tie. Walk through the forest, find your colleagues, and say what you think without losing them."
          tr="İşi gücü olan, kravatlı bir tavşansın. Ormanda dolaş, iş arkadaşlarını bul ve ne düşündüğünü onları küstürmeden söyle."
        />
      </p>
      <div className="opening-actions">
        {!hasFailed && (
          <button type="button" className="primary" onClick={enter}>
            <T en="Enter the forest" tr="Ormana gir" />
          </button>
        )}
        <button
          type="button"
          className={hasFailed ? 'primary' : 'primary primary--quiet'}
          onClick={() => openBriefing(tableSituation.id)}
        >
          <T en="Go straight to the meeting" tr="Doğrudan toplantıya geç" />
        </button>
        <button type="button" className="plain" onClick={onPlaces}>
          <T en="All places and your progress" tr="Bütün yerler ve ilerlemen" />
        </button>
      </div>
      <p className="small">
        <T en="A meeting takes about 5 minutes. Free, no account." tr="Bir toplantı yaklaşık 5 dakika. Ücretsiz, üyelik yok." />
      </p>
    </div>
  );
}

const REACH = 44;

/** For thumbs: push it the way you want to go. */
function Stick() {
  const knob = useRef<HTMLSpanElement>(null);
  const pointer = useRef<number | null>(null);
  const set = (x: number, y: number) => {
    const far = Math.max(1, Math.hypot(x, y) / REACH);
    stick.x = x / far / REACH;
    stick.y = -y / far / REACH;
    knob.current!.style.transform = `translate(${x / far}px, ${y / far}px)`;
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    const box = e.currentTarget.getBoundingClientRect();
    set(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2);
  };
  const release = () => {
    pointer.current = null;
    set(0, 0);
  };
  useEffect(
    () => () => {
      stick.x = stick.y = 0;
    },
    [],
  );
  return (
    <div
      className="stick"
      aria-hidden="true"
      onPointerDown={(e) => {
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span ref={knob} />
    </div>
  );
}

/** Shown until you have found your feet. */
function Hint() {
  const [isShown, setIsShown] = useState(true);
  const near = useWorld((s) => s.near);
  useEffect(() => {
    if (near) setIsShown(false);
  }, [near]);
  if (!isShown) return null;
  return (
    <p className="walk-hint">
      <span className="for-keys">
        <T en="Walk with W A S D or the arrow keys, or click where you want to go. Drag to look around, scroll to zoom." tr="W A S D ya da ok tuşlarıyla yürü veya gitmek istediğin yere tıkla. Etrafa bakmak için sürükle, yakınlaşmak için kaydır." />
      </span>
      <span className="for-thumbs">
        <T en="Tap where you want to go, or use the stick. Drag to look around, pinch to zoom." tr="Gitmek istediğin yere dokun ya da çubuğu kullan. Etrafa bakmak için sürükle, yakınlaşmak için iki parmağını aç." />
      </span>{' '}
      <T en="Your meeting is under the golden light." tr="Toplantın altın ışığın altında." />
    </p>
  );
}

/** What you can do where you stand. */
function Walk() {
  const near = useWorld((s) => s.near);
  const talk = useWorld((s) => s.talk);
  const { act } = useWorld.getState();
  const one = folk.find(({ id }) => id === near);
  const said = helloLine(talk);
  return (
    <>
      <div className="walk">
        <div aria-live="polite" className="speech">
          {said && one && (
            <div key={talk!.line} className="bubble">
              <p className="who">
                <strong>{one.name}</strong>{' '}
                <span>
                  <T {...one.role} />
                </span>
              </p>
              <Flip text={said.line} />
            </div>
          )}
        </div>
        {!near && <Hint />}
        {near && (
          <button type="button" className="primary act" onClick={act}>
            {near === MEETING ? (
              <T en="Join the meeting" tr="Toplantıya katıl" />
            ) : !said ? (
              <T en={`Talk to ${one!.name}`} tr={`${one!.name} ile konuş`} />
            ) : said.isLast ? (
              <T en="Bye!" tr="Görüşürüz!" />
            ) : (
              <T en="Go on" tr="Devam et" />
            )}
            <kbd aria-hidden="true">E</kbd>
          </button>
        )}
      </div>
      <Stick />
    </>
  );
}

/** The forest between meetings: the title, then the walk, with the list of places always one step away. */
export default function Forest() {
  const mode = useWorld((s) => s.mode);
  const hasFailed = useWorld((s) => s.hasFailed);
  const dialog = useRef<HTMLDialogElement>(null);
  const openPlaces = () => dialog.current?.showModal();
  const isWalking = mode === 'walking' && !hasFailed;
  return (
    <main className="forest">
      {isWalking ? <Walk /> : <Opening onPlaces={openPlaces} />}
      {isWalking && (
        <button type="button" className="places-button" onClick={openPlaces}>
          <Icon name="map" />
          <T en="Places" tr="Yerler" />
        </button>
      )}
      <dialog
        ref={dialog}
        className="places"
        aria-labelledby="places-title"
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      >
        <Places onClose={() => dialog.current?.close()} />
      </dialog>
    </main>
  );
}
