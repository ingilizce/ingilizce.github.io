import { useEffect, useRef, useState, type RefObject } from 'react';
import { people, personOf, seatOf } from '../game/errands';
import { ablative, findMessage, originalOf, versionOf, type Version } from '../game/messages';
import type { Message as Content } from '../game/messagesSchema';
import type { Bilingual } from '../game/schema';
import { useCalls } from '../stores/calls';
import { useErrands } from '../stores/errands';
import { isMenuOpen } from '../stores/menu';
import { chosenOf, isForHere, useMessages, type Words } from '../stores/messages';
import { useOverhear } from '../stores/overhear';
import { useWords } from '../stores/words';
import { useWorld } from '../stores/world';
import Icon from './Icon';
import Pages from './Pages';
import { Card, Line } from './Promises';
import { Key } from './Pad';
import { Flip, T } from './text';
import { useGuard } from './useGuard';
import { useReadOn } from './useReadOn';
import '../styles/messages.css';

type Props = {
  message: Words;
  /** In the menu each part is a plank, and nobody has to walk. */
  inMenu?: boolean;
};

const nameOf = (id: string) => personOf(id).name;
const sentBy = (from: string): Bilingual => ({ en: `Message from ${nameOf(from)}`, tr: `${ablative[from]} mesaj` });
const goesTo = (to: string): Bilingual => ({ en: `For ${nameOf(to)}`, tr: people[to].dative });

/** How it has arrived. */
const VERDICT: Record<Exclude<Version['id'], 'slip'> | Content['slip']['kind'], Bilingual> = {
  whole: { en: 'It arrived whole, and in one piece', tr: 'Eksiksiz ve kazasız ulaştı' },
  raw: { en: 'All the facts, and all the thorns', tr: 'Bilgiler tamam, dikenleri de üstünde' },
  soft: { en: 'Kind, but something got lost', tr: 'Nazik ama yolda bir şey düşmüş' },
  mistake: { en: 'Grammar slip', tr: 'Dil bilgisi hatası' },
  blame: { en: 'All the facts, and somebody to blame', tr: 'Bilgiler tamam, bir de suçlu var' },
  sides: { en: 'All the facts, and you took sides', tr: 'Bilgiler tamam ama taraf tuttun' },
};

/** A neighbour gives you a message, or somebody hears it from you. */
export default function Message(props: Props) {
  const { id, step } = props.message;
  // Each step starts fresh, also its guard against double taps.
  return step === 'offered' ? <Offer key={id} {...props} /> : <Delivery key={`${id} ${step}`} {...props} />;
}

/** The pressed button is gone by then, so keyboards and screen readers go on from the words. */
function useFocus<E extends HTMLElement>(): RefObject<E | null> {
  const words = useRef<E>(null);
  useEffect(() => words.current?.focus({ preventScroll: true }), []);
  return words;
}

function Offer({ message, inMenu = false }: Props) {
  const { accept, deliver, drop } = useMessages.getState();
  const one = findMessage(message.id);
  const { from, to } = one;
  const isReady = useGuard();
  const heading = useFocus<HTMLParagraphElement>();
  const wood = (tone: string) => (inMenu ? tone : undefined);
  const take = () => {
    if (!isReady()) return;
    accept();
    if (inMenu) deliver();
  };
  return (
    <div className="practice shows-face">
      <div className="bubble" data-wood={wood('light')}>
        <p ref={heading} tabIndex={-1} className="who">
          <strong>{nameOf(from)}</strong>{' '}
          <span>
            · <T en={`A message for ${nameOf(to)}`} tr={`${people[to].dative} iletilecek`} />
          </span>
        </p>
        <Flip text={originalOf(one)} />
      </div>
      <div className="practice-actions">
        <button type="button" className="primary" data-wood={wood('teal')} onClick={take}>
          <T en="I'll pass it on" tr="İletirim" />
        </button>
        <button type="button" className="primary primary--quiet" data-wood={wood('dark')} data-back onClick={() => isReady() && drop()}>
          <T en="Not now" tr="Şimdi olmaz" />
        </button>
      </div>
    </div>
  );
}

