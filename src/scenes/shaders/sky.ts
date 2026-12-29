import { BackSide, ShaderMaterial } from 'three';
import { light, time } from './light';
import { paper } from './paint';

export const makeSky = () =>
  new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { uTop: { value: light.top }, uLow: { value: light.low }, uSun: { value: light.sun }, uPaper: paper, uTime: time },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.);
        gl_Position.z = gl_Position.w;
      }`,
    fragmentShader: `
      uniform vec3 uTop, uLow, uSun;
      uniform sampler2D uPaper;
      uniform float uTime;
      varying vec3 vDirection;
      void main() {
        vec3 d = normalize(vDirection);
        vec3 color = mix(uLow, uTop, smoothstep(-.04, .38, d.y));
        // Low, soft banks of cloud with a cut-paper edge
        float a = atan(d.z, d.x);
        for (int i = 0; i < 2; i++) {
          float k = float(i);
          float hill = .05 + .07 * k + .05 * sin(a * (5. - k) + k * 2. + uTime * .004) + .035 * abs(sin(a * (11. + k * 3.) + k));
          color = mix(color, mix(uLow, vec3(1.), .45 - k * .2), (1. - smoothstep(hill, hill + .006, d.y)) * (.55 - k * .25));
        }
        color *= 1. + (texture2D(uPaper, d.xy * 2.).r - .5) * .03;
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }`,
  });
