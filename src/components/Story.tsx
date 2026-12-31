import { useEffect, useRef, useState } from 'react';
import { findFloor } from '../game/floor';
import type { Bilingual } from '../game/schema';
import { findEnding, findStory, onTable, tellEnding } from '../game/story';
import { findTrade } from '../game/trade';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { LevelAfter } from './Level';
import Sheet from './Sheet';
import { Flip, T, Turkish } from './text';
import { useGuard } from './useGuard';
import '../styles/story.css';

/** The story that is chosen, or null in every other mode. */
const useStory = () => useGame((s) => (s.mode === 'story' ? findStory(s.situation?.id) : null));
/** How this story ended last time, however long ago. */
const useLastEnding = (situationId: string) =>
  useGame((s) => {
    const story = findStory(situationId);
    return story && findEnding(story, s.progress.diary[story.id]?.last);
  });

/** What the meeting is called and what you want from it. */
export const useSubject = (): { title: Bilingual; goal: Bilingual } => useGame((s) => (s.tale && findStory(s.situation!.id)) || (s.floor && findFloor(s.situation!.id)) || (s.trade && findTrade(s.situation!.id)) || s.situation!);

/** The title over the picture: the name of the story, and at the end how it went. Null in every other mode. */
export function useStoryTitle(): Bilingual | null {
  const story = useStory();
  const ending = useGame((s) => (s.screen === 'result' ? s.tale?.ending : null));
  return story && (findEnding(story, ending)?.headline ?? story.title);
}

/** What stands on the table right now, in words. It is no score: a small number can be a good one. */
export function OnTable() {
  const story = useStory();
  const facts = useGame((s) => (s.screen === 'meeting' || (s.screen === 'result' && s.ending !== 'bad') ? s.tale?.facts : undefined));
  return story && facts ? <Facts story={story} facts={facts} /> : null;
}

/** Appears when the meeting starts, so what has changed since then is known. */
function Facts({ story, facts }: { story: Parameters<typeof onTable>[0]; facts: Parameters<typeof onTable>[1] }) {
  const [first] = useState(facts);
  return (
    <p className="on-table" aria-live="polite">
      <b>
        <T en="On the table:" tr="Masada:" />
      </b>
      {onTable(story, facts).map(({ name, value, text }) => (
        <span key={name} className="on-table-item">
          <span key={value} data-changed={first?.[name] !== value || undefined}>
            <T {...text} />
          </span>
        </span>
      ))}
    </p>
  );
}

/** In the briefing of the usual practice: the same people and phrases as one story. */
export function StoryOffer() {
  const { openBriefing } = useGame.getState();
  const id = useGame((s) => (s.mode === 'talk' && findStory(s.situation?.id) ? s.situation!.id : null));
  const isReady = useGuard();
  if (!id) return null;
  return (
    <button type="button" className="primary primary--quiet second-way" onClick={() => isReady() && openBriefing(id, 'story')}>
      <T en="Play it as a story" tr="Hikâye olarak oyna" />
    </button>
  );
}

/** In "Places", under the stop of its situation. */
export function StoryStop({ situationId }: { situationId: string }) {
  const open = () => {
    useGame.getState().openBriefing(situationId, 'story');
    // From one briefing to another the screen stays the same, so the menu would stay open.
    useMenu.getState().close();
  };
  const story = findStory(situationId);
  const last = useLastEnding(situationId);
  if (!story) return null;
  return (
    <button type="button" className="ready ready--story" data-wood="teal" onClick={open}>
      <span className="number" />
      <span className="ready-title">
        <T {...story.title} />
      </span>
      <span className="count">
        {last ? (
          <>
            <T en="Last time:" tr="Son sefer:" /> <T {...last.headline} /> <T {...last.place} />
          </>
        ) : (
          <T en="One whole meeting. Your answers decide how it goes." tr="Baştan sona tek bir toplantı. Gidişatı senin cevapların belirler." />
        )}
      </span>
    </button>
  );
}

export function StoryBriefing() {
  const story = useStory()!;
  const last = useLastEnding(story.situation);
  const { start, openBriefing } = useGame.getState();
  const button = useRef<HTMLButtonElement>(null);
  const isReady = useGuard();
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  return (
    <Sheet
      className="briefing"
      actions={
        <div className="actions">
          <button ref={button} type="button" className="primary" onClick={() => isReady() && start()}>
            <T en="Start" tr="Başla" />
          </button>
          <button type="button" className="primary primary--quiet second-way" onClick={() => isReady() && openBriefing(story.situation)}>
            <T en="Practise the phrases first" tr="Önce kalıpları çalış" />
          </button>
        </div>
      }
    >
      <Flip text={story.brief} />
      <div className="goal">
        <h2>
          <T en="Your part" tr="Senin rolün" />
        </h2>
        <Flip text={story.goal} />
        {last && (
          <p className="last-time">
            <T en="Last time:" tr="Son sefer:" /> <T {...last.headline} />
          </p>
        )}
      </div>
    </Sheet>
  );
}

export function Phrases({ title, ids }: { title: Bilingual; ids: string[] }) {
  const { phrases } = useGame((s) => s.situation!);
  if (ids.length === 0) return null;
  return (
    <section className="used">
      <h2>
        <T {...title} />
      </h2>
      <ul>
        {phrases.map(
          ({ id, text, tr }) =>
            ids.includes(id) && (
              <li key={id}>
                {/* The phrase itself always starts in English. */}
                <Turkish value={false}>
                  <Flip text={{ en: text, tr }} />
                </Turkish>
              </li>
            ),
        )}
      </ul>
    </section>
  );
}

export function StoryResult() {
  const story = useStory()!;
  const { facts, used, ending } = useGame((s) => s.tale!);
  const moods = useGame((s) => s.moods);
  const missed = useGame((s) => s.missed);
  const { start, openBriefing } = useGame.getState();
  const isReady = useGuard();
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => words.current?.focus({ preventScroll: true }), []);
  return (
    <Sheet
      className="result"
      actions={
        <div className="actions">
          <button type="button" className="primary" onClick={() => isReady() && start()}>
            <T en="Try another way" tr="Başka türlü dene" />
          </button>
          <button type="button" className="primary primary--quiet second-way" onClick={() => isReady() && openBriefing(story.situation)}>
            <T en="Practise the phrases" tr="Kalıpları çalış" />
          </button>
        </div>
      }
    >
      <div ref={words} tabIndex={-1} className="story story-end">
        <Flip text={tellEnding(story, facts, moods)} />
        <Flip text={findEnding(story, ending)!.place} />
      </div>
      <LevelAfter />
      <Phrases title={{ en: 'Practise again', tr: 'Bir daha çalış' }} ids={missed} />
      <Phrases title={{ en: 'You used these well', tr: 'Bunları yerinde kullandın' }} ids={used} />
    </Sheet>
  );
}