function Delivery({ message, inMenu = false }: Props) {
  const { answer, leave, again } = useMessages.getState();
  const { options } = message;
  const one = findMessage(message.id);
  const { from, to } = one;
  const chosen = chosenOf(message);
  const [isOpen, setIsOpen] = useState(false);
  const isReady = useGuard();
  const heading = useFocus<HTMLParagraphElement>();
  const wood = (tone: string) => (inMenu ? tone : undefined);

  const card = useRef<HTMLDivElement>(null);
  const readOn = useReadOn(card, inMenu);

  const recall = () => {
    if (!isOpen) again();
    setIsOpen(!isOpen);
  };
  useEffect(() => {
    if (chosen) return;
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() !== inMenu || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = options[Number(e.key) - 1];
      if (option) answer(option);
      else if (e.code === 'KeyR') recall();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** In the menu nobody has to walk back to a neighbour. Somebody at the table tells you before the next meeting. */
  const isBack = inMenu && !seatOf(from);
  const goOn = () => {
    if (!isReady() || readOn()) return;
    leave();
    if (isBack) useWorld.getState().talkTo(from);
  };
  return (
    <div ref={card} className="practice practice--sides shows-face">
      <div className="them">
        <div className="bubble" data-wood={wood('light')}>
          <p ref={heading} tabIndex={-1} className="who">
            <strong>{nameOf(to)}</strong>{' '}
            <span>
              · <T {...sentBy(from)} />
            </span>
          </p>
          <Flip text={chosen ? chosen.reaction : one.line.say} />
        </div>
        {!chosen && (
          <button type="button" className="message-again" data-wood={wood('dark')} data-back={isOpen ? '' : undefined} aria-expanded={isOpen} aria-keyshortcuts="R" onClick={recall}>
            <T en={`What did ${nameOf(from)} say?`} tr={`${nameOf(from)} ne demişti?`} />
            {!inMenu && <Key name="R" />}
          </button>
        )}
        {!chosen && isOpen && (
          <div className="bubble message-original" data-wood={wood('pale')} aria-live="polite">
            <Flip text={originalOf(one)} />
          </div>
        )}
      </div>
      {chosen ? (
        <>
          <Outcome one={one} chosen={chosen} inMenu={inMenu} />
          <div className="practice-actions">
            <button type="button" className="primary" data-wood={wood('teal')} onClick={goOn}>
              {isBack ? <T en={`Back to ${nameOf(from)}`} tr={`${people[from].dative} dön`} /> : <T en="Go on" tr="Devam et" />}
            </button>
          </div>
        </>
      ) : (
        <div className="you">
          <Pages inMenu={inMenu} className="errand-options message-options">
            {options.map((id, i) => (
              <button key={id} type="button" className="word-choice" data-wood={wood('light')} aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && answer(id)}>
                <span className="number" aria-hidden="true">
                  {i + 1}
                </span>
                <span lang="en">{versionOf(one, id).text}</span>
              </button>
            ))}
          </Pages>
        </div>
      )}
    </div>
  );
}

/** What you said, which facts have arrived, and why it went like this. */
function Outcome({ one, chosen, inMenu }: { one: Content; chosen: Version; inMenu: boolean }) {
  const { from, facts, slip, whole } = one;
  const name = nameOf(from);
  return (
    <div className="you">
      <div className="bubble bubble--you" data-wood={inMenu ? 'pale' : undefined}>
        <Pages className="lesson">
          <p lang="en" className="said">
            <span className={chosen.isGood ? undefined : 'crossed'}>{chosen.text}</span>
          </p>
          <p>
            <strong>
              <T {...VERDICT[chosen.id === 'slip' ? slip.kind : chosen.id]} />
            </strong>
          </p>
          <ul className="message-facts">
            {facts.map((fact, i) => (
              <li key={fact.en} data-lost={chosen.arrived[i] ? undefined : true}>
                <Icon name={chosen.arrived[i] ? 'right' : 'wrong'} />
                <span>
                  <span className="sr-only">{chosen.arrived[i] ? <T en="Arrived:" tr="Ulaştı:" /> : <T en="Lost:" tr="Kayboldu:" />} </span>
                  <T {...fact} />
                </span>
              </li>
            ))}
          </ul>
          <Flip text={chosen.why} />
          {chosen.id !== 'whole' && (
            <p>
              <T en="Like this it arrives whole:" tr="Eksiksiz ve kırmadan şöyle iletilir:" /> <strong lang="en">{whole.say}</strong>
            </p>
          )}
          {(!inMenu || seatOf(from)) && (
            <p>
              {seatOf(from) ? (
                <T en={`${name} will tell you at the next meeting what came of it.`} tr={`${name} bunun sonucunu bir sonraki toplantıda anlatacak.`} />
              ) : (
                <T en={`Go and see ${name} to hear what comes of it.`} tr={`Bunun sonunu merak ediyorsan ${people[from].dative} uğra.`} />
              )}
            </p>
          )}
        </Pages>
      </div>
    </div>
  );
}

/** The words of the button that passes it on. */
export function PassTo({ message }: { message: Words }) {
  const { to } = findMessage(message.id);
  return <T en={`Pass it on to ${nameOf(to)}`} tr={`${people[to].dative} ilet`} />;
}

/** Whose words you carry, for whom and where they are, in sight while you walk, with the original one tap away. */
export function CarriedMessage() {
  const message = useMessages((s) => s.message);
  const isHere = useWorld((s) => isForHere(message, s.near));
  // On a phone, the card of a leaf needs the room; and nobody reads while listening.
  const isBusy = useWords((s) => !!s.find || !!s.practice);
  const isListening = useOverhear((s) => !!s.now);
  const isCalling = useCalls((s) => !!s.now);
  const isShown = message?.step === 'carried' && !isHere && !isBusy && !isListening && !isCalling;
  return (
    <div role="status" className="carried-place">
      {isShown && <Note key={message.id} id={message.id} />}
    </div>
  );
}

function Note({ id }: { id: string }) {
  const { again, drop } = useMessages.getState();
  const one = findMessage(id);
  const { from, to } = one;
  const [isOpen, setIsOpen] = useState(false);
  const recall = () => {
    if (!isOpen) again();
    setIsOpen(!isOpen);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyR' || isMenuOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      recall();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="carried carried--message">
      <div>
        <p>
          <strong>
            <T {...sentBy(from)} />
          </strong>
          <span>
            <T {...goesTo(to)} />, <T {...people[to].where} />
          </span>
        </p>
        {isOpen && (
          <div className="carried-words">
            <Flip text={originalOf(one)} />
          </div>
        )}
        <button type="button" className="message-again" data-back={isOpen ? '' : undefined} aria-expanded={isOpen} aria-keyshortcuts="R" onClick={recall}>
          {isOpen ? <T en="Fold it up" tr="Katla" /> : <T en="Read it again" tr="Tekrar oku" />} <Key name="R" />
        </button>
      </div>
      <button type="button" onClick={drop}>
        <Icon name="wrong" />
        <span className="sr-only">
          <T en="Drop this message" tr="Bu mesajı bırak" />
        </span>
      </button>
    </div>
  );
}

/** The same in the list of places. */
export function MessageInHand() {
  const message = useMessages((s) => (s.message?.step === 'carried' ? s.message : null));
  const { deliver, drop } = useMessages.getState();
  if (!message) return null;
  const { from, to } = findMessage(message.id);
  return (
    <div className="in-hand" data-wood="pale">
      <p>
        <strong>
          <T {...sentBy(from)} />
        </strong>
        <br />
        <T {...goesTo(to)} />, <T {...people[to].where} />
      </p>
      <button type="button" className="plain" data-wood="teal" onClick={deliver}>
        <PassTo message={message} />
      </button>
      <button type="button" className="plain" data-wood="dark" onClick={drop}>
        <T en="Drop it" tr="Bırak" />
      </button>
    </div>
  );
}

/** On the result and before a meeting: what came of a message, or a new one. */
export function MessageScene() {
  const scene = useMessages((s) => s.scene);
  if (!scene) return null;
  return scene.kind === 'report' ? <Report key={scene.id} id={scene.id} how={scene.how} /> : <Request key={scene.id} id={scene.id} answer={scene.answer} />;
}

function Report({ id, how }: { id: string; how: Version['id'] }) {
  const one = findMessage(id);
  const { from, to, later } = one;
  const name = nameOf(from);
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => {
    useMessages.getState().begin();
    // The result has its own words first; before a meeting this comes first.
    if (words.current?.closest('.briefing')) words.current.focus({ preventScroll: true });
  }, []);
  return (
    <Card who={from} title={{ en: `${name} knows how your message arrived`, tr: `${name} mesajın nasıl ulaştığını öğrenmiş` }}>
      <div ref={words} tabIndex={-1} className="message-report">
        {/* It may be days ago. */}
        <p className="promise-note">
          <T en={`You said to ${nameOf(to)}:`} tr={`${people[to].dative} şöyle demiştin:`} /> <span lang="en">“{versionOf(one, how).text}”</span>
        </p>
        <Line who={from} text={later[how].say} />
      </div>
    </Card>
  );
}

