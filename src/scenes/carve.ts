/** Makes wood out of the menu: planks as large as its buttons, with their words and icons on them. Lengths are in metres. */
import {
  BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, Group, LatheGeometry,
  Mesh, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, TubeGeometry, Vector2, Vector3, type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fitOf } from '../components/useFit';
import { leafGeometry } from './leaf';
import { paint } from './shaders/paint';

/** How much larger the page is than its design: on a television every length grows (see `html` in global.css). */
export let scale = 1;
/** One pixel of the page. A plank is then about as large as those of the dock. */
export let PIXEL = 1 / 240;
/** Reads the size of the page. True when it has changed, and all planks must be made again. */
export function measure() {
  const now = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
  if (now === scale) return false;
  scale = now;
  PIXEL = 1 / 240 / now;
  return true;
}
const THICK = 0.11;
/** In pixels: a narrower piece hangs from one rope and needs no nails. */
export const NARROW = 100;

const TONES = { light: '#e6bf8c', pale: '#c79f7d', dark: '#8a5a45', teal: '#3f8576', slice: '#efcf9d' } as const;
export type Tone = keyof typeof TONES;
const GOLD = '#e8ad35';
const BARK = '#75503d';

/** Its own copies: a material that is drawn under two sets of lights is prepared again in every frame. */
const wood = paint({ facet: 1, grain: 0.8 });
const smooth = paint({ facet: 0.5, grain: 2.2, rim: 0.35 });

