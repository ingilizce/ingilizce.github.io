import { DataTexture, DoubleSide, FrontSide, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshLambertMaterial, RedFormat, RepeatWrapping, type Object3D } from 'three';
import { light, time } from './light';

/** Tileable paper: a few layers of smooth noise with fine fibres on top. */
function makePaper(size = 256) {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const sum = new Float32Array(size * size);
  for (const [cells, weight] of [[16, 0.22], [40, 0.3], [90, 0.3], [128, 0.18]] as const) {
    const grid = Float32Array.from({ length: cells * cells }, random);
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const [u, v] = [(x / size) * cells, (y / size) * cells];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const [a, b] = [u - i, v - j].map((t) => t * t * (3 - 2 * t));
        const top = at(i, j) * (1 - a) + at(i + 1, j) * a;
        const low = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
        sum[y * size + x] += (top * (1 - b) + low * b) * weight;
      }
    }
  }
  const texture = new DataTexture(Uint8Array.from(sum, (v) => v * 255), size, size, RedFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
export const paper = { value: makePaper() };

type Paint = {
  /** 0 smooth like clay, 1 folded like paper. */
  facet: number;
  /** How far the wind moves it, in metres per metre of height. */
  wind?: number;
  /** Warm light along the edges. */
  rim?: number;
  /** Size of the paper grain: repeats per metre. */
  grain?: number;
  /** Light that shines through leaves. */
  through?: number;
};

/** Lambert light on vertex colours, with paper grain, folded faces, a rim of sky light and wind. */
export function paint({ facet, wind = 0, rim = 0.12, grain = 0.9, through = 0 }: Paint) {
  const material = new MeshLambertMaterial({ vertexColors: true, side: wind ? DoubleSide : FrontSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: time, uPaper: paper, uRim: { value: light.sun } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vPaint;\nvarying vec3 vPaintNormal;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPaint = position;
        vPaintNormal = normal;
        ${
          wind
            ? `vec3 root = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
        float gust = sin(uTime * 1.1 + root.x * .35 + root.z * .22) * .6 + sin(uTime * 2.3 + root.x * 1.3 + position.y * 1.4) * .4;
        float flex = position.y * ${wind.toFixed(4)};
        transformed.x += gust * flex;
        transformed.z += cos(uTime * .9 + root.z * .5 + position.x) * flex * .6;`
            : ''
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uPaper;\nuniform vec3 uRim;\nvarying vec3 vPaint;\nvarying vec3 vPaintNormal;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 weight = pow(abs(normalize(vPaintNormal)), vec3(4.));
        weight /= weight.x + weight.y + weight.z;
        vec3 spot = vPaint * ${grain.toFixed(3)};
        float fibre = texture2D(uPaper, spot.zy).r * weight.x + texture2D(uPaper, spot.xz).r * weight.y + texture2D(uPaper, spot.xy).r * weight.z;
        diffuseColor.rgb *= 1. + (fibre - .5) * .42;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 folded = cross(dFdx(vViewPosition), dFdy(vViewPosition));
        float size = length(folded);
        // Slivers have no direction of their own.
        if (size > 0.) normal = normalize(mix(normal, folded / size, ${facet.toFixed(2)}));`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float edge = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.);
        outgoingLight += uRim * diffuseColor.rgb * edge * ${rim.toFixed(2)} * (.4 + saturate(normal.y));
        ${through ? `outgoingLight += diffuseColor.rgb * uRim * ${through.toFixed(2)};` : ''}
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `paint ${facet} ${wind} ${rim} ${grain} ${through}`;
  return material;
}

/** Materials by the name they have in Blender. */
export const paints = {
  matte: paint({ facet: 0.45, rim: 0.35, grain: 2.2 }),
  ground: paint({ facet: 0.12, rim: 0, grain: 0.55 }),
  wood: paint({ facet: 1, grain: 0.8 }),
  rock: paint({ facet: 1, grain: 0.7 }),
  leaf: paint({ facet: 0.85, wind: 0.018, rim: 0.3, grain: 0.7, through: 0.16 }),
  grass: paint({ facet: 0.5, wind: 0.11, rim: 0.1, grain: 1.2, through: 0.16 }),
  glow: new MeshBasicMaterial({ color: '#ffe2a0' }),
  foam: new MeshBasicMaterial({ color: '#fffaf0' }),
};
paints.foam.color.multiplyScalar(1.05);

/** Swaps the exported materials for the painted ones. */
export function paintScene(scene: Object3D) {
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const name = (o.material as { name: string }).name as keyof typeof paints;
    if (paints[name]) o.material = paints[name];
    o.castShadow = name === 'matte' || name === 'wood' || name === 'rock';
    o.receiveShadow = name !== 'glow' && name !== 'foam';
  });
}