function Request({ id, answer }: { id: string; answer: 'taken' | 'left' | null }) {
  const { begin, settle } = useMessages.getState();
  const one = findMessage(id);
  const { from, to } = one;
  const name = nameOf(from);
  // One may have picked up something else in the menu meanwhile.
  const hasRoom = useErrands((s) => !s.errand && !s.isFull);
  const outcome = useRef<HTMLParagraphElement>(null);
  const isReady = useGuard();
  useEffect(begin, []);
  useEffect(() => {
    if (answer) outcome.current?.focus({ preventScroll: true });
  }, [answer]);
  return (
    <Card who={from} title={{ en: `${name} has a message for ${nameOf(to)}`, tr: `${name}, ${people[to].dative} bir şey iletmeni istiyor` }}>
      <Line who={from} text={originalOf(one)} />
      {answer ? (
        <p ref={outcome} tabIndex={-1}>
          {answer === 'taken' ? (
            <>
              <T en={`It's yours now, and so are the words. ${nameOf(to)} is ${people[to].where.en}.`} tr={`Mesaj sende, nasıl söyleyeceğin de sana kalmış. ${nameOf(to)} ${people[to].where.tr}.`} />{' '}
              <T en="On the way you can read it again." tr="Yolda tekrar okuyabilirsin." />
            </>
          ) : (
            <T en="Another time, then. Nobody minds." tr="O zaman başka sefere. Kimse alınmaz." />
          )}
        </p>
      ) : (
        <div className="message-actions">
          <button type="button" className="primary" aria-disabled={!hasRoom} onClick={() => isReady() && settle('taken')}>
            <T en="I'll pass it on" tr="İletirim" />
          </button>
          <button type="button" className="primary primary--quiet" onClick={() => isReady() && settle('left')}>
            <T en="Not now" tr="Şimdi olmaz" />
          </button>
          {!hasRoom && (
            <p className="promise-note">
              <T en="Your hands are full right now." tr="Şu an ellerin dolu." />
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
