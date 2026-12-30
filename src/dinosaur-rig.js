import * as T from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { randomFrom } from './buggy.js';
import { dinosaurSkin } from './dinosaur-skin.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const hide = new T.Color(0x548f83);
const cream = new T.Color(0xdac28e);
const spotColor = new T.Color(0x376b64);
const skinMaterial = dinosaurSkin({ vertexColors: true, roughness: .92 });
const clawMaterial = new T.MeshStandardMaterial({ color: 0xcbbd9e, roughness: .9 });

function ellipsoid(x, y, z, rx, ry, rz) {
  // Distance approximation preserves the shape of the ellipsoid at its surface.
  const scale = Math.hypot(x / rx, y / ry, z / rz);
  return scale < 1e-6 ? -Math.min(rx, ry, rz) :
    scale * (scale - 1) / Math.hypot(x / rx ** 2, y / ry ** 2, z / rz ** 2);
}

function blend(a, b, width) {
  return Math.min(a, b) - Math.max(0, width - Math.abs(a - b)) ** 2 / (4 * width);
}

export function makeDinosaurRig(parent) {
  const torso = new T.Bone();
  const chest = new T.Bone(), pelvis = new T.Bone();
  chest.position.set(0, 1.53, -.55);
  pelvis.position.set(0, 1.52, .55);
  torso.add(chest, pelvis);
  const chestSkin = new T.Group(), pelvisSkin = new T.Group();
  chestSkin.position.copy(chest.position).negate();
  pelvisSkin.position.copy(pelvis.position).negate();
  chest.add(chestSkin);
  pelvis.add(pelvisSkin);
  const legs = [];
  for (const sign of [-1, 1]) {
    for (const front of [true, false]) {
      const x = sign * (front ? .58 : .65);
      const z = front ? -.84 : .81;
      const hip = new T.Bone(), knee = new T.Bone(), ankle = new T.Bone();
      const joint = front ? chest : pelvis;
      hip.position.set(x, 1.38, z).sub(joint.position);
      knee.position.y = -.60;
      ankle.position.y = -.60;
      joint.add(hip);
      hip.add(knee);
      knee.add(ankle);
      for (let toe = -1; toe <= 1; toe++) {
        const claw = new T.Mesh(new T.SphereGeometry(1, 12, 8), clawMaterial);
        claw.position.set(toe * .113, -.059, -.257 + Math.abs(toe) * .029);
        claw.scale.set(.053, .056, .079);
        claw.castShadow = true;
        ankle.add(claw);
      }
      legs.push({ x, z, hip, knee, ankle, front, sign });
    }
  }

  // Blend the shoulders, thighs and feet into the torso before binding the skin.
  const size = 58, span = 4;
  const centerY = 1.27;
  const field = new MarchingCubes(size, skinMaterial, false, false, 45000);
  field.isolation = 1;
  for (let iz = 0; iz < size; iz++) {
    for (let iy = 0; iy < size; iy++) {
      for (let ix = 0; ix < size; ix++) {
        const x = (ix / size - .5) * span;
        const y = (iy / size - .5) * span + centerY;
        const z = (iz / size - .5) * span;
        const flank = 1 + .07 * z;
        let sdf = ellipsoid(x, y - 1.54, z - .05, .86 * flank, .77, 1.40);
        sdf = blend(sdf, ellipsoid(x, y - 1.60, z + .90, .60, .63, .55), .22);
        for (const leg of legs) {
          const dz = z - leg.z;
          if (Math.abs(dz) > .67 || Math.abs(x - leg.x) > .65) continue;
          const dx = x - leg.x - Math.sign(leg.x) * (.10 * (1 - y));
          const thigh = ellipsoid(dx, y - 1.04, dz + (y - 1.04) * .13,
            leg.front ? .28 : .34, .63, leg.front ? .34 : .40);
          const shin = ellipsoid(dx, y - .49, dz, .185, .46, .21);
          const foot = ellipsoid(dx, (y - .145) * (y < .145 ? 1.27 : 1), dz + .078, .22, .17, .265);
          const limb = blend(blend(thigh, shin, .12), foot, .12);
          sdf = blend(sdf, limb, .23);
        }
        field.setCell(ix, iy, iz, 1 - sdf);
      }
    }
  }
  field.update();
  const count = field.geometry.drawRange.count;
  const points = field.geometry.attributes.position.array.slice(0, count * 3);
  const normals = field.geometry.attributes.normal.array.slice(0, count * 3);
  field.geometry.dispose();
  const lower = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const random = randomFrom(1480);
  const spots = Array.from({ length: 42 }, () => {
    const angle = random() * Math.PI * 2;
    const z = random() * 2.45 - 1.21;
    const cross = Math.sqrt(1 - (z / 1.43) ** 2);
    return { point: v(.87 * Math.sin(angle) * cross, 1.54 + .79 * Math.cos(angle) * cross, z),
      size: .077 + random() * .134, shade: .52 + random() * .45 };
  });
  const point = new T.Vector3(), tint = new T.Color();
  const smooth = T.MathUtils.smoothstep;
  for (let i = 0; i < count; i++) {
    const offset = i * 3;
    const x = points[offset] *= span / 2;
    const y = points[offset + 1] = points[offset + 1] * span / 2 + centerY;
    const z = points[offset + 2] *= span / 2;
    point.set(x, y, z);
    const belly = (1 - smooth(y, .98, 1.27)) * smooth(y, .64, .89) * (1 - smooth(Math.abs(x), .43, .73));
    tint.copy(hide).lerp(cream, belly);
    for (const spot of spots) {
      const d = point.distanceTo(spot.point) * (1 + .11 * Math.sin(z * 28 + x * 22));
      if (d < spot.size) tint.lerp(spotColor, (1 - smooth(d, spot.size * .62, spot.size)) * spot.shade);
    }
    const grain = .98 + .031 * Math.sin(x * 29 + y * 16) * Math.cos(z * 22);
    tint.multiplyScalar(grain).toArray(colors, offset);

    let best = Infinity, legIndex = 0;
    for (let j = 0; j < legs.length; j++) {
      const leg = legs[j];
      const d = (x - leg.x) ** 2 + (z - leg.z) ** 2;
      if (d < best) {
        best = d;
        legIndex = j;
      }
    }
    const limb = (1 - smooth(y, 1.00, 1.66)) * (1 - smooth(Math.sqrt(best), .34, .58));
    const shin = 1 - smooth(y, .57, .95);
    const foot = 1 - smooth(y, .15, .41);
    const spine = smooth(Math.abs(z), .08, .93);
    const index = i * 4;
    const legStart = 3 + legIndex * 3;
    const influence = [[0, (1 - limb) * (1 - spine)], [z < 0 ? 1 : 2, (1 - limb) * spine],
      [legStart, limb * (1 - shin)], [legStart + 1, limb * shin * (1 - foot)],
      [legStart + 2, limb * shin * foot]];
    influence.sort((a, b) => b[1] - a[1]);
    const total = 1 - influence[4][1];
    for (let j = 0; j < 4; j++) {
      lower[index + j] = influence[j][0];
      weights[index + j] = influence[j][1] / total;
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(points, 3));
  geometry.setAttribute('hideRest', geometry.attributes.position);
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(lower, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
  const mesh = new T.SkinnedMesh(geometry, skinMaterial);
  mesh.add(torso);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
  mesh.bind(new T.Skeleton([torso, chest, pelvis, ...legs.flatMap(({ hip, knee, ankle }) => [hip, knee, ankle])]));

  const previous = new T.Vector3(), velocity = new T.Vector3(), target = new T.Vector3();
  const settleTarget = new T.Vector3();
  const direction = new T.Vector3(), pole = new T.Vector3(), upper = new T.Vector3(), lowerLeg = new T.Vector3();
  const down = v(0, -1, 0), up = v(0, 1, 0);
  const inverse = new T.Quaternion(), heading = new T.Quaternion();
  let lastTime = -1;
  return { chestSkin, pelvisSkin, pose(time, stride, walk, feed, turn) {
    const reset = time < lastTime || lastTime < 0;
    const elapsed = time - lastTime;
    if (reset) velocity.set(0, 0, 0);
    else if (elapsed > 0) velocity.subVectors(parent.position, previous).divideScalar(elapsed).clampLength(0, 1.25);
    previous.copy(parent.position);
    lastTime = time;
    torso.position.y = -.034 - .050 * walk - .038 * feed
      + Math.sin(stride * 2 - .32) * walk * .022 + Math.sin(time * 1.8) * .010;
    torso.rotation.z = Math.cos(stride) * walk * .032 - turn * .041;
    chest.rotation.set(
      Math.sin(stride * 2 - .45) * walk * .064 - feed * .11,
      Math.sin(stride - .32) * walk * .087 + turn * .18,
      Math.cos(stride - .38) * walk * .055
    );
    pelvis.rotation.set(
      Math.sin(stride * 2 - 1.15) * walk * .051 + feed * .033,
      -Math.sin(stride - .69) * walk * .079 - turn * .12,
      -Math.cos(stride - .84) * walk * .05
    );
    parent.updateMatrixWorld(true);
    heading.setFromAxisAngle(up, parent.rotation.y);
    for (const leg of legs) {
      const { hip, knee, ankle, front, sign, x, z } = leg;
      const offset = front ? (sign > 0 ? 0 : .5) : (sign > 0 ? .72 : .22);
      const cycle = ((stride / (2 * Math.PI)) + offset) % 1;
      const activeStance = cycle < .66;
      const stance = activeStance || walk < .085;
      const progress = activeStance ? cycle / .66 : (cycle - .66) / .34;
      const swing = smooth(progress, 0, 1);
      if (!leg.planted) {
        leg.planted = new T.Vector3();
        leg.next = new T.Vector3();
        leg.lastTarget = new T.Vector3();
        leg.contactYaw = 0;
        leg.nextYaw = 0;
      }
      if (reset) {
        parent.localToWorld(leg.planted.set(x, .18, z));
        leg.next.copy(leg.planted);
        leg.contactYaw = leg.nextYaw = parent.rotation.y;
        leg.settleAt = null;
      }
      if (stance && !leg.stance && !reset) {
        leg.planted.copy(activeStance ? leg.next : leg.lastTarget);
        leg.planted.y = .18;
        leg.contactYaw = leg.nextYaw;
      }
      if (stance) {
        target.copy(leg.planted);
        if (walk < .085 && !reset) {
          parent.localToWorld(settleTarget.set(x, .18, z));
          if (leg.settleAt == null && leg.planted.distanceTo(settleTarget) > .27) leg.settleAt = time;
          if (leg.settleAt != null) {
            const settle = Math.min(1, (time - leg.settleAt) / .31);
            target.lerp(settleTarget, smooth(settle, 0, 1));
            target.y += .085 * Math.sin(settle * Math.PI) ** 2;
            if (settle === 1) {
              leg.planted.copy(target);
              leg.settleAt = null;
            }
          }
        } else leg.settleAt = null;
      } else {
        leg.settleAt = null;
        // Predict the next grounded contact during swing. Neither root translation nor turning can drag a planted foot.
        const remaining = (1 - progress) * .30;
        const yawLead = (remaining + .13) * turn * 1.65;
        leg.nextYaw = parent.rotation.y + yawLead;
        leg.next.set(x, .18, z).applyAxisAngle(up, leg.nextYaw).add(parent.position)
          .addScaledVector(velocity, remaining + .23);
        target.copy(leg.planted).lerp(leg.next, swing);
        target.y += .17 * walk * Math.sin(Math.PI * progress) ** 2;
      }
      leg.stance = stance;
      leg.lastTarget.copy(target);
      hip.parent.worldToLocal(target);
      direction.copy(target).sub(hip.position);
      const reach = Math.min(1.197, direction.length());
      direction.normalize();
      pole.set(0, 0, front ? 1 : -1);
      pole.addScaledVector(direction, -pole.dot(direction)).normalize();
      const flex = Math.sqrt(.60 ** 2 - (reach / 2) ** 2);
      upper.copy(direction).multiplyScalar(reach / 2).addScaledVector(pole, flex).normalize();
      lowerLeg.copy(direction).multiplyScalar(reach / 2).addScaledVector(pole, -flex).normalize();
      hip.quaternion.setFromUnitVectors(down, upper);
      lowerLeg.applyQuaternion(inverse.copy(hip.quaternion).invert());
      knee.quaternion.setFromUnitVectors(down, lowerLeg);
      const yawDelta = leg.nextYaw - leg.contactYaw;
      const swingYaw = leg.contactYaw + Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta)) * swing;
      heading.setFromAxisAngle(up, stance ? leg.contactYaw : swingYaw);
      knee.getWorldQuaternion(inverse).invert();
      ankle.quaternion.multiplyQuaternions(inverse, heading);
    }
  } };
}
