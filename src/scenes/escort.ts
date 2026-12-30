/** Everything about a walk that needs both the stores and the way: who goes with you, when they speak, and who goes home. Company.tsx runs it in every frame. */
import { folk } from '../game/content';
import { chosenIn, closenessOf, findStroll, isLastTurn, lineOf, repliesTo, wordsOf, type Talk } from '../game/stroll';
import { hearBird, hearStep } from '../nature/nature';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import { companion, isWaiting, useStroll, type Strolling } from '../stores/stroll';
import { useVoice } from '../stores/voice';
import { apartFor, follow, goBack, goHome, hop, pathAlong, progressOn, setOut, walkers, wayOf, type Walker, type Way } from './beside';
import { wake, type Live } from './live';
import { isOnBoards } from './walk';

/** Metres until their first words, the least you walk until the next ones, and what you walk on while you listen and think. */
const FIRST = 1;
const LEAST = 1.2;
const DRIFT = 0.8;
/** This near the end of the way, you have arrived. */
const ARRIVED = 0.45;
/** Seconds you may stand still after "Go on" before they talk anyway: something is in the way. */
const STALLED = 1.2;
/** Some browsers never say that a voice has ended. */
const PATIENCE = 14;
/** Their feet are heard this near, in metres. */
const EARSHOT = 5;

const ways = new Map<string, Way>();
const wayFor = (id: string) => ways.get(id) ?? ways.set(id, wayOf(findStroll(id).route)).get(id)!;

/** Seconds to read what they have said and why, for those who walk on without "Go on". */
function readingTime(talk: Talk) {
  const kind = chosenIn(talk);
  if (!kind) return 0;
  const chosen = repliesTo(talk)[kind];
  return 2 + (lineOf(talk).en.length + chosen.why.en.length + wordsOf(chosen).length) * 0.045;
}

/** Metres to walk before they speak: a few steps first, and then what is `left` of the way in equal parts. */
function gapFor(talk: Talk, left: number) {
  if (talk.step === 'starting') return FIRST;
  return Math.max(LEAST, left / (findStroll(talk.id).turns.length - talk.said.length + 1) - DRIFT);
}

export function createEscort(live: Live) {
  const { you } = live;
  /** Since you last said something: metres you have walked out of `gap`, and when that was, in seconds. */
  const since = { came: 0, gap: FIRST, at: 0, stoodAt: 0, x: you.at.x, z: you.at.z };
  /** The walk you are on, if you are in the forest. */
  const current = (): (Strolling & { talk: Talk }) | null => {
    const { now } = useStroll.getState();
    return now?.isThere && now.talk && useGame.getState().screen === 'map' ? { ...now, talk: now.talk } : null;
  };

  function speakWhenDue({ talk, isMoving }: { talk: Talk; isMoving: boolean }, hasArrived: boolean) {
    const { speak } = useStroll.getState();
    if (useVoice.getState().isSpeaking && live.now - since.at < PATIENCE) {
      since.stoodAt = live.now;
      return;
    }
    const isEnd = talk.step === 'answered' && isLastTurn(talk);
    const isDue = isEnd ? hasArrived : since.came >= since.gap || (hasArrived && since.came > 0);
    // After "Go on" they never keep you waiting, even if you cannot get any further.
    if (isMoving ? isDue || live.now - since.stoodAt > STALLED : isDue && live.now - since.at > readingTime(talk)) speak();
  }

  /** They walk, unless nobody sees them now or at home. */
  function sendHome(me: Walker, isInSight: (x: number, z: number) => boolean) {
    const isUnseen = (x: number, z: number) => Math.hypot(you.at.x - x, you.at.z - z) > 4 && !isInSight(x, z);
    if (isUnseen(me.x, me.z) && isUnseen(me.home.x, me.home.z)) goHome(me);
    else goBack(me, you.at, live.delta);
  }

  return {
    /** Something was said, or you have pressed "Go on". */
    change(now: Strolling | null, before: Strolling | null) {
      if (!now && before?.isMoving) live.path = [];
      if (!now?.isThere || !now.talk) return;
      const { talk, isMoving } = now;
      const way = wayFor(now.id);
      const { s } = progressOn(way, you.at);
      if (talk !== before?.talk) {
        Object.assign(since, { came: 0, gap: gapFor(talk, way.length - s), at: live.now, stoodAt: live.now });
        if (talk.step === 'answered' && talk.said.at(-1) === 'dull') hearBird();
      }
      if (isMoving && !before?.isMoving) {
        // Along the way, a little further than to their next words.
        const to = isLastTurn(talk) ? way.length : s + since.gap - since.came + DRIFT;
        live.path = pathAlong(way, you.at, Math.min(way.length, to));
        since.stoodAt = live.now;
      }
    },

    /** Returns where the way ends while you are still on it, or null. */
    frame(isInSight: (x: number, z: number) => boolean) {
      const now = current();
      const beside = now && companion();
      const way = now && wayFor(now.id);
      const { at, heading, speed } = you;
      live.company = null;
      for (const { id, animal } of folk) {
        const me = walkers[animal];
        const isWith = id === beside;
        if (isWith && me.mode !== 'with' && me.mode !== 'hop') setOut(me, at, findStroll(now!.id).side);
        if (me.mode === 'home') continue;
        // Every frame counts while somebody walks.
        wake(live, 0.5);
        const { step } = me;
        if (me.mode === 'hop') hop(me, live.delta);
        else if (isWith) {
          const isBeside = follow(me, { x: at.x, z: at.z, heading, speed }, way!, apartFor(closenessOf(now!.talk)), live.delta);
          useStroll.getState().wait(!isBeside);
        } else sendHome(me, isInSight);
        if (isWith) live.company = { x: me.x, z: me.z };
        const foot = Math.floor(me.step * 2);
        if (foot !== Math.floor(step * 2) && me.speed > 0.3 && Math.hypot(me.x - at.x, me.z - at.z) < EARSHOT)
          hearStep(isOnBoards(me.x, me.z) ? 'wood' : 'grass', foot % 2 ? 1 : -1, 0.35);
      }

      const came = Math.hypot(at.x - since.x, at.z - since.z);
      // Getting up from the table on the other side of the forest is no walk.
      if (came < 1) since.came += came;
      [since.x, since.z] = [at.x, at.z];
      if (speed > 0.1) since.stoodAt = live.now;
      if (!now || !way) return null;
      const { s, off } = progressOn(way, at);
      const left = way.length - s;
      if (isWaiting(now.talk) && !isMenuOpen()) speakWhenDue(now, left < ARRIVED && off < 1.6);
      return now.talk.step !== 'parted' && left > 1.5 ? way.points.at(-1)! : null;
    },
  };
}
