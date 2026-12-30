// Sets up the picture of a shared link, public/share.jpg, in the real game. Everything is drawn by the scene, also the signs.
// Run `pnpm dev`, open the page in a window of 1200 x 630, enter `import('/assets/share/picture.js')` in the console and
// take a screenshot after a few seconds.
import { useGame } from '/src/stores/game.ts';
import { useWorld } from '/src/stores/world.ts';

while (!useWorld.getState().isReady) await new Promise((resolve) => setTimeout(resolve, 100));

// A camera of our own: from here the rabbit hides nobody, and the table stands right of the signs.
const TABLE = [-9.5, 0.655, 1];
const FROM = [1.15, 2.15, 4.7];
const AT = [0, 0.62, 0];
const FOV = 27.5;
const SHIFT = [0.41, -0.05];
const three = performance.getEntriesByType('resource').find(({ name }) => /deps\/three\.js/.test(name)).name;
const { PerspectiveCamera } = await import(/* @vite-ignore */ three);
const update = PerspectiveCamera.prototype.updateProjectionMatrix;
PerspectiveCamera.prototype.updateProjectionMatrix = function () {
  const isForest = this.far === 200;
  if (isForest) {
    this.position.set(...FROM.map((v, i) => v + TABLE[i]));
    this.lookAt(...AT.map((v, i) => v + TABLE[i]));
    this.fov = FOV;
  }
  update.call(this);
  if (!isForest) return;
  this.projectionMatrix.elements[8] = -SHIFT[0];
  this.projectionMatrix.elements[9] = -SHIFT[1];
  this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
};

// Everybody took it differently.
useGame.getState().openBriefing('meeting-disagree');
useGame.setState({ screen: 'result', ending: 'okay', rounds: [], missed: [], moods: { maya: 2, victor: -2, helen: 1 } });

document.head.insertAdjacentHTML('beforeend', `<style>
  body { overflow: hidden; }
  .page > :not(.world, .share), astro-dev-toolbar { display: none !important; }
  .page .world { position: fixed !important; inset: 0 !important; height: auto !important; }
  .share { position: absolute; margin: 0; z-index: 1; }
  .share--name { top: 66px; left: 40px; width: 540px; padding: 24px 0 30px; color: #fff1d3; font-size: 56px; font-weight: 750; letter-spacing: -0.02em; line-height: 1.1; text-align: center; }
  .share--line { top: 212px; left: 65px; width: 490px; padding: 30px 40px 38px; color: #3c2a30; font-size: 54px; font-weight: 700; letter-spacing: -0.015em; line-height: 1.14; text-wrap: balance; }
</style>`);
document.querySelector('.page').insertAdjacentHTML('beforeend', `
  <p class="share share--name" data-wood="dark">Pragmatik İngilizce</p>
  <p class="share share--line" data-wood="light">Zor konuşmaların provasını İngilizce yap.</p>`);
