import type { Ending, PhraseProgress, Progress } from './types';

const KEY = 'ingilizce.progress';
const DAY = 86_400_000;
const LAST_BOX = 5;
/** How long a phrase rests in each box. Half a day under 1, 3, 7, 16 and 35 days, so playing earlier tomorrow still counts. */
const REST = [0, 0.5, 2.5, 6.5, 15.5, 34.5].map((days) => days * DAY);
const RANK: Record<Ending, number> = { bad: 0, okay: 1, great: 2 };

export const emptyProgress = (): Progress => ({ version: 3, phrases: {}, keywords: {}, situations: {}, diary: {} });

/** A date in the future means the clock changed, so the phrase counts as due. */
export const isDue = (p: PhraseProgress, now: number) =>
  now < p.lastSeen || now - p.lastSeen >= REST[p.box];

/** A miss sends the phrase to box 0. It climbs only when due, so one meeting lifts it by one box at most. */
export function recordAnswer(progress: Progress, id: string, correct: boolean, now: number, list: 'phrases' | 'keywords' = 'phrases'): Progress {
  const old = progress[list][id] ?? { box: 0, seen: 0, missed: 0, lastSeen: 0 };
  const climbs = correct && isDue(old, now);
  const next: PhraseProgress = {
    box: correct ? Math.min(old.box + (climbs ? 1 : 0), LAST_BOX) : 0,
    seen: old.seen + 1,
    missed: old.missed + (correct ? 0 : 1),
    // Extra practice must not restart the rest, or whoever plays every day never climbs.
    lastSeen: correct && !climbs ? old.lastSeen : now,
  };
  return { ...progress, [list]: { ...progress[list], [id]: next } };
}

/** A found keyword starts at the bottom and is due at once. */
export const recordFind = (progress: Progress, id: string, now: number): Progress => ({
  ...progress,
  keywords: { ...progress.keywords, [id]: { box: 0, seen: 0, missed: 0, lastSeen: now } },
});

export function recordMeeting(progress: Progress, situationId: string, ending: Ending): Progress {
  const old = progress.situations[situationId];
  const best = old && RANK[old.best] > RANK[ending] ? old.best : ending;
  return {
    ...progress,
    situations: { ...progress.situations, [situationId]: { played: (old?.played ?? 0) + 1, best } },
  };
}

export function recordEvent(progress: Progress, event: string, how: string, now: number): Progress {
  const times = (progress.diary[event]?.times ?? 0) + 1;
  return { ...progress, diary: { ...progress.diary, [event]: { times, last: how, at: now } } };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
/** Same form as content ids, minus the names every object already has. */
const isId = (key: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(key) && !(key in Object.prototype);

/** Checks every entry and copies only known fields. One bad entry throws. */
function readRecord<T>(value: unknown, read: (entry: Record<string, unknown>) => T | null): Record<string, T> {
  if (!isRecord(value)) throw new Error('not a record');
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      const result = isId(key) && isRecord(entry) ? read(entry) : null;
      if (result === null) throw new Error(`bad entry: ${key}`);
      return [key, result];
    }),
  );
}

const readPhrases = (value: unknown) =>
  readRecord(value, ({ box, seen, missed, lastSeen }) =>
    isCount(box) && box <= LAST_BOX && isCount(seen) && isCount(missed) && missed <= seen && isCount(lastSeen)
      ? { box, seen, missed, lastSeen }
      : null,
  );

/** Null if the text is not valid progress. Version 1 had no keywords, version 2 no diary. Unknown phrase ids are kept: they may come from a newer version. */
export function parseProgress(text: string): Progress | null {
  try {
    const data: unknown = JSON.parse(text);
    if (!isRecord(data) || (data.version !== 1 && data.version !== 2 && data.version !== 3)) return null;
    return {
      version: 3,
      phrases: readPhrases(data.phrases),
      keywords: data.version === 1 ? {} : readPhrases(data.keywords),
      situations: readRecord(data.situations, ({ played, best }) =>
        isCount(played) && typeof best === 'string' && Object.hasOwn(RANK, best)
          ? { played, best: best as Ending }
          : null,
      ),
      diary:
        data.version === 3
          ? readRecord(data.diary, ({ times, last, at }) =>
              isCount(times) && typeof last === 'string' && isId(last) && isCount(at) ? { times, last, at } : null,
            )
          : {},
    };
  } catch {
    return null;
  }
}

/** Null if nothing usable is stored. */
export function loadProgress(): Progress | null {
  try {
    return parseProgress(localStorage.getItem(KEY) ?? '');
  } catch {
    return null;
  }
}

/** Storage can be blocked or full. The game then goes on with progress in memory. */
export function saveProgress(progress: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {}
}
