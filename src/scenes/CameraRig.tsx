import { useFrame, useThree } from '@react-three/fiber';
import { animate, motionValue } from 'motion';
import { useState } from 'react';
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { useGame } from '../stores/game';
import { useWorld } from '../stores/world';
import { partner } from './director';
import forest from './forest.json';
import { ease, turnTo, wake, type Live } from './live';
import { heightAt } from './walk';

const FOCUS = { left: -1, middle: 0, right: 1 };
const DOLLY = { type: 'spring', stiffness: 26, damping: 11 } as const;
const GLIDE = { type: 'spring', stiffness: 9, damping: 6.2 } as const;

const [tableX, tableZ] = forest.clearing;
const TABLE = new Vector3(tableX, forest.floor, tableZ);

/** What the camera must not fly into: tree crowns and roofs, as x, z, radius and the height where they begin. */
const CROWNS = [
  ...forest.plants.flame.map(([x, z, y, , scale]) => [x, z, 1.25 * scale, y + 0.9 * scale]),
  ...forest.plants.cloud.map(([x, z, y, , scale]) => [x, z, 1.85 * scale, y + 1.6 * scale]),
  ...forest.blocks.filter(([, , r]) => r > 1.2).map(([x, z, r]) => [x, z, r + 0.35, -1]),
];
const isHidden = (p: Vector3) =>
  p.y < heightAt(p.x, p.z) + 0.25 || CROWNS.some(([x, z, r, from]) => p.y > from && p.y < from + 5 && Math.hypot(p.x - x, p.z - z) < r);

type Shot = { from: Vector3; at: Vector3; fov: number };
const newShot = (): Shot => ({ from: new Vector3(), at: new Vector3(), fov: 40 });
const blend = (a: Shot, b: Shot, t: number) => {
  a.from.lerp(b.from, t);
  a.at.lerp(b.at, t);
  a.fov += (b.fov - a.fov) * t;
};
/** Field of view that shows `tall` metres at the target. */
const fovFor = (tall: number, shot: Shot) => 2 * MathUtils.radToDeg(Math.atan(tall / 2 / shot.from.distanceTo(shot.at)));

const probe = new Vector3();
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
    boom: 3.4,
    talk: 0,
    focus: new Vector3().copy(live.you.at),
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

    // Behind the rabbit
    const { you, view } = live;
    if (you.speed > 0.4 && live.now - view.touchedAt > 1.4) {
      const off = turnTo(view.yaw, you.heading + Math.PI);
      // Running towards the camera must not spin it around.
      if (Math.abs(off) < 2.3) view.yaw += off * (1 - Math.exp(-0.9 * live.delta));
    }
    // In a conversation both are in the picture: from the side, on whichever side the camera already is.
    const { partner: listener } = live;
    rig.talk = ease(rig.talk, listener ? 1 : 0, 4, live);
    if (listener && live.now - view.touchedAt > 0.6) {
      const behind = Math.atan2(you.at.x - listener.x, you.at.z - listener.z);
      const off = turnTo(behind, view.yaw);
      view.yaw += turnTo(view.yaw, behind + (off < 0 ? -1 : 1) * 1.05) * (live.still ? 1 : 1 - Math.exp(-3 * live.delta));
      view.pitch = ease(view.pitch, 0.16, 3, live);
    }
    const mid = listener ? 0.45 : 0;
    rig.focus.x = ease(rig.focus.x, you.at.x + ((listener?.x ?? 0) - you.at.x) * mid, listener || rig.talk > 0.05 ? 4 : 12, live);
    rig.focus.y = ease(rig.focus.y, you.at.y, 6, live);
    rig.focus.z = ease(rig.focus.z, you.at.z + ((listener?.z ?? 0) - you.at.z) * mid, listener || rig.talk > 0.05 ? 4 : 12, live);
    if (rig.focus.distanceTo(you.at) > 3) rig.focus.copy(you.at);
    shot.at.copy(rig.focus);
    shot.at.y += 0.85 - rig.talk * 0.12;
    const full = (aspect < 0.8 ? 4.6 : 3.7) - rig.talk * 0.6;
    let boom = 0.9;
    for (; boom < full; boom += 0.2) {
      place(probe, shot.at, view, boom + 0.35);
      if (isHidden(probe)) break;
    }
    rig.boom = ease(rig.boom, Math.min(boom, full), boom < rig.boom ? 14 : 2.5, live);
    place(shot.from, shot.at, view, rig.boom);
    shot.fov = aspect < 0.8 ? 52 : 44;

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
    camera.position.copy(shot.from);
    camera.lookAt(shot.at);
    camera.fov = shot.fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  });
  return null;
}

function place(out: Vector3, at: Vector3, { yaw, pitch }: Live['view'], boom: number) {
  return out.set(at.x + Math.sin(yaw) * Math.cos(pitch) * boom, at.y + Math.sin(pitch) * boom, at.z + Math.cos(yaw) * Math.cos(pitch) * boom);
}
