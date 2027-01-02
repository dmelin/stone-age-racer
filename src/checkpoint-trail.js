import * as T from 'three';
import { randomFrom } from './buggy.js';
import { checkpointSector, gateCount } from './checkpoints.js';
import { roadMounds } from './road-bumps.js';
import { trackForward, trackPosition } from './track.js';

function makeStone() {
  const outline = new T.Shape([
    [-.13, .36], [.14, .34], [.15, .02], [.32, .03],
    [.02, -.42], [-.33, .01], [-.15, .02], [-.16, .21]
  ].map(([x, y]) => new T.Vector2(x, y)));
  const geometry = new T.ExtrudeGeometry(outline, {
    depth: .115,
    bevelThickness: .032,
    bevelSize: .027,
    bevelSegments: 1
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -.09, 0);
  const positions = geometry.attributes.position;
  const colors = [];
  const tint = new T.Color();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    tint.set(y > .04 ? 0x414044 : 0x2a292c)
      .multiplyScalar(1 + .08 * Math.cos(x * 12 + z * 8));
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return geometry;
}

export function makeCheckpointTrail(scene) {
  const stone = makeStone();
  const material = new T.MeshStandardMaterial({ roughness: 1, flatShading: true, vertexColors: true });
  const random = randomFrom(83);
  const pose = new T.Object3D();
  const normal = new T.Vector3();
  const right = new T.Vector3();
  const basis = new T.Matrix4();
  const color = new T.Color();
  const heightAt = roadMounds.heightAt;
  const trails = Array.from({ length: gateCount }, (_, gate) => {
    const { start, length } = checkpointSector(gate);
    const clearance = 1.15;
    const span = length - clearance * 2;
    const count = Math.max(2, Math.round(span / 2.25) + 1);
    const trail = new T.InstancedMesh(stone, material, count);
    trail.name = 'Checkpoint trail to arch ' + (gate + 1);
    trail.visible = false;
    trail.receiveShadow = true;
    for (let i = 0; i < count; i++) {
      const meter = start + clearance + span * i / (count - 1);
      trackPosition(meter, (random() - .5) * .17, pose.position);
      const { x, z } = pose.position;
      const radius = .22;
      normal.set(heightAt(x - radius, z) - heightAt(x + radius, z), radius * 2,
        heightAt(x, z - radius) - heightAt(x, z + radius)).normalize();
      pose.position.y = heightAt(x, z) + .018;
      const forward = trackForward(meter).projectOnPlane(normal).normalize();
      right.crossVectors(normal, forward);
      pose.quaternion.setFromRotationMatrix(basis.makeBasis(right, normal, forward));
      pose.scale.set(.86 + random() * .28, 1, .86 + random() * .28);
      pose.updateMatrix();
      trail.setMatrixAt(i, pose.matrix);
      trail.setColorAt(i, color.setScalar(.78 + random() * .24));
    }
    scene.add(trail);
    return trail;
  });

  let visibleTrail;
  return gate => {
    if (visibleTrail) visibleTrail.visible = false;
    visibleTrail = trails[gate];
    if (visibleTrail) visibleTrail.visible = true;
  };
}
