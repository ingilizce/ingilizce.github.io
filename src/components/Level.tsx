import { C2_FROM, isPromotion, levelOf, STEPS, stepsInLevel, titleOf } from '../game/level';
import { COLOURS } from '../game/leaves';
import { useGame } from '../stores/game';
import { T } from './text';

/** Leaves of every colour; here they mean nothing, because phrases are steps, too. */
const MIXED = Object.values(COLOURS);

/** Twelve places on the rack: a leaf for each step towards the next level, and a hollow for each that is missing. */
export function Steps() {
  const steps = useGame((s) => stepsInLevel(s.progress));
  return (
    <span className="leaves" aria-hidden="true">
      {Array.from({ length: STEPS }, (_, i) => (
        <span key={i} style={{ color: MIXED[i % MIXED.length] }} data-box={i < steps ? 3 : undefined} />
      ))}
    </span>
  );
}

/** Said once, where you have just reached a level. */
export function LevelUp({ level }: { level: number | null }) {
  if (level === null) return null;
  const title = titleOf(level);
  return (
    <p className="level-up" role="status">
      <strong>
        {isPromotion(level) ? (
          <T en={`Level ${level}. Your new title: ${title.en}.`} tr={`${level}. seviye. Yeni unvanın: ${title.tr}.`} />
        ) : (
          <T en={`You are on level ${level} now.`} tr={`Artık ${level}. seviyedesin.`} />
        )}
      </strong>
      {level === C2_FROM && (
        <>
          {' '}
          <T en="From now on, C2 words grow in the forest, too." tr="Bundan sonra ormanda C2 kelimeleri de çıkacak." />
        </>
      )}
    </p>
  );
}

/** On the result of a meeting: the level it has lifted you to, if it did. */
export function LevelAfter() {
  const level = useGame((s) => (levelOf(s.progress) > s.levelBefore ? levelOf(s.progress) : null));
  return <LevelUp level={level} />;
}
