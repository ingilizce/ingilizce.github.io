import { useEffect, useRef } from 'react';
import type { Bilingual } from '../game/schema';
import type { Ending } from '../game/types';
import { useGame } from '../stores/game';
import { NapOffer } from './Dream';
import { LevelAfter } from './Level';
import { MessageScene } from './Messages';
import { PromiseScene } from './Promises';
import Sheet from './Sheet';
import { Flip, T, Turkish } from './text';
import { useGuard } from './useGuard';

export const HEADLINE: Record<Ending, Bilingual> = {
  great: { en: 'They are with you.', tr: 'Senden yanalar.' },
  okay: { en: 'You got through it.', tr: 'İdare ettin.' },
  bad: { en: 'You lost them.', tr: 'Onları kaybettin.' },
};

export default function Result() {
  const situation = useGame((s) => s.situation!);
  const ending = useGame((s) => s.ending!);
  const rounds = useGame((s) => s.rounds);
  const missed = useGame((s) => s.missed);
  const misread = useGame((s) => s.misread);
  const start = useGame((s) => s.start);
  const isReady = useGuard();
  const story = useRef<HTMLDivElement>(null);
  useEffect(() => story.current?.focus({ preventScroll: true }), []);

  const used = situation.phrases.filter((phrase) => rounds.some((round) => round.phraseId === phrase.id));
  const list = (title: Bilingual, phrases: typeof used) =>
    phrases.length > 0 && (
      <section className="used">
        <h2>
          <T {...title} />
        </h2>
        <ul>
          {phrases.map((phrase) => (
            <li key={phrase.id}>
              {/* The phrase itself always starts in English. */}
              <Turkish value={false}>
                <Flip text={{ en: phrase.text, tr: phrase.tr }} />
              </Turkish>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <Sheet
      className="result"
      actions={
        <div className="actions">
          <button type="button" className="primary" onClick={() => isReady() && start()}>
            <T en="Play again with other phrases" tr="Başka kalıplarla yeniden oyna" />
          </button>
        </div>
      }
    >
      <div ref={story} tabIndex={-1} className="story">
        <Flip text={situation.endings[ending]} />
      </div>
      <LevelAfter />
      <PromiseScene />
      <MessageScene />
      {list(
        { en: 'Practise again', tr: 'Bir daha çalış' },
        used.filter((phrase) => missed.includes(phrase.id)),
      )}
      {list(
        { en: 'Good English, but think about who is listening', tr: 'İngilizcen iyi, ama karşında kim var, ona dikkat et' },
        used.filter((phrase) => misread.includes(phrase.id) && !missed.includes(phrase.id)),
      )}
      {list(
        { en: 'You used these well', tr: 'Bunları yerinde kullandın' },
        used.filter((phrase) => !missed.includes(phrase.id) && !misread.includes(phrase.id)),
      )}
      <NapOffer situationId={situation.id} />
    </Sheet>
  );
}
