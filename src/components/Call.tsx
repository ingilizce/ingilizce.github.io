import { useEffect, useRef } from 'react';
import { RIGHT, callKey, calls, findCall, holeFor, wordsOf, type Word } from '../game/calls';
import type { Bilingual } from '../game/schema';
import { useCalls, type Calling } from '../stores/calls';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import { useSpoken } from '../stores/spoken';
import { tableSituation } from '../stores/world';
import Pages from './Pages';
import { Flip, T } from './text';
import { useGuard } from './useGuard';
import { useReadOn } from './useReadOn';
import '../styles/overhear.css';
import '../styles/calls.css';

type Props = { now: Calling; inMenu?: boolean };

const nameOf = (id: string) => tableSituation.cast.find((one) => one.id === id)!.name;

/** A call on the tin-can telephone: a fast line without its words, one question, and then every word. In the menu each part is a plank. */
export default function Call(props: Props) {
  const { call, step, answer } = props.now;
  // Each step starts fresh, also its guard against double taps.
  return <Step key={`${call} ${step} ${answer === null}`} {...props} />;
}

function Step({ now, inMenu = false }: Props) {
  const { goOn, again, slowly, answer, leave } = useCalls.getState();
  const canSpeak = useSpoken((s) => s.canSpeak);
  const { step, options, playing, isKnown } = now;
  const call = findCall(now.call);
  const name = nameOf(call.who);
  const isReady = useGuard();
  const heading = useRef<HTMLParagraphElement>(null);
  const isOpen = step === 'ask' && now.answer === null;
  const canAgain = isOpen || (canSpeak && !playing && step !== 'ask');
  const canSlowly = step === 'end' && canSpeak && !playing;

  // The pressed button is gone by then, so keyboards and screen readers go on from the words.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() !== inMenu || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = isOpen ? options[Number(e.key) - 1] : undefined;
      if (option !== undefined) answer(option);
      else if (e.code === 'KeyR' && canAgain) again();
      else if (e.code === 'KeyT' && canSlowly) slowly();
      // In the forest the rabbit listens to this key.
      else if (e.code === 'KeyE' && inMenu) goOn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const question: Bilingual = { en: `What does ${name} mean?`, tr: `${name} ne demek istiyor?` };
  const next: Bilingual | null =
    step === 'end'
      ? { en: 'Hang up', tr: 'Telefonu kapat' }
      : step === 'listen'
        ? isKnown
          ? question
          : null
        : isOpen
          ? null
          : { en: 'See every word', tr: 'Kelime kelime gör' };

  const card = useRef<HTMLDivElement>(null);
  const readOn = useReadOn(card, inMenu);
  const wood = (tone: string) => (inMenu ? tone : undefined);
  return (
    <div ref={card} className={`practice overhear call ${step === 'ask' ? 'practice--sides' : step === 'end' ? 'practice--broad' : ''}`}>
      {step === 'listen' && (
        // A screen reader must not talk over the voice.
        <div className="bubble overheard" data-wood={wood('light')} aria-live={playing ? 'off' : 'polite'}>
          <p ref={heading} tabIndex={-1} className="who">
            <strong>{name}</strong>{' '}
            <span>
              <T {...status(now)} />
            </span>
          </p>
          <p className="overheard-note">
            {now.isSilent ? (
              <T
                en="The line is silent, but Pip has written the call down, exactly as it sounded. Tap a word with a gap under it to see what it stands for."
                tr="Hatta ses yok ama Pip konuşmayı aynen kulağa geldiği gibi not almış. Altında boşluk olan kelimeye dokun, neyin kısaltması olduğunu gör."
              />
            ) : (
              <T
                en="One gap for every word. Tap only those you can't catch. It costs nothing."
                tr="Her kelime için bir boşluk. Sadece yakalayamadıklarına dokun. Bedeli yok."
              />
            )}
          </p>
          <Words now={now} />
        </div>
      )}
      {step === 'ask' && (
        <>
          <div className="them">
            <div className="bubble" data-wood={wood('light')}>
              <p ref={heading} tabIndex={-1} className="overheard-question">
                <T {...question} />
              </p>
            </div>
          </div>
          <div className="you">
            {isOpen ? (
              <ol className="practice-options">
                {options.map((index, i) => (
                  <li key={index}>
                    <button type="button" className="word-choice" data-wood={wood('light')} aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && answer(index)}>
                      <span className="number" aria-hidden="true">
                        {i + 1}
                      </span>
                      <span>{call.answers[index].text}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <Outcome now={now} wood={wood} />
            )}
          </div>
        </>
      )}
      {step === 'end' && (
        <div className="bubble overheard" data-wood={wood('light')}>
          <p ref={heading} tabIndex={-1} className="who">
            <strong>{name}</strong>{' '}
            <span>
              <T en="word by word" tr="kelime kelime" />
            </span>
          </p>
          <Whole now={now} />
        </div>
      )}
      <div className="practice-actions">
        {next && (
          <button type="button" className="primary" data-wood={wood('teal')} data-back={step === 'end' ? '' : undefined} onClick={() => isReady() && !readOn() && goOn()}>
            <T {...next} />
            <kbd aria-hidden="true">E</kbd>
          </button>
        )}
        {canAgain && (
          <button type="button" className="primary primary--quiet" data-wood={wood('dark')} onClick={() => isReady() && again()}>
            {!canSpeak ? (
              <T en="Back to the words" tr="Kelimelere dön" />
            ) : step === 'end' ? (
              <T en="Hear it fast" tr="Hızlı hâlini dinle" />
            ) : (
              <T en="Listen again" tr="Tekrar dinle" />
            )}
            <kbd aria-hidden="true">R</kbd>
          </button>
        )}
        {canSlowly && (
          <button type="button" className="primary primary--quiet" data-wood={wood('dark')} onClick={() => isReady() && slowly()}>
            <T en="Hear every word" tr="Tane tane dinle" />
            <kbd aria-hidden="true">T</kbd>
          </button>
        )}
        {inMenu && step !== 'end' && (
          <button type="button" className="primary primary--quiet" data-wood="dark" data-back onClick={leave}>
            <T en="Hang up" tr="Telefonu kapat" />
          </button>
        )}
      </div>
    </div>
  );
}

function status({ playing, isHeard, isSilent }: Calling): Bilingual {
  if (isSilent) return { en: 'has called', tr: 'aradı' };
  if (!playing) return { en: 'has stopped talking.', tr: 'sustu.' };
  if (!isHeard) return { en: 'is calling. The line is bad.', tr: 'arıyor. Hat cızırtılı.' };
  return { en: 'is talking.', tr: 'konuşuyor.' };
}

/** What a screen reader says for a word once it is uncovered. */
const inFull = ({ text, full }: Word): Bilingual => (full ? { en: `${text}, short for ${full}`, tr: `${text}, açık hâli ${full}` } : { en: text, tr: text });

/** The line with its words covered, or, without sound, only what the short ones stand for. */
function Words({ now }: { now: Calling }) {
  const words = wordsOf(findCall(now.call));
  const last = now.shown.at(-1);
  return (
    <>
      {/* The words come one by one, when somebody asks for them, and never while the voice is talking by itself. */}
      <ol className="call-words" aria-live="off">
        {words.map((word, place) => (
          <li key={place}>
            {now.isSilent && !word.full ? (
              <span className="call-word">{word.text}</span>
            ) : (
              <Gap word={word} place={place} count={words.length} isShown={now.shown.includes(place)} isSilent={now.isSilent} />
            )}
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">
        {last !== undefined && <T {...inFull(words[last])} />}
      </p>
    </>
  );
}

type GapProps = { word: Word; place: number; count: number; isShown: boolean; isSilent: boolean };

/** One word to uncover. It stays a button afterwards, so that the keyboard does not lose its place. */
export function Gap({ word, place, count, isShown, isSilent }: GapProps) {
  const { show } = useCalls.getState();
  const { text, full } = word;
  const nth = place + 1;
  const spoken = inFull(word);
  const label: Bilingual = isShown
    ? { en: `Word ${nth} of ${count}: ${spoken.en}`, tr: `${count} kelimenin ${nth}. kelimesi: ${spoken.tr}` }
    : isSilent
      ? { en: `Word ${nth} of ${count}: ${text}, full form hidden`, tr: `${count} kelimenin ${nth}. kelimesi: ${text}, açık hâli gizli` }
      : { en: `Word ${nth} of ${count}, hidden`, tr: `${count} kelimenin ${nth}. kelimesi, gizli` };
  return (
    <button type="button" className="call-word" aria-disabled={isShown} onClick={() => show(place)}>
      <span className="sr-only">
        <T {...label} />
      </span>
      <span aria-hidden="true" className={isShown || isSilent ? undefined : 'call-hole'}>
        {isShown || isSilent ? text : holeFor(text)}
      </span>
      {full && (isShown || isSilent) && (
        <span aria-hidden="true" className={isShown ? 'call-full' : 'call-full call-hole'}>
          {isShown ? full : holeFor(full)}
        </span>
      )}
    </button>
  );
}

/** What you said, and why it is right or not. */
function Outcome({ now, wood }: { now: Calling; wood: (tone: string) => string | undefined }) {
  const { answers } = findCall(now.call);
  const { text, why } = answers[now.answer!];
  const isRight = now.answer === RIGHT;
  return (
    <div className="bubble bubble--you" data-wood={wood('pale')}>
      <Pages className="lesson">
        <p className="said">
          <strong className={isRight ? undefined : 'crossed'}>{text}</strong>
        </p>
        <Flip text={why} />
        {!isRight && (
          <p>
            <T en="The answer:" tr="Doğrusu:" /> <strong>{answers[RIGHT].text}</strong>
          </p>
        )}
        {!isRight && <Flip text={answers[RIGHT].why} />}
      </Pages>
    </div>
  );
}

/** The whole line in both versions and in Turkish, and what fast speech has done to it. */
function Whole({ now }: { now: Calling }) {
  const call = findCall(now.call);
  const { say, shown, careful, short } = call;
  const line = (version: Calling['playing']) => (now.playing === version ? 'is-now' : undefined);
  return (
    <Pages className="call-whole">
      <p className={`call-line ${line('fast') ?? ''}`}>
        <span className="call-label">
          <T en="As it sounds" tr="Kulağa geldiği gibi" />
        </span>
        <span lang="en">{shown ?? say.en}</span>
      </p>
      <p className={`call-line ${line('careful') ?? ''}`}>
        <span className="call-label">
          <T en="Every word" tr="Tam hâli" />
        </span>
        <span lang="en">{careful.say}</span>
      </p>
      <p className="call-line">
        <span className="call-label">
          <T en="In Turkish" tr="Türkçesi" />
        </span>
        <span lang="tr">{say.tr}</span>
      </p>
      {short.map(({ word, full, how }) => (
        <div key={word} className="call-short">
          <p lang="en">
            <strong>{word}</strong> = {full}
          </p>
          <Flip text={how} />
        </div>
      ))}
    </Pages>
  );
}

/** The telephone in the list of places, for those who would rather not walk, or cannot. */
export function PhonePlace() {
  const understood = useGame((s) => calls.filter((call) => s.progress.diary[callKey(call)]?.last === 'understood').length);
  const { pickUp } = useCalls.getState();
  return (
    <section className="track">
      <h3 data-wood="dark">
        <T en="No subtitles" tr="Altyazı yok" />
      </h3>
      <ul>
        <li>
          <button type="button" className="ready hiding-place" data-wood="teal" onClick={() => pickUp()}>
            <span className="ready-title">
              <T en="The tin-can telephone" tr="Teneke telefon" />
            </span>
            <span className="count">
              <T
                en={`Catch a fast sentence on a bad line. ${understood} of ${calls.length} calls understood.`}
                tr={`Cızırtılı bir hatta hızlı söylenen bir cümleyi yakala. ${calls.length} aramadan ${understood} tanesini anladın.`}
              />
            </span>
          </button>
        </li>
      </ul>
    </section>
  );
}
