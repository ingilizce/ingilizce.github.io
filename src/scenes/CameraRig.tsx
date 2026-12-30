import { useFrame, useThree } from '@react-three/fiber';
import { animate, motionValue } from 'motion';
import { useState } from 'react';
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { useCalls } from '../stores/calls';
import { isOpen, useErrands } from '../stores/errands';
import { useGame } from '../stores/game';
import { isTalking, useMessages } from '../stores/messages';
import { useOverhear } from '../stores/overhear';
import { isHandover, usePromises } from '../stores/promises';
import { useStroll } from '../stores/stroll';
import { useWords } from '../stores/words';
import { useWorld } from '../stores/world';
import { partner } from './director';
import forest from './forest.json';
import { bushes } from './hideouts';
import { ease, glide, glideTo, turnTo, wake, type Live } from './live';
import { heightAt } from './walk';

const FOCUS = { left: -1, middle: 0, right: 1 };
const DOLLY = { type: 'spring', stiffness: 26, damping: 11 } as const;
const GLIDE = { type: 'spring', stiffness: 9, damping: 6.2 } as const;

const [tableX, tableZ] = forest.clearing;
const TABLE = new Vector3(tableX, forest.floor, tableZ);

type Solid = { x: number; z: number; r: number; from: number; to: number };
/** What hides the rabbit when it is in between: tree crowns and roofs. */
const CROWNS: Solid[] = [
  ...forest.plants.flame.map(([x, z, y, , scale]) => ({ x, z, r: 1.25 * scale, from: y + 0.9 * scale, to: y + 5.9 * scale })),
  ...forest.plants.cloud.map(([x, z, y, , scale]) => ({ x, z, r: 1.85 * scale, from: y + 1.6 * scale, to: y + 6.6 * scale })),
  ...bushes.flatMap(({ shrubs }) => shrubs.map(({ x, z, size }) => ({ x, z, r: size * 1.8, from: -1, to: heightAt(x, z) + size * 2.5 }))),
  ...forest.blocks.filter(([, , r]) => r > 1.2).map(([x, z, r]) => ({ x, z, r: r + 0.35, from: -1, to: 4 })),
];
/** Trunks and posts may pass through the picture; the camera only has to go around them. */
const POSTS: Solid[] = forest.blocks.filter(([, , r]) => r <= 0.5).map(([x, z, r]) => ({ x, z, r: r + 0.12, from: -1, to: heightAt(x, z) + 3 }));
const isHidden = (p: Vector3) => p.y < heightAt(p.x, p.z) + 0.2 || CROWNS.some(({ x, z, r, from, to }) => p.y > from && p.y < to && (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);

const NEAREST = 1.4;
const STEP = 0.12;
/** How far around a trunk the camera begins to make room. */
const SLIP = 0.7;
const DODGES = [0, -0.12, -0.24, 0.18, 0.36, 0.55];
/** How far back the camera can go from `at` before something comes in between. */
function roomBehind(at: Vector3, yaw: number, pitch: number, full: number) {
  let free = NEAREST;
  for (let boom = NEAREST; boom < full + STEP; boom += STEP) {
    place(probe, at, yaw, pitch, boom + 0.35);
    if (isHidden(probe)) break;
    free = boom;
  }
  return Math.min(free, full);
}

type Shot = { from: Vector3; at: Vector3; fov: number };
const newShot = (): Shot => ({ from: new Vector3(), at: new Vector3(), fov: 40 });
const blend = (a: Shot, b: Shot, t: number) => {
  a.from.lerp(b.from, t);
  a.at.lerp(b.at, t);
  a.fov += (b.fov - a.fov) * t;
};
/** Field of view that shows `tall` metres at the target. */
const fovFor = (tall: number, shot: Shot) => 2 * MathUtils.radToDeg(Math.atan(tall / 2 / shot.from.distanceTo(shot.at)));

/** The same as in the CSS: here the words are on the right, not below. */
const LOW = { height: 520, width: 640 };
/** On an upright screen lower than this, the signs hang in front of faces that are higher up. */
const SMALL = 700;
/** The part of the width that they leave free. */
const BESIDE = 0.41;
type Size = { width: number; height: number };
const isLow = ({ width, height }: Size) => height <= LOW.height && width >= LOW.width;

/**
 * How far the picture moves to the left and up, as shares of its size, so that faces that tell you something are not
 * behind the words. With the words on the right it moves down a little, out from behind the signs.
 */
function shiftNow(size: Size): { x: number; y: number } {
  const { now: walk } = useStroll.getState();
  const { talk } = useWorld.getState();
  const isWalk = !!walk?.isThere;
  /** Messages and walks are the longest, and the listener's face is part of the answer. */
  const isReading = isWalk ? walk.talk && !walk.isMoving : isTalking(useMessages.getState().message);
  const isAnswering = !!useWords.getState().practice || isOpen(useErrands.getState().errand) || isHandover(usePromises.getState().fetched);
  const isListening = !!useOverhear.getState().now?.spot;
  const isCalling = !!useCalls.getState().now?.isThere;
  const isWords = isWalk || isReading || isAnswering || isListening || isCalling || talk;
  if (isLow(size)) return isWords || useWords.getState().find ? { x: 0.5 - BESIDE / 2, y: -0.06 } : { x: 0, y: 0 };
  const aspect = size.width / size.height;
  const isUpright = aspect < 0.8;
  // Almost square, the words take the most of it.
  if (isReading) return { x: 0, y: isUpright ? (size.height < SMALL ? 0.19 : 0.24) : aspect < 1.1 ? 0.32 : 0.2 };
  if (isAnswering || isCalling) return { x: 0, y: isUpright ? 0.24 : 0.1 };
  if (isListening) return { x: 0, y: isUpright ? 0.12 : 0 };
  if (isWalk) return { x: 0, y: 0.08 };
  return { x: 0, y: talk && isUpright ? 0.16 : 0 };
}

const probe = new Vector3();
const ahead = new Vector3();
const heading = new Vector3();
const wideFrom = new Vector3(2.7, 2.15, 3.9);
const wideAt = new Vector3(0, 0.62, 0);

/**
 * Three views that blend into each other: the postcard behind the title, the walk behind the rabbit, and the meeting.
 * In the meeting, `wide` 1 shows the whole table and 0 is the view from your chair; `side` follows the one you talk to;
 * `close` moves in after a good meeting and out after a bad one.
 */
export function CameraRig({ live }: { live: Live }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const [rig] = useState(() => ({
    postcard: motionValue(1),
    table: motionValue(0),
    wide: motionValue(1),
    side: motionValue(0),
    close: motionValue(0),
    goal: '',
    // The walk: every value glides, so that no obstacle, turn or stop shows as a jerk.
    boom: glide(3.4),
    zoom: glide(1),
    talk: glide(0),
    yaw: glide(live.view.yaw),
    pitch: glide(live.view.pitch),
    slope: glide(0),
    /** Lower under branches, higher over a rise: the pitch that leaves the most room. */
    dodge: glide(0),
    dodgeTo: 0,
    /** How strongly the camera turns by itself to look where you go. */
    follow: glide(0),
    turn: glide(0),
    pace: glide(0),
    lift: glide(0),
    aside: glide(0),
    raise: glide(0),
    slip: { x: glide(0), z: glide(0) },
    focus: { x: glide(live.you.at.x), y: glide(live.you.at.y), z: glide(live.you.at.z) },
    lead: { x: glide(0), z: glide(0) },
    beside: { x: glide(0), z: glide(0) },
    before: new Vector3(),
    shot: newShot(),
    other: newShot(),
  }));

  useFrame(({ size }) => {
    const s = useGame.getState();
    const isMap = s.screen === 'map';
    const seat = partner(s);
    const postcard = isMap && useWorld.getState().mode === 'opening' ? 1 : 0;
    const table = isMap ? 0 : 1;
    const wide = isMap || s.screen === 'briefing' || s.screen === 'result' ? 1 : 0;
    const side = seat ? FOCUS[seat] : 0;
    const close = s.screen !== 'result' ? (seat ? 0.35 : 0) : s.ending === 'great' ? 0.6 : s.ending === 'bad' ? -1 : 0;
    const goal = `${postcard} ${table} ${wide} ${side} ${close}`;
    if (goal !== rig.goal) {
      const cut = live.still || rig.goal === '';
      rig.goal = goal;
      wake(live, 4);
      const moves = [[rig.postcard, postcard, GLIDE], [rig.table, table, GLIDE], [rig.wide, wide, DOLLY], [rig.side, side, DOLLY], [rig.close, close, DOLLY]] as const;
      for (const [value, end, spring] of moves) {
        if (cut) value.jump(end);
        else if (value.get() !== end) animate(value, end, spring);
      }
    }
    const aspect = size.width / size.height;
    const { shot, other } = rig;
    const { x, y: raise } = isMap && !postcard ? shiftNow(size) : { x: 0, y: 0 };
    let aside = x;

    // Behind the rabbit
    const { you, view, partner: listener } = live;
    // On a walk with somebody it looks between you. Whoever prefers less movement keeps the usual view.
    const beside = listener || live.still ? null : live.company;
    const isFree = live.now - view.touchedAt > 1.2;
    const pace = glideTo(rig.pace, Math.min(1, you.speed / 2.5), 0.7, live);
    const follow = glideTo(rig.follow, isFree && you.speed > 0.4 && !listener ? 1 : 0, 0.8, live);
    const [aheadX, aheadZ] = [Math.sin(you.heading), Math.cos(you.heading)];
    const full = ((aspect < 0.8 ? 4.6 : 3.7) + pace * 0.35) * glideTo(rig.zoom, listener ? 1 : view.zoom, 0.25, live);

    const off = turnTo(view.yaw, you.heading + Math.PI);
    // Running towards the camera must not spin it around.
    let turn = off * (1 - MathUtils.smoothstep(Math.abs(off), 1.8, 2.5));
    if (follow > 0.05 && rig.boom.at < full * 0.8) {
      // Something is in the way: drift to the side with more room.
      const room = (by: number) => roomBehind(shot.at, view.yaw + by, rig.pitch.at, full);
      turn += MathUtils.clamp(room(0.5) - room(-0.5), -1, 1) * 0.8;
    }
    view.yaw += glideTo(rig.turn, MathUtils.clamp(turn * 1.1, -1.5, 1.5) * follow, 0.35, live) * live.delta;

    // In a conversation both are in the picture: from the side, on whichever side the camera already is.
    const talk = glideTo(rig.talk, listener ? 1 : 0, 0.6, live);
    const apart = listener ? Math.hypot(you.at.x - listener.x, you.at.z - listener.z) : 0;
    // Whoever talks to you from a boat is further away than others.
    const back = Math.max(0, apart - 1.7) * (aspect < 1.1 ? 0.55 : 0.2);
    const field = aspect < 0.8 ? 52 : 44;
    if (listener && aspect < 1.1) {
      // You are nearer to the camera than somebody in a boat, and so further from the middle of the picture.
      const isRight = (you.at.x - listener.x) * Math.cos(view.yaw) > (you.at.z - listener.z) * Math.sin(view.yaw);
      aside += Math.min(0.12, back * 0.2) * (isRight ? 1 : -1);
    }
    if (listener && live.now - view.touchedAt > 0.6) {
      const behind = Math.atan2(you.at.x - listener.x, you.at.z - listener.z);
      const side = turnTo(behind, view.yaw) < 0 ? -1 : 1;
      // As much from the side as the picture has room for both of you.
      const breadth = 2 * (full - 0.6 + back) * Math.tan(MathUtils.degToRad(field / 2)) * aspect * (isLow(size) ? BESIDE : 1);
      const angle = Math.min(1.05, Math.asin(Math.min(1, (breadth * (isLow(size) ? 0.4 : 0.5)) / Math.max(apart, 0.1))));
      // From behind the bush you look over your own shoulder. An upright screen has room for everybody only straight ahead.
      view.yaw += turnTo(view.yaw, behind + side * (live.hides ? (aspect < 0.8 ? 0.08 : 0.3) : angle)) * (live.still ? 1 : 1 - Math.exp(-3 * live.delta));
      view.pitch = ease(view.pitch, live.hides ? 0.3 : 0.16, 3, live);
    } else if (!listener && follow > 0.05) {
      // Back up a little after a conversation or a look at the sky; a view you chose in between stays.
      view.pitch = ease(view.pitch, MathUtils.clamp(view.pitch, 0.24, 0.65), follow, live);
    }

    // It looks a little ahead of you, and down a slope before you go there.
    const lead = listener ? 0 : you.speed * 0.2;
    const [leadX, leadZ] = [glideTo(rig.lead.x, aheadX * lead, 0.8, live), glideTo(rig.lead.z, aheadZ * lead, 0.8, live)];
    const climb = you.speed > 0.4 ? heightAt(you.at.x + aheadX * 1.5, you.at.z + aheadZ * 1.5) - you.at.y : 0;
    const slope = glideTo(rig.slope, MathUtils.clamp(climb * -0.22, -0.1, 0.16), 1, live);
    const yaw = glideTo(rig.yaw, view.yaw, 0.1, live);
    const level = glideTo(rig.pitch, view.pitch, 0.1, live) + slope + (rig.zoom.at - 1) * 0.12;

    const { focus } = rig;
    if (Math.hypot(focus.x.at - you.at.x, focus.z.at - you.at.z) > 3) {
      for (const axis of ['x', 'y', 'z'] as const) focus[axis] = glide(you.at[axis]);
    }
    const mid = listener ? 0.45 : 0;
    const soft = listener || talk > 0.05 ? 0.5 : 0.16;
    shot.at.set(
      glideTo(focus.x, you.at.x + ((listener?.x ?? 0) - you.at.x) * mid, soft, live) + leadX + glideTo(rig.beside.x, beside ? (beside.x - you.at.x) * 0.45 : 0, 0.8, live),
      glideTo(focus.y, you.at.y, 0.35, live) + 0.85 - talk * 0.12,
      glideTo(focus.z, you.at.z + ((listener?.z ?? 0) - you.at.z) * mid, soft, live) + leadZ + glideTo(rig.beside.z, beside ? (beside.z - you.at.z) * 0.45 : 0, 0.8, live),
    );
    // It sees obstacles a moment before you pass them, so there is time to come closer gently.
    const wanted = full + talk * (live.hides ? (aspect < 0.8 ? 1.2 : -0.6) : back - 0.6);
    const soon = ahead.copy(shot.at).addScaledVector(heading.set(aheadX, 0, aheadZ), you.speed * 0.45);
    const roomAt = (tilt: number) => Math.min(roomBehind(shot.at, yaw, level + tilt, wanted), roomBehind(soon, yaw + rig.turn.at * 0.3, level + tilt, wanted));
    if (roomAt(0) > wanted - 0.05) rig.dodgeTo = 0;
    else {
      const worth = (tilt: number) => roomAt(tilt) - Math.abs(tilt) * 1.5;
      for (const tilt of DODGES) if (level + tilt > 0.02 && level + tilt < 1.1 && worth(tilt) > worth(rig.dodgeTo) + 0.25) rig.dodgeTo = tilt;
    }
    const pitch = level + glideTo(rig.dodge, rig.dodgeTo, 0.45, live);
    // The room where the camera is heading, so that it does not first come close and then back off.
    const room = Math.max(roomAt(rig.dodge.at), Math.abs(rig.dodge.at - rig.dodgeTo) > 0.04 ? roomAt(rig.dodgeTo) * 0.8 : 0);
    const boom = glideTo(rig.boom, room, room < rig.boom.at ? 0.42 : 1, live);
    place(shot.from, shot.at, yaw, pitch, boom);
    // It slips around a trunk rather than through it.
    let [slipX, slipZ] = [0, 0];
    for (const { x, z, r, to } of POSTS) {
      const [dx, dz] = [shot.from.x - x, shot.from.z - z];
      const distance = Math.max(0.001, Math.hypot(dx, dz));
      if (distance > r + SLIP || shot.from.y > to) continue;
      const push = (r * 1.25 * (1 - distance / (r + SLIP))) / distance;
      slipX += dx * push;
      slipZ += dz * push;
    }
    shot.from.x += glideTo(rig.slip.x, slipX, 0.25, live);
    shot.from.z += glideTo(rig.slip.z, slipZ, 0.25, live);
    const low = heightAt(shot.from.x, shot.from.z) + 0.35 - shot.from.y;
    shot.from.y += Math.max(glideTo(rig.lift, Math.max(0, low), 0.2, live), low - 0.2);
    shot.fov = field + (live.still ? 0 : pace * 4);

    // The postcard: dock, boat and boathouse, seen from the shore
    const p = rig.postcard.get();
    if (p > 0.001) {
      const sway = live.still ? 0 : Math.sin(live.now * 0.12) * 0.7;
      const tall = aspect < 0.8;
      other.from.set(-1.9 + sway * 0.6, 2.7, 11.9);
      other.at.set(tall ? 4 : 2.6, tall ? -0.6 : 1.1, 4.6);
      other.fov = tall ? 66 : 52;
      blend(shot, other, p);
    }

    // The meeting
    const m = rig.table.get();
    live.wide = m > 0.6 ? rig.wide.get() : 1;
    if (m > 0.001) {
      const x = rig.side.get();
      const c = rig.close.get();
      const w = rig.wide.get();
      const tall = Math.max(1.12, 2.35 / aspect) * (1 - 0.07 * c);
      const headLine = MathUtils.lerp(0.44, 0.5, MathUtils.clamp((1.7 - aspect) / 0.7, 0, 1));
      other.from.set(x * 0.16, 1.32 + Math.max(0, -c) * 0.25, 1.9);
      other.at.set(x * 0.11, 0.87 - tall * (0.5 - headLine), -0.6);
      live.eye.copy(other.from).add(TABLE);
      const near = fovFor(tall, other);
      other.from.lerp(wideFrom, w);
      other.at.lerp(wideAt, w);
      const spread = Math.max(1.75, 2.7 / aspect) * (1 - 0.12 * c);
      other.fov = MathUtils.lerp(near, fovFor(spread, { from: wideFrom, at: wideAt, fov: 0 }), w);
      other.from.add(TABLE);
      other.at.add(TABLE);
      blend(shot, other, m);
    }

    shot.from.y = Math.max(shot.from.y, heightAt(shot.from.x, shot.from.z) + 0.3);
    // Draw every frame until the walking camera has come to rest.
    if (isMap && p < 0.001 && !live.still && (shot.from.distanceTo(rig.before) > 0.02 * live.delta || Math.abs(rig.raise.at - raise) > 0.001 || Math.abs(rig.aside.at - aside) > 0.001)) wake(live, 0.2);
    rig.before.copy(shot.from);
    camera.position.copy(shot.from);
    camera.lookAt(shot.at);
    camera.fov = shot.fov;
    camera.aspect = aspect;
    const [left, up] = [glideTo(rig.aside, aside, 0.7, live), glideTo(rig.raise, raise, 0.7, live)];
    if (Math.max(Math.abs(left), Math.abs(up)) > 0.001) camera.setViewOffset(size.width, size.height, left * size.width, up * size.height, size.width, size.height);
    else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateProjectionMatrix();
  });
  return null;
}

function place(out: Vector3, at: Vector3, yaw: number, pitch: number, boom: number) {
  return out.set(at.x + Math.sin(yaw) * Math.cos(pitch) * boom, at.y + Math.sin(pitch) * boom, at.z + Math.cos(yaw) * Math.cos(pitch) * boom);
}
