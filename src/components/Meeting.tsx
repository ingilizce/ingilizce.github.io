import { useContext, useEffect, useRef, useState } from 'react';
import { verdictOnAsk } from '../game/ask';
import { dream } from '../game/dream';
import { heardIn } from '../game/floor';
import { address } from '../game/name';
import { NOTHING } from '../game/recall';
import { lastAnswer } from '../game/repair';
import { bestOf, fitOf } from '../game/room';
import type { Bilingual, TrapKind } from '../game/schema';
import { verdictOnTune } from '../game/tune';
import type { Feedback, PhraseRound, Round } from '../game/types';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import { useName } from '../stores/name';
import Ask, { Lesson } from './Ask';
import Build from './Build';
import { DreamTag, useIsDream } from './Dream';
import Icon from './Icon';
import Recall from './Recall';
import Repair, { Mended } from './Repair';
import { Intent } from './Room';
import Speak from './Speak';
import { useSubject } from './Story';
import Sheet from './Sheet';
import { Flip, LanguageTag, Say, T, Turkish } from './text';
import Tune, { Tuned } from './Tune';
import { useGuard } from './useGuard';

type ChoiceRound = Extract<Round, { options: unknown }>;

const useMember = (id: string) => useGame((s) => s.situation!.cast.find((member) => member.id === id)!);

/** One film subtitle: the speaker's name in their colour, and the Turkish one tap away. */
function Caption({ name, seat, line, className }: { name: string; seat: string; line: Bilingual; className?: string }) {
  const [flipped, setFlipped] = useState(false);
  const turkish = useContext(Turkish) !== flipped;
  return (
    <button type="button" className={className} data-seat={seat} onClick={() => setFlipped(!flipped)}>
      <span className="line">
        <b>{name}:</b> <Say text={line} turkish={turkish} /> <LanguageTag turkish={turkish} />
      </span>
    </button>
  );
}

/** What is being said. After your answer: your line, then theirs. */
export function Subtitles({ round }: { round: Pick<Round, 'speaker' | 'line'> & { kind?: Round['kind'] } }) {
  const answer = useGame(lastAnswer);
  const { name, seat } = useMember(answer?.reaction?.speaker ?? round.speaker);
  if (!answer?.reaction) {
    // Here the Turkish line would give the answer away.
    const isSecret = round.kind === 'decode' && !answer;
    return (
      <div className="subtitles">
        {isSecret ? (
          <p data-seat={seat}>
            <span className="line">
              <b>{name}:</b> {round.line.en}
            </span>
          </p>
        ) : (
          <Caption name={name} seat={seat} line={round.line} />
        )}
      </div>
    );
  }
  return (
    <div className="subtitles">
      <p>
        <span className="line">
          <b>
            <T en="You:" tr="Sen:" />
          </b>{' '}
          {/* The phrase that follows stands below, and long lines would cover the faces. */}
          {'said' in answer ? answer.said[0] + (answer.said.length > 1 ? ' …' : '') : answer.answer}
        </span>
      </p>
      <Caption key={answer.reaction.line.en} className="reply" name={name} seat={seat} line={answer.reaction.line} />
    </div>
  );
}

/** Reads each new line to screen readers. It must stay in the page: text that arrives with its live region is not read. */
export function Announcer() {
  const you = useName((s) => s.name);
  const line = useGame((s) => {
    const round = s.screen === 'meeting' && (s.trade ? s.trade.heard : s.floor ? heardIn(s.floor) : s.rounds[s.index]);
    if (!round) return '';
    const { speaker, line } = lastAnswer(s)?.reaction ?? round;
    const { name } = s.situation!.cast.find((member) => member.id === speaker)!;
    return `${name}: ${line.en}`;
  });
  return (
    <p className="sr-only" aria-live="polite">
      {address(line, you)}
    </p>
  );
}

/** The goal stays in sight: some answers are good English and still give it up. */
export function Goal() {
  const subject = useSubject();
  const { title, goal } = useIsDream() ? dream : subject;
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="aim">
      <h1 className="sr-only">
        <T {...title} />
      </h1>
      <button type="button" data-wood="light" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <T en="Your goal" tr="Hedefin" />
      </button>
      {isOpen && (
        <p data-wood="light">
          <T {...goal} />
        </p>
      )}
    </div>
  );
}

