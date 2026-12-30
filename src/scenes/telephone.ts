/** Where the tin-can telephone hangs: on the post at the lower end of the rope, on the side where you stand. No three.js. */
import { stand } from '../game/calls';
import forest from './forest.json';
import { groundAt } from './walk';

const [x, , z] = forest.rope.ends[1];
/** The post it is nailed to, at the height of the grass. */
export const post = { x, z, y: groundAt(x, z) };
/** Which way it faces: 0 looks south, like everybody's heading. */
export const facing = Math.atan2(stand[0] - x, stand[1] - z);
/** How far the can hangs from the middle of the post, and how high: about where a rabbit has an ear. */
export const HANGS = { out: 0.34, up: 0.86 };
export const can = { x: x + Math.sin(facing) * HANGS.out, z: z + Math.cos(facing) * HANGS.out };
