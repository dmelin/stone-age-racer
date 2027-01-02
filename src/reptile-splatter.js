import * as T from 'three';
import { roadHeightAt } from './road-bumps.js';

const shape = new T.CircleGeometry(1, 9);
shape.rotateX(-Math.PI / 2);
const spots = [
  [0, 0, .30, .67], [.31, .12, .13, .52], [.42, -.14, .09, .66],
  [.58, .22, .065, .59], [-.26, -.21, .075, .77], [.72, -.24, .047, .73],
  [.86, .08, .045, .54], [-.18, .27, .055, .65], [.26, -.38, .05, .69]
];

export function makeReptileSplatter(scene) {
  const material = new T.MeshBasicMaterial({ color: 0x643423, polygonOffset: true, polygonOffsetFactor: -1 });
  const pose = new T.Object3D();
  const up = new T.Vector3(0, 1, 0);
  const normal = new T.Vector3();
  let mesh;

  return {
    render(reptiles) {
      if (!mesh || mesh.instanceMatrix.count !== reptiles.length * spots.length) {
        mesh?.removeFromParent();
        mesh?.dispose();
        mesh = new T.InstancedMesh(shape, material, reptiles.length * spots.length);
        mesh.name = 'Reptile splatter';
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        scene.add(mesh);
      }
      let index = 0;
      for (const { impact, scale } of reptiles) {
        if (!impact) continue;
        const { x, z, age, dx, dz } = impact;
        const burst = T.MathUtils.smoothstep(age, 0, .16);
        const fade = 1 - T.MathUtils.smoothstep(age, 1.55, 2.65);
        for (const [along, side, radius, width] of spots) {
          const sx = x + (dx * along - dz * side) * scale * burst;
          const sz = z + (dz * along + dx * side) * scale * burst;
          const height = roadHeightAt(sx, sz);
          const hop = Math.abs(along) * Math.sin(burst * Math.PI) * .28;
          pose.position.set(sx, height + .014 + hop, sz);
          normal.set(height - roadHeightAt(sx + .08, sz), .08, height - roadHeightAt(sx, sz + .08)).normalize();
          pose.quaternion.setFromUnitVectors(up, normal);
          pose.rotateY(Math.atan2(-dz, dx));
          const size = radius * scale * fade * (.22 + .78 * burst);
          pose.scale.set(size, 1, size * width);
          pose.updateMatrix();
          mesh.setMatrixAt(index++, pose.matrix);
        }
      }
      mesh.count = index;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
