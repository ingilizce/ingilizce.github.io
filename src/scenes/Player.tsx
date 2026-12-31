import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { MathUtils, Vector2, Vector3 } from 'three';
import { PHONE, isAtPhone, stand } from '../game/calls';
import { findKeyword, folk } from '../game/content';
import { findSpot, overheard, peopleAt, spotNear } from '../game/overhear';
import { hearStep, hearWater } from '../nature/nature';
import { useCalls } from '../stores/calls';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import { isCaught, useOverhear } from '../stores/overhear';
import { useWords } from '../stores/words';
import { companion, isWaiting, useStroll } from '../stores/stroll';
import { MEETING, gaze, isWalking, stick, useWorld } from '../stores/world';
import { LOST, PARTED, STROLL_PACE, THINK_PACE } from './beside';
import { ANKLE, blinkNow, clampTurn, modelUrl, rigOf, setEars, setFace, setLeg, sitLegs } from './body';
import forest from './forest.json';
import { armAt, bodyAt, footAt, gaitAt, spring, swing } from './gait';
import { centreOf } from './hideouts';
import { ease, mouthNow, turnTo, wake, type Live } from './live';
import { errandPartner } from './ErrandMark';
import { leavesLeft } from './Leaves';
import { areHome, placeOf } from './Neighbour';
import { aimHand, reach } from './rig';
import { can } from './telephone';
import { findPath, heightAt, isOnBoards, move, rayToGround, waterNear } from './walk';

const PACE = 2.5;
/** Beside somebody you walk slowly, and while you think about your reply even more so. */
function paceNow() {
  const talk = companion() && useStroll.getState().now!.talk!;
  return !talk || talk.step === 'parted' ? PACE : isWaiting(talk) ? STROLL_PACE : THINK_PACE;
}

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
/** With the stick of a gamepad, per second. */
const GAZE = { yaw: 2.6, pitch: 1.3, zoom: 1.1 };
const PITCH = { min: 0.06, max: 1.1 };
const ZOOM = { min: 0.55, max: 1.7 };
const ZOOM_KEYS: Record<string, number> = { Equal: 0.85, NumpadAdd: 0.85, Minus: 1.18, NumpadSubtract: 1.18 };
const isTyping = () => isMenuOpen() || !!document.activeElement?.closest('input, textarea, select');
const isOnControl = () => !!document.activeElement?.closest('button, a, summary');

