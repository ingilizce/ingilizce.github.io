import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { HalfFloatType, ShaderMaterial, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const ACROSS = new Vector2(1, 0);
const DOWN = new Vector2(0, 1);

/**
 * Scene, glow and screen. three's own `EffectComposer` adds the glow to the multisampled picture, which the graphics
 * chip then has to load and smooth a second time. Here the two meet only in the last step, on the screen.
 */
function makeGlow() {
  // The depth is not needed once the edges are smooth.
  const picture = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, resolveDepthBuffer: false });
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.16, 0.45, 0.92);
  const { materialHighPassFilter: bright, separableBlurMaterials: blurs, compositeMaterial: sum, renderTargetsHorizontal: across, renderTargetsVertical: down } = bloom;
  bright.uniforms.tDiffuse.value = picture.texture;
  bright.uniforms.luminosityThreshold.value = bloom.threshold;
  sum.uniforms.bloomStrength.value = bloom.strength;
  sum.uniforms.bloomRadius.value = bloom.radius;
  const screen = new ShaderMaterial({
    uniforms: { uPicture: { value: picture.texture }, uGlow: { value: across[0].texture } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D uPicture, uGlow;
      varying vec2 vUv;
      void main() {
        gl_FragColor = vec4(texture2D(uPicture, vUv).rgb + texture2D(uGlow, vUv).rgb, 1.);
        #include <colorspace_fragment>
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad();
  const draw = (gl: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget | null) => {
    quad.material = material;
    gl.setRenderTarget(target);
    quad.render(gl);
  };
  return {
    setSize(width: number, height: number) {
      picture.setSize(width, height);
      bloom.setSize(width, height);
    },
    render(gl: WebGLRenderer, scene: Scene, camera: Camera) {
      gl.setRenderTarget(picture);
      gl.render(scene, camera);
      draw(gl, bright, bloom.renderTargetBright);
      blurs.forEach((blur, i) => {
        const { colorTexture, direction } = blur.uniforms;
        colorTexture.value = (i ? down[i - 1] : bloom.renderTargetBright).texture;
        direction.value = ACROSS;
        draw(gl, blur, across[i]);
        colorTexture.value = across[i].texture;
        direction.value = DOWN;
        draw(gl, blur, down[i]);
      });
      draw(gl, sum, across[0]);
      draw(gl, screen, null);
    },
    dispose() {
      picture.dispose();
      bloom.dispose();
      screen.dispose();
      quad.dispose();
    },
  };
}

/** Draws the scene with a soft glow on the brightest parts. Mounted, it takes over drawing from React Three Fiber. */
export function Glow() {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const glow = useMemo(makeGlow, []);
  useEffect(() => glow.setSize(Math.floor(size.width * dpr), Math.floor(size.height * dpr)), [glow, size, dpr]);
  useEffect(() => () => glow.dispose(), [glow]);
  useFrame(({ gl, scene, camera }) => glow.render(gl, scene, camera), 1);
  return null;
}
