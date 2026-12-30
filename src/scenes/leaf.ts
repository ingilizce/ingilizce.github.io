import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

/** Half the outline from stem to tip: how far out and how far up, for a leaf one metre long. */
const SIDE = [[0, -0.5], [0.2, -0.3], [0.31, -0.05], [0.26, 0.2], [0.12, 0.39], [0, 0.5]];
const FOLD = 0.09;

/** A leaf folded along its middle, facing +z, with a stem. Both sides are solid faces, so any material will do. */
export function leafGeometry(size: number, color: string) {
  const points: number[] = [];
  const colors: number[] = [];
  const tint = new Color();
  const face = (corners: number[][], k: number) => {
    tint.set(color).multiplyScalar(k);
    for (const order of [corners, [...corners].reverse()]) {
      for (const corner of order) {
        points.push(...corner.map((v) => v * size));
        colors.push(tint.r, tint.g, tint.b);
      }
    }
  };
  for (const side of [1, -1]) {
    const edge = SIDE.map(([x, y]) => [x * side, y, x * FOLD * 3]);
    const middle = SIDE.map(([, y]) => [0, y, 0]);
    for (let i = 0; i < SIDE.length - 1; i++) {
      const k = (side > 0 ? 1.06 : 0.9) + (i % 2) * 0.06;
      face([middle[i], edge[i], edge[i + 1]], k);
      face([middle[i], edge[i + 1], middle[i + 1]], k);
    }
  }
  face([[-0.025, -0.48, 0.01], [0.025, -0.48, 0.01], [0.05, -0.72, 0.01]], 0.7);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
