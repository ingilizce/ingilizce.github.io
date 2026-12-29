import { DataTexture, HalfFloatType, DataUtils, LinearFilter, RedFormat, ShaderMaterial, Vector2 } from 'three';
import forest from '../forest.json';
import { light, time } from './light';
import { paper } from './paint';

/** Height of the ground for the shader, so that the water knows its depth and its shore. */
function makeDepth() {
  const n = forest.cells + 1;
  const texture = new DataTexture(Uint16Array.from(forest.heights, (h) => DataUtils.toHalfFloat(h / 100)), n, n, RedFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function makeWater() {
  const n = forest.cells + 1;
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: time,
      uPaper: paper,
      uGround: { value: makeDepth() },
      uMap: { value: new Vector2(forest.half, forest.cells / n) },
      uDeep: { value: light.deep },
      uMid: { value: light.mid },
      uShallow: { value: light.shallow },
      uLow: { value: light.low },
      uTop: { value: light.top },
      uSun: { value: light.sun },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uPaper, uGround;
      uniform vec2 uMap;
      uniform vec3 uDeep, uMid, uShallow, uLow, uTop, uSun;
      varying vec3 vWorld;

      vec2 hash(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }
      float groundAt(vec2 p) {
        vec2 uv = (p / uMap.x * .5 + .5) * uMap.y + (1. - uMap.y) * .5;
        vec2 far = smoothstep(vec2(.94), vec2(1.), abs(p / uMap.x));
        return mix(texture2D(uGround, uv).r, -2.6, max(far.x, far.y));
      }
      /** Big folded facets: x is a number per facet, y the distance to the fold. */
      vec2 facets(vec2 p) {
        vec2 cell = floor(p), f = fract(p);
        float best = 9., second = 9., id = 0.;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 o = vec2(i, j), h = hash(cell + o);
          vec2 d = o + .5 + .38 * sin(uTime * .12 + 6.28 * h) - f;
          float r = dot(d, d);
          if (r < best) { second = best; best = r; id = h.x; } else second = min(second, r);
        }
        return vec2(id, sqrt(second) - sqrt(best));
      }

      void main() {
        vec2 p = vWorld.xz;
        float grain = texture2D(uPaper, p * .3).r;
        float ripple = sin(p.x * 1.7 + uTime * .7) * sin(p.y * 2.1 - uTime * .55);
        float depth = -groundAt(p) + ripple * .012;

        vec2 facet = facets(p * .16 + vec2(uTime * .008, 0.));
        float level = depth + (facet.x - .5) * .9 + (grain - .5) * .15;
        vec3 color = mix(uShallow, uMid, smoothstep(.05, .75, level));
        color = mix(color, uDeep, smoothstep(.7, 2.3, level));
        color *= .95 + .1 * facet.x;
        color *= 1. + (grain - .5) * .16;

        // The sky lies on the water far away.
        vec3 view = normalize(cameraPosition - vWorld);
        float glance = pow(1. - max(view.y, 0.), 4.);
        color = mix(color, mix(uLow, uTop, .2), glance * .75);

        // Shore: one bright edge, and a thin line that comes and goes behind it.
        float wobble = (texture2D(uPaper, p * .09 + uTime * .006).r - .25) * .16;
        float edge = 1. - smoothstep(.0, .008, depth - .012 - max(wobble, 0.));
        float wave = fract(uTime * .09 + texture2D(uPaper, p * .02).r);
        float line = smoothstep(.022, .0, abs(depth - .10 - wobble - wave * .20)) * (1. - wave) * smoothstep(0., .15, wave) * .7;

        // Sun on the water: a few leaf-shaped glints.
        vec2 q = p * vec2(.55, 1.1) + vec2(uTime * .05, 0.);
        vec2 cell = floor(q), h = hash(cell);
        vec2 d = (fract(q) - .25 - .5 * h) * vec2(1., 2.6);
        float glint = step(.90, hash(cell + 7.).x) * smoothstep(.0, .5, sin(uTime * (.5 + h.x) + h.y * 40.));
        glint *= 1. - smoothstep(.05, .07, length(d) / max(.05, glint));
        glint *= smoothstep(.3, .6, depth) * (1. - smoothstep(18., 30., distance(cameraPosition, vWorld)));

        float white = clamp(edge + line + glint, 0., 1.);
        float alpha = mix(.45, .95, smoothstep(.0, 1.0, depth));
        color = mix(color, mix(uSun, vec3(1.), .6) * 1.04, white);
        alpha = max(alpha, white);
        float haze = smoothstep(28., 90., distance(cameraPosition, vWorld));
        gl_FragColor = vec4(mix(color, uLow, haze), max(alpha, haze));
        #include <colorspace_fragment>
      }`,
  });
}
