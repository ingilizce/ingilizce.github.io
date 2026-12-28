import { Mesh, MeshLambertMaterial, type Object3D } from 'three';

const clay = new MeshLambertMaterial({ vertexColors: true });

/** Cloth, skin and walls need no highlights; plain diffuse light keeps their colours true and is cheaper. */
export function soften(scene: Object3D) {
  scene.traverse((o) => {
    if (o instanceof Mesh && o.material.name === 'matte') o.material = clay;
  });
}