function randomFrom(seed: number) {
  let state = (seed * 7919 + 17) % 2147483647;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

const tint = new Color();
/** Gives a geometry one colour, or one for each point. */
function dye(geometry: BufferGeometry, color: string | ((x: number, y: number, z: number) => string)) {
  const at = geometry.getAttribute('position');
  const colors = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) tint.set(typeof color === 'string' ? color : color(at.getX(i), at.getY(i), at.getZ(i))).toArray(colors, i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

function solid(geometry: BufferGeometry, material: Material = wood) {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A hand-cut plank with worn edges. Its front is at z = 0. */
function plankGeometry(w: number, h: number, color: string, random: () => number, thick = THICK) {
  const steps = Math.max(2, Math.round(w / 0.42));
  const edge = Math.min(0.03, h / 4);
  // Small pieces are cut with more care.
  const care = Math.min(1, h / 0.2) ** 2;
  const uneven = (by: number) => (random() - 0.5) * by * care;
  const rings = Array.from({ length: steps + 1 }, (_, i) => {
    const isEnd = i === 0 || i === steps;
    const x = -w / 2 + (w * i) / steps + (isEnd ? uneven(0.03) : uneven(0.12));
    const [top, low, back] = [h / 2 + uneven(0.022), -h / 2 + uneven(0.022), isEnd ? -edge : 0];
    const side = isEnd ? Math.sign(x) * -edge * 0.2 : 0;
    return [
      [x + side, low, -thick], [x, low, -edge + back * 0.4], [x + side, low + edge, back], [x + side, uneven(h * 0.2), back - random() * 0.012 * care],
      [x + side, top - edge, back], [x, top, -edge + back * 0.4], [x + side, top, -thick],
    ];
  });
  const points: number[] = [];
  const colors: number[] = [];
  const face = (corners: number[][], k: number) => {
    tint.set(color).multiplyScalar(k);
    for (const corner of corners) {
      points.push(...corner);
      colors.push(tint.r, tint.g, tint.b);
    }
  };
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < 6; j++) {
      const [a, b, c, d] = [rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]];
      const k = 1 + (random() - 0.5) * 0.1;
      face([a, b, c], k);
      face([a, c, d], k + (random() - 0.5) * 0.05);
    }
  }
  // Sawn ends are lighter.
  for (const [ring, isLeft] of [[rings[0], true], [rings[steps], false]] as const) {
    for (let j = 1; j < 6; j++) face(isLeft ? [ring[0], ring[j], ring[j + 1]] : [ring[0], ring[j + 1], ring[j]], 1.18);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function board(w: number, h: number, tone: Tone, hasNails: boolean, random: () => number) {
  const color = `#${tint.set(TONES[tone]).multiplyScalar(1 + (random() - 0.5) * 0.12).getHexString()}`;
  const group = new Group().add(solid(plankGeometry(w, h, color, random)));
  // One at each rope
  for (const side of hasNails ? [-1, 1] : []) {
    const nail = solid(dye(new CylinderGeometry(0.017, 0.022, 0.02, 6), '#4b3a3a'), smooth);
    nail.rotation.x = Math.PI / 2;
    nail.position.set(side * (w / 2 - 0.055), h / 2 - Math.min(0.09, h / 2), 0.006);
    group.add(nail);
  }
  return group;
}

/** A slice of a branch, for the small round buttons. */
function slice(size: number) {
  const r = size / 2;
  const line = [[0, 0], [r * 0.45, 0], [r * 0.5, 0], [r * 0.84, 0], [r * 0.88, -0.004], [r, -0.02], [r * 0.98, -THICK * 0.8]];
  const geometry = new LatheGeometry(line.map(([x, y]) => new Vector2(x, y)).reverse(), 11).rotateX(Math.PI / 2);
  dye(geometry, (x, y) => {
    const far = Math.hypot(x, y) / r;
    return far > 0.86 ? BARK : far > 0.47 && far < 0.52 ? '#d3a472' : TONES.slice;
  });
  const mesh = solid(geometry);
  mesh.position.z = 0.05;
  return new Group().add(mesh);
}

/** The handle of a switch. */
function acorn(size: number) {
  const lathe = (line: number[][], color: string) => solid(dye(new LatheGeometry(line.map(([x, y]) => new Vector2(x * size, y * size)), 9), color), smooth);
  return new Group().add(
    lathe([[0, -0.56], [0.1, -0.5], [0.3, -0.3], [0.38, -0.05], [0.36, 0.12]], '#d98f45'),
    lathe([[0.36, 0.08], [0.46, 0.08], [0.47, 0.18], [0.36, 0.34], [0.12, 0.42], [0.07, 0.44], [0.06, 0.6], [0, 0.61]], '#7a4a30'),
  );
}

export type Switch = { knob: Group; reach: number; isOn: boolean; at: number };

function makeSwitch(w: number, h: number, isOn: boolean, random: () => number): Switch & { group: Group } {
  const slot = solid(plankGeometry(w, h * 0.62, isOn ? TONES.teal : '#5d4238', random, 0.03));
  slot.position.z = 0.03;
  const knob = acorn(h * 0.95);
  knob.position.z = 0.09;
  return { group: new Group().add(slot, knob), knob, reach: w / 2 - h * 0.4, isOn, at: isOn ? 1 : -1 };
}

/** An icon laid from twigs along the lines of its drawing. */
function twigs(svg: SVGSVGElement, scale: number, color: string) {
  const group = new Group();
  for (const path of svg.querySelectorAll('path')) {
    for (const part of path.getAttribute('d')!.split(/(?=M)/)) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('d', part);
      const length = line.getTotalLength();
      const count = Math.max(2, Math.ceil(length / 1.6));
      const points = Array.from({ length: count + 1 }, (_, i) => {
        const { x, y } = line.getPointAtLength((length * i) / count);
        return new Vector3((x - 12) * scale, (12 - y) * scale, 0);
      });
      const curve = new CatmullRomCurve3(points, false, 'catmullrom', 0);
      const mesh = solid(dye(new TubeGeometry(curve, count, 1.35 * scale, 5), color), smooth);
      mesh.position.z = 0.022;
      group.add(mesh);
      // Round ends, so that a dot is a dot.
      for (const end of [points[0], points[count]]) {
        const cap = solid(dye(new CylinderGeometry(1.35 * scale, 1.35 * scale, 2.2 * scale, 6), color), smooth);
        cap.rotation.x = Math.PI / 2;
        cap.position.copy(end).setZ(0.022);
        group.add(cap);
      }
    }
  }
  return group;
}

/** The words of a plank, painted where the page has them, with a light edge below as if cut into the wood. */
function lettering(element: Element, box: DOMRect, isMine: (node: Node) => boolean) {
  const scale = Math.min(2, devicePixelRatio);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(box.width * scale);
  canvas.height = Math.ceil(box.height * scale);
  const context = canvas.getContext('2d')!;
  context.scale(scale, scale);
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const fit = fitOf(element);
  let isEmpty = true;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement!;
    // Words for screen readers only are squeezed into one pixel.
    if (!isMine(node) || (parent.closest('.sr-only, .tool-name')?.getBoundingClientRect().width ?? 2) <= 1) continue;
    const style = getComputedStyle(parent);
    context.font = `${style.fontWeight} ${parseFloat(style.fontSize) * fit}px ${style.fontFamily}`;
    if ('letterSpacing' in context) context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    const isDark = new Color(style.color).getHSL({ h: 0, s: 0, l: 0 }).l < 0.5;
    // Word by word, so that the lines break where the page breaks them.
    for (const word of (node as Text).data.matchAll(/\S+/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const at = range.getClientRects()[0];
      if (!at?.width) continue;
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = context.measureText(word[0]);
      const [x, y] = [at.left - box.left, at.top - box.top + (at.height * up) / (up + down)];
      context.fillStyle = isDark ? 'rgb(255 244 214 / 0.55)' : 'rgb(30 18 16 / 0.6)';
      context.fillText(word[0], x, y + (isDark ? 1.2 : -1.2));
      context.fillStyle = style.color;
      context.fillText(word[0], x, y);
      isEmpty = false;
    }
  }
  if (isEmpty) return null;
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new Mesh(
    new PlaneGeometry(box.width * PIXEL, box.height * PIXEL),
    new MeshLambertMaterial({ map, transparent: true, depthWrite: false }),
  );
  mesh.receiveShadow = true;
  mesh.position.z = 0.004;
  return mesh;
}

/** Joins what shares a material, so that a plank with all its parts is drawn in two or three strokes. */
function fuse(group: Group, apart?: Group) {
  group.updateMatrixWorld(true);
  const parts = new Map<Material, Mesh[]>([[wood, []], [smooth, []]]);
  group.traverse((o) => {
    if (o instanceof Mesh && !apart?.getObjectById(o.id)) parts.get(o.material)?.push(o);
  });
  for (const [material, meshes] of parts) {
    if (meshes.length < 2) continue;
    const pieces = meshes.map((mesh) => {
      const piece = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      piece.deleteAttribute('uv');
      return piece.applyMatrix4(mesh.matrixWorld);
    });
    group.add(solid(mergeGeometries(pieces), material));
    pieces.forEach((piece) => piece.dispose());
    meshes.forEach((mesh) => {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    });
  }
}

export type Carving = { group: Group; toggle: Switch | null };

/** Builds what the page shows in `element`. Pieces with their own `data-wood` inside it are left to themselves. */
export function carve(element: HTMLElement, seed: number): Carving {
  const box = element.getBoundingClientRect();
  const random = randomFrom(seed + 1);
  const tone = (element.dataset.wood || 'light') as Tone;
  const [w, h] = [box.width * PIXEL, box.height * PIXEL];
  const isMine = (node: Node) => (node instanceof Element ? node : node.parentElement!).closest('[data-wood]') === element;
  const place = (part: Group | Mesh, at: DOMRect) => {
    part.position.x = (at.left + at.width / 2 - box.left - box.width / 2) * PIXEL;
    part.position.y = (box.top + box.height / 2 - at.top - at.height / 2) * PIXEL;
    group.add(part);
  };
  const group = tone === 'slice' ? slice(Math.min(w, h)) : board(w, h, tone, box.width >= NARROW * scale && !element.parentElement!.closest('[data-wood]'), random);
  const words = lettering(element, box, isMine);
  if (words) group.add(words);

  for (const svg of element.querySelectorAll('svg')) {
    const at = svg.getBoundingClientRect();
    // Where there is no page to turn to, the slice stays blank.
    if (!at.width || !isMine(svg) || (tone === 'slice' && element.ariaDisabled === 'true')) continue;
    const icon = twigs(svg, (at.width / 24) * PIXEL, tone === 'light' || tone === 'slice' || tone === 'pale' ? '#4c3037' : '#fbe7bd');
    if (tone === 'slice') icon.position.z = 0.05;
    place(icon, at);
  }
  // How well each phrase is known, or how far the meeting is: a peg that fills with gold.
  for (const cell of element.querySelectorAll<HTMLElement>('.cells > span, .tick')) {
    const at = cell.getBoundingClientRect();
    const { state } = cell.dataset;
    const filled = state ? 1 : parseFloat(getComputedStyle(cell).getPropertyValue('--filled')) / 100 || 0;
    const [cw, ch] = [at.width * PIXEL, at.height * PIXEL];
    const peg = new Group().add(solid(plankGeometry(cw, ch, tone === 'teal' ? '#2f5f56' : '#5b3a30', random, 0.03)));
    if (filled) {
      const gold = solid(plankGeometry(cw, ch * filled, state === 'now' ? '#fff1d3' : GOLD, random, 0.05));
      gold.position.set(0, (ch * (filled - 1)) / 2, 0.02);
      peg.add(gold);
    }
    peg.position.z = 0.015;
    place(peg, at);
  }
  // A leaf for each keyword, or the hollow where it will go.
  element.querySelectorAll<HTMLElement>('.leaves > span').forEach((cell, i) => {
    const at = cell.getBoundingClientRect();
    if (!at.width) return;
    const { box: known } = cell.dataset;
    const size = Math.min(at.width, at.height) * PIXEL * (known ? 0.92 + Number(known) * 0.06 : 0.8);
    const leaf = new Group().add(solid(leafGeometry(size, known ? getComputedStyle(cell).color : '#5b3a30'), smooth));
    leaf.rotation.set(0, 0, -0.35 + ((i * 7) % 5) * 0.06);
    if (known) leaf.rotation.x = -0.25;
    leaf.position.z = known ? 0.05 : 0.012;
    place(leaf, at);
  });
  const track = element.querySelector('.switch');
  let toggle: Switch | null = null;
  if (track) {
    const at = track.getBoundingClientRect();
    const made = makeSwitch(at.width * PIXEL, at.height * PIXEL, element.getAttribute('aria-checked') === 'true', random);
    place(made.group, at);
    toggle = made;
  }
  fuse(group, toggle?.knob);
  return { group, toggle };
}

/** Two strands around each other, hanging down from y = 0. */
export function rope(length: number, hasKnot = true) {
  const group = new Group();
  const count = Math.max(8, Math.round(length / 0.035));
  for (const turn of [0, Math.PI]) {
    const points = Array.from({ length: count + 1 }, (_, i) => new Vector3(Math.cos(i * 0.75 + turn) * 0.011, (-length * i) / count, Math.sin(i * 0.75 + turn) * 0.011));
    group.add(solid(dye(new TubeGeometry(new CatmullRomCurve3(points), count, 0.014, 4), turn ? '#dcb987' : '#c79c68'), smooth));
  }
  if (!hasKnot) return group;
  const knot = solid(dye(new CylinderGeometry(0.03, 0.036, 0.06, 7), '#c79c68'), smooth);
  knot.position.y = -length;
  return group.add(knot);
}

/** A post that holds a plank from below, from y = 0 down. */
export function post(length: number, seed: number) {
  const stick = solid(plankGeometry(length, 0.09, BARK, randomFrom(seed + 1), 0.08));
  stick.rotation.z = Math.PI / 2;
  stick.position.y = -length / 2;
  return new Group().add(stick);
}

/** Frees the memory on the graphics card. The two shared materials stay. */
export function discard(group: Group) {
  group.removeFromParent();
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    if (o.material === wood || o.material === smooth) return;
    o.material.map?.dispose();
    o.material.dispose();
  });
}
