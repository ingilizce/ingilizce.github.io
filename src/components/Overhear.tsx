import { useEffect, useRef, type ReactNode } from 'react';
import { folk } from '../game/content';
import { RIGHT, answersTo, diaryKey, findScene, overheard, scenesAt } from '../game/overhear';
import type { OverheardLine } from '../game/overhearSchema';
import type { Bilingual } from '../game/schema';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import { isCaught, useOverhear, type Listening } from '../stores/overhear';
import { useSpoken } from '../stores/spoken';
import { tableSituation } from '../stores/world';
import Pages from './Pages';
import { Flip, T, Turkish } from './text';
import { useGuard } from './useGuard';
import { useReadOn } from './useReadOn';
import '../styles/overhear.css';

type Props = { now: Listening; inMenu?: boolean };

const nameOf = (id: string) => [...tableSituation.cast, ...folk].find((one) => one.id === id)!.name;

/** The conversation you listen to from your bush: by ear, two questions, and then the words. In the menu each part is a plank. */
export default function Overhear(props: Props) {
  const { scene, step, question, answer } = props.now;
  // Each step starts fresh, also its guard against double taps.
  return <Step key={`${scene} ${step} ${question} ${answer === null}`} {...props} />;
}

function Step({ now, inMenu = false }: Props) {
  const { goOn, again, answer, showWords, leave } = useOverhear.getState();
  const canSpeak = useSpoken((s) => s.canSpeak);
  const { step, question, options, isPlaying, isSilent, isRead, isKnown } = now;
  const scene = findScene(now.scene);
  const isReady = useGuard();
  const heading = useRef<HTMLParagraphElement>(null);
  const isOpen = step === 'ask' && now.answer === null;
  const canAgain = isOpen || (canSpeak && !isPlaying && step !== 'ask');
  const canShow = step === 'listen' && !isSilent;

  // The pressed button is gone by then, so keyboards and screen readers go on from the words.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() !== inMenu || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = isOpen ? options[Number(e.key) - 1] : undefined;
      if (option !== undefined) answer(option);
      else if (e.code === 'KeyR' && canAgain) again();
      else if (e.code === 'KeyT' && canShow) showWords(!isRead);
      // In the forest the rabbit listens to this key.
      else if (e.code === 'KeyE' && inMenu) goOn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const next: Bilingual | null =
    step === 'end'
      ? inMenu
        ? { en: 'Done', tr: 'Bu kadar' }
        : { en: 'Slip away', tr: 'Sessizce uzaklaş' }
      : step === 'ask'
        ? isOpen
          ? null
          : question === 0
            ? { en: 'One more question', tr: 'Bir soru daha' }
            : { en: 'See what they said', tr: 'Ne dediklerini gör' }
        : isKnown || isRead
          ? { en: 'What did they mean?', tr: 'Ne demek istediler?' }
          : isSilent
            ? { en: 'Next line', tr: 'Sonraki cümle' }
            : null;

  const card = useRef<HTMLDivElement>(null);
  const readOn = useReadOn(card, inMenu);
  const wood = (tone: string) => (inMenu ? tone : undefined);
  return (
    <div ref={card} className={`practice overhear ${step === 'ask' ? 'practice--sides' : step === 'end' ? 'practice--broad' : ''}`}>
      {step === 'listen' && (
        // A screen reader must not talk over the voices.
        <div className="bubble overheard" data-wood={wood('light')} aria-live={isPlaying ? 'off' : 'polite'}>
          <p ref={heading} tabIndex={-1} className="who">
            <strong>
              <T en="Behind the bush" tr="Çalının arkasında" />
            </strong>{' '}
            <span>
              <T {...status(now)} />
            </span>
          </p>
          {isSilent && (
            <p className="overheard-note">
              <T en="There is no voice right now, so read along." tr="Şu an ses yok, o yüzden okuyarak takip et." />
            </p>
          )}
          {isRead || isSilent ? (
            <Dialogue lines={isRead ? scene.lines : scene.lines.slice(0, now.line + 1)} current={now.line} />
          ) : (
            <ol className="overheard-voices">
              {scene.lines.slice(0, now.line + 1).map(({ who }, i) => (
                <li key={i} className={isPlaying && i === now.line ? 'is-now' : undefined}>
                  {nameOf(who)}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {step === 'ask' && (
        <>
          <div className="them">
            <div className="bubble" data-wood={wood('light')}>
              <p ref={heading} tabIndex={-1} className="overheard-question">
                <T {...questionOf(now)} />
              </p>
            </div>
            {isCaught(now) && <Noticed now={now} wood={wood} />}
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
                      <span>{answersTo(scene, question)[index].text}</span>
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
            <strong>
              <T en="What they said" tr="Ne dediler?" />
            </strong>{' '}
            <span>
              {now.missed ? (
                <T en="They know about the bush now." tr="Çalıdan artık haberleri var." />
              ) : (
                <T en="Nobody noticed you." tr="Kimse seni fark etmedi." />
              )}
            </span>
          </p>
          <Dialogue lines={scene.lines} current={isPlaying ? now.line : -1} marked={scene.key}>
            <div className="overheard-lesson">
              <Flip text={scene.lesson} />
            </div>
          </Dialogue>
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
            {canSpeak ? <T en="Listen again" tr="Tekrar dinle" /> : <T en="Read it again" tr="Tekrar oku" />}
            <kbd aria-hidden="true">R</kbd>
          </button>
        )}
        {canShow && (
          <button type="button" className="primary primary--quiet" data-wood={wood('dark')} onClick={() => showWords(!isRead)}>
            {isRead ? <T en="Hide the words" tr="Yazıyı gizle" /> : <T en="Show the words" tr="Yazıyı göster" />}
            <kbd aria-hidden="true">T</kbd>
          </button>
        )}
        {inMenu && step !== 'end' && (
          <button type="button" className="primary primary--quiet" data-wood="dark" data-back onClick={leave}>
            <T en="Stop listening" tr="Dinlemeyi bırak" />
          </button>
        )}
      </div>
    </div>
  );
}

function status({ scene, line, isPlaying, isSilent }: Listening): Bilingual {
  if (isSilent) return { en: '', tr: '' };
  if (!isPlaying) return { en: 'They have finished.', tr: 'Konuşma bitti.' };
  if (line < 0) return { en: 'Shh. Listen.', tr: 'Şşt. Dinle.' };
  const name = nameOf(findScene(scene).lines[line].who);
  return { en: `${name} is talking.`, tr: `${name} konuşuyor.` };
}

function questionOf({ scene: id, question }: Listening): Bilingual {
  const { lines, key, second } = findScene(id);
  if (question === 1) return second.ask;
  const { who, say } = lines[key];
  return {
    en: `What did ${nameOf(who)} really mean by “${say.en}”?`,
    tr: `${nameOf(who)} “${say.en}” derken aslında ne demek istedi?`,
  };
}

/** What they say to the bush. */
function Noticed({ now, wood }: { now: Listening; wood: (tone: string) => string | undefined }) {
  const { who, say } = findScene(now.scene).caught[now.question];
  return (
    <div className="bubble" data-wood={wood('light')}>
      <p className="who">
        <strong>{nameOf(who)}</strong>{' '}
        <span>
          <T en="has noticed the bush" tr="çalıyı fark etti" />
        </span>
      </p>
      <Turkish value={false}>
        <Flip text={say} />
      </Turkish>
    </div>
  );
}

/** What you said, and why not. */
function Outcome({ now, wood }: { now: Listening; wood: (tone: string) => string | undefined }) {
  const answers = answersTo(findScene(now.scene), now.question);
  const { text, why } = answers[now.answer!];
  return (
    <div className="bubble bubble--you" data-wood={wood('pale')}>
      <Pages className="lesson">
        <p className="said">
          <strong className={why ? 'crossed' : undefined}>{text}</strong>
        </p>
        {why && <Flip text={why} />}
        <p>
          {why ? (
            <>
              <T en="The answer:" tr="Doğrusu:" /> <strong>{answers[RIGHT].text}</strong>
            </>
          ) : (
            <>
              <T en="Exactly." tr="Aynen öyle." /> {!now.missed && <T en="And nobody has noticed you." tr="Üstelik seni fark eden olmadı." />}
            </>
          )}
        </p>
      </Pages>
    </div>
  );
}

/**
 * What they say, in English first even in the Turkish interface: this is about listening. Where it is longer than the
 * screen it has pages, and the one with the line being said comes by itself; the others are one step back.
 */
function Dialogue({ lines, current, marked = -1, children }: { lines: OverheardLine[]; current: number; marked?: number; children?: ReactNode }) {
  const now = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      const line = now.current;
      if (!line?.matches('[data-off-page]')) return;
      const isLater = !![...line.parentElement!.children].find((one) => !one.matches('[data-off-page]') && one.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING);
      const turner = line.closest('.overheard')!.querySelector<HTMLElement>(`[data-turn="${isLater ? 'on' : 'back'}"]`);
      const focused = document.activeElement as HTMLElement | null;
      turner?.click();
      // Nobody has asked for it, so the focus stays where it was.
      frame = requestAnimationFrame(() => {
        focused?.focus({ preventScroll: true });
        follow();
      });
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [current, lines.length]);
  return (
    <Pages className="overheard-lines">
      {lines.map(({ who, say }, i) => (
        <div key={i} ref={i === current ? now : undefined} className={`overheard-line ${i === current ? 'is-now' : ''} ${i === marked ? 'is-key' : ''}`}>
          <strong>{nameOf(who)}</strong>
          <Turkish value={false}>
            <Flip text={say} />
          </Turkish>
          {i === marked && (
            <span className="overheard-key">
              <T en="the key line" tr="kilit cümle" />
            </span>
          )}
        </div>
      ))}
      {children}
    </Pages>
  );
}

/** The bushes in the list of places, for those who would rather not walk, or cannot. */
export function HidingPlaces() {
  const diary = useGame((s) => s.progress.diary);
  const { hide } = useOverhear.getState();
  return (
    <section className="track">
      <h3 data-wood="dark">
        <T en="Behind the bushes" tr="Çalıların arkası" />
      </h3>
      <ol>
        {overheard.places.map(({ id, people, title }) => {
          const scenes = scenesAt(id);
          const understood = scenes.filter((scene) => diary[diaryKey(scene)]?.last === 'understood').length;
          const names = people.map(nameOf);
          const list = (and: string) => `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`;
          return (
            <li key={id}>
              <button type="button" className="ready hiding-place" data-wood="teal" onClick={() => hide(id)}>
                <span className="ready-title">
                  <T {...title} />
                </span>
                <span className="count">
                  <T
                    en={`Hide and listen to ${list('and')}. ${understood} of ${scenes.length} conversations understood.`}
                    tr={`Saklan ve dinle: ${list('ve')}. ${scenes.length} konuşmadan ${understood} tanesini anladın.`}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