/** Keys, drags on the picture to look around, wheel or two fingers to come closer, and taps to walk somewhere. Returns the keys held down. */
function useControls(live: Live) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const [held] = useState(() => new Set<string>());

  useEffect(() => {
    const canvas = gl.domElement;
    const stir = (spell?: number) => {
      wake(live, spell);
      invalidate();
    };
    const zoom = (by: number) => {
      live.view.zoom = MathUtils.clamp(live.view.zoom * by, ZOOM.min, ZOOM.max);
      stir();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isWalking() || isTyping() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (KEYS[e.code]) {
        // Not again for a key that is still down after a leaf has stopped you.
        if (!e.repeat) held.add(e.code);
        live.path = [];
        e.preventDefault();
        stir();
      } else if (ZOOM_KEYS[e.code]) zoom(ZOOM_KEYS[e.code]);
      else if (!e.repeat && (e.code === 'KeyE' || (e.code === 'Enter' && !isOnControl()))) {
        e.preventDefault();
        useWorld.getState().act();
        stir();
      } else if (!e.repeat && e.code === 'KeyP' && !useWords.getState().practice) {
        useWorld.getState().practise();
        stir();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => held.delete(e.code);
    const letGo = () => held.clear();
    // A gamepad is read elsewhere; it only wakes the picture.
    const onPad = () => stir();

    let drag: { id: number; x: number; y: number; moved: number } | null = null;
    let second: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (!isWalking() || second) return;
      if (drag) {
        // Two fingers are never a tap.
        drag.moved = 8;
        second = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (drag && second) {
        const finger = [drag, second].find((one) => one.id === e.pointerId);
        if (!finger) return;
        const apart = () => Math.max(30, Math.hypot(drag!.x - second!.x, drag!.y - second!.y));
        const before = apart();
        [finger.x, finger.y] = [e.clientX, e.clientY];
        zoom(before / apart());
        return;
      }
      if (drag?.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      drag = { ...drag, x: e.clientX, y: e.clientY, moved: drag.moved + Math.hypot(dx, dy) };
      if (drag.moved < 8) return;
      const { view } = live;
      view.yaw -= dx * 0.006;
      view.pitch = MathUtils.clamp(view.pitch + dy * 0.004, PITCH.min, PITCH.max);
      view.touchedAt = live.now;
      stir();
    };
    const onUp = (e: PointerEvent) => {
      if (second && (second.id === e.pointerId || drag?.id === e.pointerId)) {
        // The finger that stays goes on looking around.
        if (drag?.id === e.pointerId) drag = { ...second, moved: 8 };
        second = null;
        return;
      }
      if (drag?.id !== e.pointerId) return;
      const isTap = drag.moved < 8 && e.type === 'pointerup';
      drag = null;
      if (!isTap || !isWalking()) return;
      const box = canvas.getBoundingClientRect();
      const at = new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
      const far = new Vector3(at.x, at.y, 0.5).unproject(camera).sub(camera.position).normalize();
      const goal = tapped(camera.position, far) ?? rayToGround(camera.position.x, camera.position.y, camera.position.z, far.x, far.y, far.z);
      if (goal) {
        useStroll.getState().steer();
        live.path = findPath({ x: live.you.at.x, z: live.you.at.z }, goal);
      }
      stir();
    };
    const onWheel = (e: WheelEvent) => {
      if (!isWalking()) return;
      e.preventDefault();
      // Lines instead of pixels in some browsers; a pinch on a trackpad comes as small steps with ctrl.
      zoom(Math.exp(MathUtils.clamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * (e.ctrlKey ? 0.01 : 0.0016)));
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', letGo);
    window.addEventListener('pad', onPad);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', letGo);
      window.removeEventListener('pad', onPad);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [gl, camera, invalidate, live, held]);
  return held;
}

const [tableX, tableZ] = forest.clearing;
const [chairX, chairZ] = forest.seats[3];

/** Who is close enough to talk to, or else where you can hide or pick up the telephone. */
function whoIsNear(x: number, z: number) {
  const reachOf = (animal: string) => (animal === 'frog' ? 3.6 : 1.6);
  const isWithin = (animal: string, reach: number) => {
    const place = placeOf(animal);
    return Math.hypot(place.x - x, place.z - z) < reach;
  };
  // On a walk there is nobody else, until you lose each other.
  const beside = folk.find(({ id }) => id === companion());
  if (beside) return isWithin(beside.animal, useStroll.getState().now!.talk!.step === 'parted' ? PARTED : LOST) ? beside.id : null;
  // Whoever is on the way home has done enough talking.
  const one = folk.find(({ id, animal }) => areHome([id]) && isWithin(animal, reachOf(animal)));
  const spot = spotNear(x, z);
  const isTalkedAt = spot && areHome(peopleAt(findSpot(spot)!.place));
  return one?.id ?? (Math.hypot(tableX - x, tableZ - z) < 2.3 ? MEETING : (isTalkedAt ? spot : null) ?? (isAtPhone(x, z) ? PHONE : null));
}

/** Walking into a leaf picks it up; walking on lets go of it. True when there is a new one in your hand. */
function lookForLeaves(x: number, z: number) {
  const { find, left, pickUp, letGo } = useWords.getState();
  if (find) {
    const [leafX, leafZ] = findKeyword(find.word).at;
    if (Math.hypot(leafX - x, leafZ - z) > 3) letGo();
  }
  const leaf = leavesLeft().find((one) => Math.hypot(one.x - x, one.z - z) < 0.75);
  if (left && leaf?.id !== left) useWords.setState({ left: null });
  if (!leaf || leaf.id === find?.word || leaf.id === left) return false;
  pickUp(leaf.id);
  return true;
}

/** Someone or a leaf under the finger: you then walk to them, not to the ground behind them. */
function tapped(from: Vector3, direction: Vector3) {
  const spots = [...leavesLeft().map(({ x, z }) => ({ x, z, r: 0.4 })), ...folk.map(({ animal }) => ({ ...placeOf(animal), r: 0.6 })), { x: tableX, z: tableZ, r: 1.3 }, ...overheard.spots.map(({ at }) => ({ x: at[0], z: at[1], r: 0.9 })), { x: stand[0], z: stand[1], r: 0.9 }];
  let nearest: { x: number; z: number } | null = null;
  let nearestDistance = Infinity;
  for (const { x, z, r } of spots) {
    const to = new Vector3(x, heightAt(x, z) + 0.6, z).sub(from);
    const along = to.dot(direction);
    const miss = Math.sqrt(Math.max(0, to.lengthSq() - along * along));
    // Far away they are small, and fingers are not.
    if (along > 0 && along < nearestDistance && miss < Math.max(r, along * 0.05)) [nearest, nearestDistance] = [{ x, z }, along];
  }
  return nearest;
}

const shoulder = new Vector3();
const wrist = new Vector3();
const pole = new Vector3();
const fingers = new Vector3();
const palm = new Vector3();

/** You: a rabbit in a tie. */
export function Player({ live }: { live: Live }) {
  const { scene } = useGLTF(modelUrl('rabbit'), false, true);
  const rig = useMemo(() => rigOf(scene), [scene]);
  const held = useControls(live);
  const [me] = useState(() => ({
    /** Steps taken, in cycles of both feet: 0 is the left foot touching the ground. */
    step: 0,
    /** 0 standing, 1 on the move. */
    moving: 0,
    turn: 0,
    blinkAt: 2,
    wasSeated: false,
    speed: 0,
    up: 0,
    // What follows the body late, and overshoots.
    lean: spring(),
    bank: spring(),
    drop: spring(),
    ear: spring(),
    tip: spring(),
    tie: spring(),
    tieSide: spring(),
    bag: spring(),
    tail: spring(),
    /** 1 with the ears down and the knees bent, behind a bush. */
    duck: 0,
    /** How far your head turns to whoever walks beside you. */
    look: 0,
  }));

  useFrame(() => {
    const { now, still, you, view, delta } = live;
    const s = useGame.getState();
    const { parts } = rig;
    const isSeated = s.screen !== 'map';

    // You face whoever you talk to.
    const { talk, near } = useWorld.getState();
    const { practice } = useWords.getState();
    const listener = near && (talk?.id === near || practice?.who === near) ? near : null;
    const partner = listener && folk.find((one) => one.id === listener);
    const { now: listening } = useOverhear.getState();
    const spot = findSpot(listening?.spot ?? null);
    live.hides = !!spot;
    live.partner = partner ? placeOf(partner.animal) : spot ? centreOf(spot.place) : useCalls.getState().now?.isThere ? can : still && companion() ? null : errandPartner(near);
    if (live.partner) {
      const towards = Math.atan2(live.partner.x - you.at.x, live.partner.z - you.at.z);
      you.heading += turnTo(you.heading, towards) * (still ? 1 : 1 - Math.exp(-7 * delta));
    }

    if (isWalking() && (gaze.x || gaze.y || gaze.zoom)) {
      view.yaw -= gaze.x * GAZE.yaw * delta;
      view.pitch = MathUtils.clamp(view.pitch - gaze.y * GAZE.pitch * delta, PITCH.min, PITCH.max);
      view.zoom = MathUtils.clamp(view.zoom * Math.exp(gaze.zoom * GAZE.zoom * delta), ZOOM.min, ZOOM.max);
      if (gaze.x || gaze.y) view.touchedAt = now;
    }

    // Where to
    let [x, y] = stick.rests ? [0, 0] : [stick.x, stick.y];
    for (const key of held) {
      x += KEYS[key][0];
      y += KEYS[key][1];
    }
    if (!isWalking()) {
      x = y = 0;
      held.clear();
      live.path = [];
    }
    let push = Math.min(1, Math.hypot(x, y));
    let direction = Math.atan2(-Math.sin(view.yaw) * y + Math.cos(view.yaw) * x, -Math.cos(view.yaw) * y - Math.sin(view.yaw) * x);
    if (push > 0.05) {
      live.path = [];
      useStroll.getState().steer();
    }
    while (live.path.length && Math.hypot(live.path[0].x - you.at.x, live.path[0].z - you.at.z) < 0.22) live.path.shift();
    if (push <= 0.05 && live.path.length) {
      push = 1;
      direction = Math.atan2(live.path[0].x - you.at.x, live.path[0].z - you.at.z);
    }

    // Walk
    you.speed = ease(you.speed, push > 0.05 ? push * paceNow() : 0, push > 0.05 ? 7 : 11, live);
    if (you.speed < 0.02) you.speed = 0;
    if (isSeated) {
      you.at.set(chairX, forest.floor, chairZ);
      you.heading = Math.PI;
      you.speed = 0;
    } else if (me.wasSeated) {
      // You get up beside your chair.
      you.at.set(chairX + 0.7, 0, chairZ + 0.9);
      view.yaw = 0.25;
      view.pitch = 0.3;
    } else if (you.speed > 0) {
      const before = turnTo(you.heading, direction);
      if (push > 0.05) you.heading += before * (1 - Math.exp(-9 * delta));
      me.turn = ease(me.turn, push > 0.05 ? before : 0, 8, live);
      const at = { x: you.at.x, z: you.at.z };
      const came = move(at, Math.sin(you.heading) * you.speed * delta, Math.cos(you.heading) * you.speed * delta);
      if (live.path.length && came < you.speed * delta * 0.1) live.path = [];
      you.at.x = at.x;
      you.at.z = at.z;
      const next = me.step + came / gaitAt(you.speed).stride;
      // A foot lands at every half: the left one at 0, the right one between.
      if (Math.floor(next * 2) !== Math.floor(me.step * 2) && you.speed > 0.3) {
        hearStep(isOnBoards(at.x, at.z) ? 'wood' : 'grass', Math.floor(next * 2) % 2 ? 1 : -1, 0.4 + 0.6 * Math.min(1, you.speed / PACE));
        hearWater(waterNear(at.x, at.z));
      }
      me.step = next % 1;
      wake(live, 0.6);
    } else me.turn = 0;
    if (isSeated && !me.wasSeated) hearWater(waterNear(chairX, chairZ));
    me.wasSeated = isSeated;
    if (!isSeated) {
      const ground = heightAt(you.at.x, you.at.z);
      you.at.y = Math.abs(you.at.y - ground) > 0.6 ? ground : ease(you.at.y, ground, 18, live);
      if (isWalking()) {
        useWorld.getState().setNear(whoIsNear(you.at.x, you.at.z));
        if (!isMenuOpen() && !companion() && lookForLeaves(you.at.x, you.at.z)) {
          // You stop to read it.
          held.clear();
          live.path = [];
          stick.rests = true;
        }
      }
    }
    scene.position.copy(you.at);
    scene.rotation.y = you.heading;
    // From your own chair you do not see yourself.
    scene.visible = !isSeated || live.wide > 0.5;

    // Body
    const gait = gaitAt(you.speed);
    const { run } = gait;
    me.moving = ease(me.moving, Math.min(1, you.speed / 0.5), 14, live);
    const { moving } = me;
    const idle = still || isSeated ? 0 : 1 - moving;
    const breath = still ? 0 : Math.sin(now * 1.8);
    // Standing, the weight goes from one leg to the other now and then.
    const weight = Math.tanh(Math.sin(now * 0.42) * 3) * idle;
    const body = bodyAt(me.step, gait);
    const calm = still ? 0.35 : 1;
    const gather = delta > 0 && !still ? MathUtils.clamp((you.speed - me.speed) / delta, -14, 14) : 0;
    me.speed = you.speed;
    // Into the run, back when stopping, and into the bend.
    const lean = still ? run * 0.12 : swing(me.lean, moving * (0.03 + run * 0.17) + gather * 0.018, 130, 15, delta);
    const bank = still ? 0 : swing(me.bank, -me.turn * run * 0.2, 90, 14, delta);
    // When they notice you, the ears come up again.
    me.duck = ease(me.duck, live.hides && !isCaught(listening) ? 1 : 0, 8, live);
    const drop = (still ? 0 : swing(me.drop, Math.max(0, -gather) * 0.0028, 190, 13, delta)) + me.duck * 0.06;
    const up = body.up * moving * calm;
    const hipY = isSeated ? forest.stool + 0.035 : rig.hip.y + 0.007 * (1 - run * moving) + up - drop + breath * 0.002 - Math.abs(weight) * 0.004;
    parts.torso.position.set(body.sway * moving * calm + weight * 0.016, hipY, 0);
    parts.torso.rotation.set(lean * 0.55 + breath * 0.004, body.yaw * moving, bank * 0.6 + body.roll * moving * calm + weight * 0.035);
    // The chest turns against the hips and gives a little on every landing.
    parts.chest.position.y = rig.waist.y + Math.min(0, up) * 0.35 - drop * 0.4 + breath * 0.0025;
    parts.chest.rotation.set(lean * 0.6 - up * moving * 1.2 + breath * 0.008, -body.yaw * 2.1 * moving, bank * 0.5 - body.roll * 1.5 * moving * calm - weight * 0.05);
    // The head keeps its eyes on the way ahead, and looks into a bend first.
    const { company } = live;
    me.look = ease(me.look, company ? clampTurn(turnTo(you.heading, Math.atan2(company.x - you.at.x, company.z - you.at.z)), 1) * 0.5 : 0, 4, live);
    const glance = me.look + (still ? 0 : Math.sin(now * 0.45) * 0.22 * idle);
    parts.head.rotation.set(-lean * 0.95 + up * moving * 0.8 - breath * 0.012, body.yaw * 1.1 * moving + glance + me.turn * 0.35, -bank * 0.8 + body.roll * 0.5 * moving + Math.sin(now * 0.7) * 0.025 * idle);
    you.head.set(0, hipY + rig.neck.y + 0.17, 0).applyAxisAngle(scene.up, you.heading).add(you.at);

    // Ears, tie, satchel and tail are thrown up as the body falls, and the other way round.
    const rise = delta > 0 && !still ? MathUtils.clamp((up - me.up) / delta, -1, 1) : 0;
    me.up = up;
    const ear = still ? run * 0.3 : swing(me.ear, run * 0.38 + rise * 0.45 + gather * 0.02, 210, 15, delta);
    const tip = still ? 0 : swing(me.tip, run * 0.28 + rise * 1.25 + gather * 0.03 + breath * 0.03, 95, 8, delta);
    if (rig.tie) {
      const lift = still ? 0 : swing(me.tie, lean * 1.1 + run * 0.12 - rise * 0.45, 120, 8, delta);
      rig.tie.rotation.set(-Math.max(0, lift), 0, still ? 0 : swing(me.tieSide, -bank - body.sway * 9 * moving - weight * 0.03, 70, 6, delta));
    }
    rig.bag?.rotation.set(still ? 0 : swing(me.bag, lean * 0.4 - gather * 0.02 + body.yaw * 1.6 * moving, 80, 6, delta), 0, Math.max(0, -rise) * 0.2);
    const wag = still ? 0 : swing(me.tail, rise * 0.7, 160, 9, delta);

    const mood = s.screen === 'result' ? (s.ending === 'great' ? 1 : s.ending === 'bad' ? -1 : 0) : 0;
    setEars(rig, 'rabbit', ear + me.duck * 0.95 + (mood < 0 ? 0.7 : 0) - (mood > 0 ? 0.1 : 0), breath * 0.03);
    // Now and then one ear flicks.
    const flick = idle * Math.max(0, Math.sin(now * 0.9)) ** 60 * Math.sin(now * 26) * 0.3;
    rig.earTips.forEach((one, i) => one?.rotation.set(-tip * 0.9 - (i ? flick : 0), 0, (i ? -1 : 1) * 0.1 * run));
    rig.tail?.rotation.set(wag, Math.sin(now * 9) * (still ? 0 : 0.1 * Math.max(0, mood)), 0);
    const talks = live.talking === 'you' && !still ? mouthNow(live, now) : 0;
    setFace(rig, { lid: blinkNow(me, now, still), slant: mood < 0 ? -0.35 : 0, lift: run * 0.004, mouth: { smile: mood < 0 ? 0 : 0.55, frown: mood < 0 ? 0.8 : 0, open: talks } });

    // Legs and arms
    if (isSeated) sitLegs(rig, hipY);
    else {
      const [sin, cos] = [Math.sin(you.heading), Math.cos(you.heading)];
      for (const side of [1, -1] as const) {
        const foot = footAt(me.step + (side === 1 ? 0 : 0.5), gait, rig.ball, ANKLE);
        const x = rig.leg.x * MathUtils.lerp(1.05, 1 - run * 0.4, moving);
        const z = MathUtils.lerp(side * 0.016, foot.z, moving);
        // Each foot finds its own ground, on slopes and steps.
        const [worldX, worldZ] = [you.at.x + side * x * cos + z * sin, you.at.z - side * x * sin + z * cos];
        const ground = MathUtils.clamp(heightAt(worldX, worldZ) - you.at.y, -0.06, 0.09);
        setLeg(rig, side, x, MathUtils.lerp(ANKLE, foot.y, moving) + ground, z, foot.pitch * moving, foot.toes * moving);
      }
    }
    parts.torso.updateMatrix();
    parts.chest.updateMatrix();
    for (const side of [1, -1] as const) {
      const end = side === 1 ? 'L' : 'R';
      const hand = parts[`hand${end}`];
      const toScene = (v: Vector3) => v.applyMatrix4(parts.chest.matrix).applyMatrix4(parts.torso.matrix);
      shoulder.set(side * rig.shoulder.x, rig.shoulder.y - rig.hip.y - rig.waist.y, 0);
      if (isSeated) {
        toScene(shoulder);
        wrist.set(side * 0.1, 0.565, 0.2);
        aimHand(hand.quaternion, fingers.set(-side * 0.7, 0, 1), palm.set(0, -1, 0));
        pole.set(side * 0.5, -0.4, -1);
      } else {
        // An arm goes with the leg on the other side.
        const arm = armAt(me.step + (side === 1 ? 0.5 : 0), gait);
        const upper = MathUtils.lerp(0.06 + breath * 0.015, arm.upper, moving);
        const fore = upper + MathUtils.lerp(0.38 + weight * side * 0.06, arm.bend, moving);
        const forward = Math.sin(upper) * rig.upperArm + Math.sin(fore) * rig.foreArm;
        const down = Math.cos(upper) * rig.upperArm + Math.cos(fore) * rig.foreArm;
        // Clear of the belly at the side, in towards the middle in front of it,
        // and the left one clear of the satchel.
        const out = 0.088 - Math.max(0, forward) * 0.55 - down * 0.02 + (side === 1 ? 0.03 * MathUtils.smoothstep(-forward, -0.06, 0.04) : 0);
        wrist.set(shoulder.x + side * out, shoulder.y - down, forward);
        toScene(shoulder);
        toScene(wrist);
        aimHand(hand.quaternion, fingers.set(-side * 0.25 * moving, -Math.cos(fore + 0.15), Math.sin(fore + 0.15)), palm.set(-side, 0, -0.2));
        pole.set(side * 0.55, -0.25, -1);
      }
      reach(parts[`upperArm${end}`], parts[`foreArm${end}`], hand, shoulder, wrist, pole, rig.upperArm, rig.foreArm);
    }
  });

  return <primitive object={scene} />;
}
