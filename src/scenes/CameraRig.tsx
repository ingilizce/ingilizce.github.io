import { useFrame, useThree } from '@react-three/fiber';
import { animate, motionValue } from 'motion';
import { useState } from 'react';
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { useGame } from '../stores/game';
import { partner } from './director';
import { wake, type Live } from './live';

const FOCUS = { left: -1, middle: 0, right: 1 };
const DOLLY = { type: 'spring', stiffness: 26, damping: 11 } as const;

const from = new Vector3();
const at = new Vector3();
const wideFrom = new Vector3(3.5, 3.1, 5.2);
const wideAt = new Vector3(0.12, 0.84, -0.3);

/**
 * `wide` 1 shows the whole set, 0 is the view from your chair. `side` follows the person you talk to.
 * `close` moves in after a good meeting and out after a bad one.
 */
export function CameraRig({ live }: { live: Live }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const [rig] = useState(() => ({ wide: motionValue(1), side: motionValue(0), close: motionValue(0), shot: '' }));

  useFrame(({ size }) => {
    const s = useGame.getState();
    const seat = partner(s);
    const wide = s.screen === 'briefing' ? 1 : 0;
    const side = seat ? FOCUS[seat] : 0;
    const close = s.screen !== 'result' ? (seat ? 0.35 : 0) : s.ending === 'great' ? 0.6 : s.ending === 'bad' ? -1 : 0;
    const shot = `${wide} ${side} ${close}`;
    if (shot !== rig.shot) {
      const cut = live.still || rig.shot === '';
      rig.shot = shot;
      wake(live, 3);
      for (const [value, goal] of [[rig.wide, wide], [rig.side, side], [rig.close, close]] as const) {
        if (cut) value.jump(goal);
        else animate(value, goal, DOLLY);
      }
    }

    const w = rig.wide.get();
    const x = rig.side.get();
    const c = rig.close.get();
    const aspect = size.width / size.height;

    // From your chair. `tall` is the height of the view at the people.
    const tall = Math.max(1.04, 1.74 / aspect) * (1 - 0.07 * c);
    const headLine = MathUtils.lerp(0.4, 0.46, MathUtils.clamp((1.7 - aspect) / 0.7, 0, 1));
    from.set(x * 0.16, 1.42 + Math.max(0, -c) * 0.25, 1.55);
    at.set(x * 0.11, 1.2 - tall * (0.5 - headLine), -0.92);
    const near = 2 * MathUtils.radToDeg(Math.atan(tall / 2 / from.distanceTo(at)));

    const far = 2 * MathUtils.radToDeg(Math.atan(Math.max(1.92, 2.8 / aspect) / wideFrom.distanceTo(wideAt)));
    camera.position.lerpVectors(from, wideFrom, w);
    at.lerp(wideAt, w);
    camera.lookAt(at);
    camera.fov = MathUtils.lerp(near, far, w);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    live.eye.copy(from);
  });
  return null;
}