function Question({ round }: { round: PhraseRound }) {
  const { name } = useMember(round.speaker);
  const isDream = useIsDream();
  const heading = useRef<HTMLHeadingElement>(null);
  // A new round starts here for keyboards and screen readers.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const text: Bilingual = {
    decode: { en: `What does ${name} really mean?`, tr: `${name} aslında ne demek istiyor?` },
    build: { en: `Answer ${name}. You want to say:`, tr: `${name} cevap bekliyor. Demek istediğin:` },
    recall: { en: `Answer ${name} from memory. You want to say:`, tr: `${name} cevap bekliyor. Aklından yaz. Demek istediğin:` },
    reply: { en: `What do you say to ${name}?`, tr: `${name} cevap bekliyor. Ne dersin?` },
    room: { en: `Which way works best with ${name}? You want to say:`, tr: `${name} hangisini daha iyi karşılar? Demek istediğin:` },
  }[round.kind];
  const rudest: Bilingual = { en: `What is the rudest thing to say to ${name}?`, tr: `${name} cevap bekliyor. En kaba cevap hangisi?` };
  return (
    <h2 ref={heading} tabIndex={-1} className="question">
      {round.isReturn && (
        <>
          <T en="Once more." tr="Bir daha." />{' '}
        </>
      )}
      {isDream && <DreamTag />}
      <T {...(isDream ? rudest : text)} />
    </h2>
  );
}

function Choices({ round }: { round: ChoiceRound }) {
  const choose = useGame((s) => s.choose);
  const isReady = useGuard();
  return (
    <ol className="choices">
      {round.options.map((option, i) => (
        <li key={option.id}>
          <button
            type="button"
            className="choice"
            aria-keyshortcuts={`${i + 1}`}
            onClick={() => isReady() && choose(option.id)}
          >
            <span className="number" aria-hidden="true">
              {i + 1}
            </span>
            <span>{option.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

export const TRAP: Record<TrapKind, Bilingual> = {
  grammar: { en: 'Grammar slip', tr: 'Dil bilgisi hatası' },
  'too-blunt': { en: 'Too blunt', tr: 'Fazla sert' },
  'too-weak': { en: 'Too weak', tr: 'Fazla zayıf' },
  'word-for-word': { en: 'Word for word from Turkish', tr: 'Türkçeden kelime kelime çeviri' },
  'off-topic': { en: 'Beside the point', tr: 'Konu dışı' },
};

const AT_A_PRICE: Bilingual = { en: 'It works, but it costs you', tr: 'İşe yarıyor ama bedeli var' };

const verdictOn = (round: Round, feedback: Feedback, isDream: boolean): Bilingual => {
  if (isDream) return feedback.correct ? { en: 'Wonderfully rude', tr: 'Şahane bir kabalık' } : { en: 'Not rude enough', tr: 'Yeterince kaba değil' };
  const isDecode = round.kind === 'decode';
  if (round.kind === 'reply' && round.options.some((o) => o.isCostly && o.text === feedback.answer)) return AT_A_PRICE;
  if (feedback.correct) return isDecode ? { en: 'Exactly', tr: 'Aynen öyle' } : { en: 'That works', tr: 'Tam yerinde' };
  if (round.kind === 'recall' && feedback.answer === NOTHING) return { en: 'Not this time', tr: 'Bu sefer aklına gelmedi' };
  const trap = 'options' in round ? round.options.find((o) => o.text === feedback.answer)?.trap : feedback.trap;
  if (trap) return TRAP[trap];
  return isDecode ? { en: 'Not what they mean', tr: 'Kastettiği bu değil' } : { en: 'Not quite', tr: 'Tam olmadı' };
};

/** Goes on. It waits a moment each time it appears, so that a double tap skips nothing. While there is something to choose, the focus stays there. */
export function Next({ about, isSkip = false }: { about: string; isSkip?: boolean }) {
  const next = useGame((s) => s.next);
  const button = useRef<HTMLButtonElement>(null);
  const isReady = useGuard();
  useEffect(() => {
    if (!isSkip) button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <button
      ref={button}
      type="button"
      className={isSkip ? 'primary primary--quiet' : 'primary'}
      aria-describedby={about}
      data-back={isSkip ? '' : undefined}
      onClick={() => isReady() && next()}
    >
      {isSkip ? <T en="Leave it" tr="Böyle kalsın" /> : <T en="Next" tr="Devam" />}
    </button>
  );
}

function Outcome({ round, feedback }: { round: Round; feedback: Feedback }) {
  const phrase = useGame((s) => s.situation!.phrases.find((p) => p.id === feedback.phraseId));
  const asked = useGame((s) => s.asked);
  const pieces = useGame((s) => s.pieces);
  const repair = useGame((s) => s.repair);
  const { name } = useMember(round.speaker);
  const [isRepairing, setIsRepairing] = useState(false);
  const isReady = useGuard();
  const isChoosing = isRepairing && !repair?.chosen;
  const isRoom = round.kind === 'room';
  const isAsk = round.kind === 'ask';
  const isTune = round.kind === 'tune';
  const isDream = useIsDream();

  return (
    <Sheet
      key={isChoosing ? 'choosing' : 'told'}
      className="outcome"
      actions={
        <div className={repair && !isRepairing ? 'actions actions--two' : 'actions'}>
          {repair && !isRepairing && (
            <button type="button" className="primary primary--quiet" onClick={() => isReady() && setIsRepairing(true)}>
              <T en="Save the moment" tr="Durumu toparla" />
            </button>
          )}
          <Next key={repair?.chosen ? 'mended' : isChoosing ? 'choosing' : 'answered'} about={repair?.chosen ? 'mended' : 'why'} isSkip={isChoosing} />
        </div>
      }
    >
      {isChoosing && repair ? (
        <Repair repair={repair} name={name} />
      ) : (
        <>
      {repair?.chosen && <Mended chosen={repair.chosen} />}
      <div id="why" className="why">
        <h2 className="verdict">
          <Icon name={feedback.correct ? 'right' : isRoom || isAsk || isTune ? 'almost' : 'wrong'} />
          <T {...(isAsk ? verdictOnAsk(round, asked, feedback.answer) : isTune ? verdictOnTune(round, pieces, name) : isRoom ? fitOf(round, feedback, name) : verdictOn(round, feedback, isDream))} />
        </h2>
        <Flip text={feedback.why} />
        {feedback.note && (
          <p className="note">
            <T {...feedback.note} />
          </p>
        )}
      </div>
      {isAsk && <Lesson round={round} answer={feedback.answer} />}
      {isTune && <Tuned round={round} answer={feedback.answer} isGood={feedback.correct} />}
      {phrase && (
        <div className="phrase">
          {isDream && (
            <p className="awake">
              <T en="When you are awake, say:" tr="Uyanıkken şunu söyle:" />
            </p>
          )}
          {isRoom && !feedback.correct && (
            <p>
              <T en="This fits better:" tr="Şu daha uygun:" />
            </p>
          )}
          <p className="phrase-text">{isRoom ? bestOf(round).text : phrase.text}</p>
          {/* A room may need another line than the phrase, and that one has no translation. */}
          {(!isRoom || bestOf(round).text === phrase.text) && (
            <p>{round.kind === 'decode' ? phrase.meaning.text : <span lang="tr">{phrase.tr}</span>}</p>
          )}
        </div>
      )}
        </>
      )}
    </Sheet>
  );
}

/** Your side of a round. The question stays while the outcome is shown, only out of sight. */
export default function Meeting({ round }: { round: Round }) {
  const feedback = useGame((s) => s.feedback);
  const choose = useGame((s) => s.choose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen()) return;
      // A held Enter would answer and move on in one go.
      if (e.key === 'Enter' && e.repeat) e.preventDefault();
      if (!('options' in round) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = round.options[Number(e.key) - 1];
      if (option) choose(option.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [round, choose]);

  return (
    <>
      <div className="task" data-answered={feedback ? true : undefined}>
        {round.kind !== 'ask' && round.kind !== 'tune' && <Question round={round} />}
        {round.kind === 'room' && <Intent round={round} />}
        {round.kind === 'build' ? <Build round={round} /> : round.kind === 'recall' ? <Recall round={round} /> : round.kind === 'ask' ? <Ask round={round} /> : round.kind === 'tune' ? <Tune round={round} /> : <Choices round={round} />}
        {(round.kind === 'reply' || round.kind === 'room') && <Speak round={round} />}
      </div>
      {feedback && <Outcome round={round} feedback={feedback} />}
    </>
  );
}
