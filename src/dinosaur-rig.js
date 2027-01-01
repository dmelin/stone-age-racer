import * as T from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { randomFrom } from './buggy.js';
import { dinosaurSkin } from './dinosaur-skin.js';
import { bindSkinnedSurface, makeSpineCurve } from './dinosaur-surface.js';
import { roadHeightAt } from './road-bumps.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const hide = new T.Color(0x548f83);
const cream = new T.Color(0xdac28e);
const spotColor = new T.Color(0x376b64);
const crestColor = new T.Color(0x3e766a);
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

const backCrown = z => 1.54 + .77 * Math.sqrt(Math.max(0, 1 - ((z - .05) / 1.4) ** 2));
const fins = [
  [-.66, .22, .21], [-.36, .34, .24], [-.03, .41, .26],
  [.32, .36, .24], [.65, .29, .21], [.94, .22, .18], [1.18, .16, .15]
].map(([z, height, length]) => ({ z, y: backCrown(z) - .105, height, length }));

export function makeDinosaurRig(parent, { neckPoints, tailPoints, skull, decorate, footprint }) {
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

  const neck = makeSpineCurve(chestSkin, neckPoints, t => .49 - .285 * t ** .74, 9);
  const tail = makeSpineCurve(pelvisSkin, tailPoints, t => .43 * (1 - t) ** 1.16 + .031, 9);
  const head = new T.Bone();
  head.name = 'head';
  const headOrigin = neckPoints.at(-1);
  head.position.copy(headOrigin);
  chestSkin.add(head);
  const animation = decorate(chestSkin, head);
  const bones = [torso, chest, pelvis, ...legs.flatMap(({ hip, knee, ankle }) => [hip, knee, ankle]),
    ...neck.bones, ...tail.bones, head];
  torso.traverse(object => { if (object.isBone && !bones.includes(object)) bones.push(object); });
  const neckIndex = bones.indexOf(neck.bones[0]), tailIndex = bones.indexOf(tail.bones[0]);
  const headIndex = bones.indexOf(head);

  function skullDistance(x, y, z) {
    const longitudinal = z - headOrigin.z;
    for (let i = 0; i < skull.length - 1; i++) {
      const [start, width, base, crown] = skull[i];
      const [end, nextWidth, nextBase, nextCrown] = skull[i + 1];
      if (longitudinal > start || longitudinal < end) continue;
      const t = (longitudinal - start) / (end - start);
      const bottom = T.MathUtils.lerp(base, nextBase, t);
      const top = T.MathUtils.lerp(crown, nextCrown, t);
      const yr = Math.max(.002, (top - bottom) / 2);
      const socket = Math.exp(-(((longitudinal + .235) / .12) ** 2 + ((y - headOrigin.y - .145) / .091) ** 2));
      const xr = Math.max(.002, T.MathUtils.lerp(width, nextWidth, t) * (1 - .10 * socket));
      const localY = (y - headOrigin.y - (top + bottom) / 2) / yr;
      const shape = localY < 0 ? 2.65 : 2;
      const section = (Math.abs(x / xr) ** shape + Math.abs(localY) ** shape) ** (1 / shape);
      return (section - 1) * Math.min(xr, yr);
    }
    return Math.max(.065, longitudinal - skull[0][0], skull.at(-1)[0] - longitudinal);
  }

  // The implicit surface joins the legs, torso, neck, upper skull and tail before skinning.
  const size = 80, spanX = 3.25, spanY = 4.65, spanZ = 6.55;
  const centerY = 1.98, centerZ = .37;
  const field = new MarchingCubes(size, skinMaterial, false, false, 75000);
  field.isolation = 1;
  for (let iz = 0; iz < size; iz++) {
    for (let iy = 0; iy < size; iy++) {
      for (let ix = 0; ix < size; ix++) {
        const x = (ix / size - .5) * spanX;
        const y = (iy / size - .5) * spanY + centerY;
        const z = (iz / size - .5) * spanZ + centerZ;
        const flank = 1 + .07 * z;
        let sdf = ellipsoid(x, y - 1.54, z - .05, .86 * flank, .77, 1.40);
        sdf = blend(sdf, ellipsoid(x, y - 1.60, z + .90, .60, .63, .55), .22);
        if (Math.abs(x) < .26 && y > 1.82) {
          for (const fin of fins) {
            const lift = y - fin.y;
            const swept = z - fin.z - Math.max(0, lift) * .54;
            if (Math.abs(swept) > fin.length + .10) continue;
            const taper = 1 - .68 * T.MathUtils.clamp(lift / fin.height, 0, 1);
            const vane = ellipsoid(x, lift, swept, .119 * taper, fin.height, fin.length * taper);
            sdf = blend(sdf, vane, .095);
          }
        }
        if (Math.abs(x) < .75 && z < -.26 && y > 1.1) sdf = blend(sdf, neck.sample(x, y, z), .23);
        if (Math.abs(x) < .82 && z > .54 && y > .48 && y < 1.85) sdf = blend(sdf, tail.sample(x, y, z), .21);
        if (Math.abs(x) < .55 && z < -1.26 && y > 3.32) sdf = blend(sdf, skullDistance(x, y, z), .105);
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
  const point = new T.Vector3(), tint = new T.Color(), sample = { progress: 0, y: 0, z: 0 };
  const smooth = T.MathUtils.smoothstep;
  for (let i = 0; i < count; i++) {
    const offset = i * 3;
    const x = points[offset] *= spanX / 2;
    const y = points[offset + 1] = points[offset + 1] * spanY / 2 + centerY;
    const z = points[offset + 2] = points[offset + 2] * spanZ / 2 + centerZ;
    normals[offset] /= spanX;
    normals[offset + 1] /= spanY;
    normals[offset + 2] /= spanZ;
    point.set(x, y, z);
    const neckAmount = smooth(y, 1.81, 2.45) * (1 - smooth(z, -.62, -.20));
    const tailAmount = smooth(z, 1.07, 1.68);
    const skullAmount = smooth(y, 3.40, 3.68);
    const flexible = Math.max(neckAmount, tailAmount);
    const curve = tailAmount > neckAmount ? tail : neck;
    if (flexible > .001) curve.sample(x, y, z, sample);
    const throat = neckAmount * (1 - skullAmount) * (1 - smooth(z - sample.z, -.145, -.045))
      * (1 - smooth(Math.abs(x), .11, .26));
    const tailBelly = tailAmount * (1 - smooth(y - sample.y, -.10, -.024)) * (1 - smooth(z, 2.7, 3.1));
    const torsoBelly = (1 - smooth(y, .98, 1.27)) * smooth(y, .64, .89)
      * (1 - smooth(Math.abs(x), .43, .73)) * (1 - tailAmount);
    const belly = Math.max(throat, tailBelly, torsoBelly);
    tint.copy(hide).lerp(cream, belly);
    if (z > -.83 && z < 1.46) {
      const ridge = smooth(y - backCrown(z), .015, .18) * (1 - smooth(Math.abs(x), .08, .20));
      tint.lerp(crestColor, ridge * .78);
    }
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
    if (flexible > .001) {
      const firstBone = curve === tail ? tailIndex : neckIndex;
      const segment = sample.progress * (curve.bones.length - 1);
      const a = Math.min(curve.bones.length - 2, Math.floor(segment));
      const mix = segment - a;
      const arcWeight = flexible * (1 - skullAmount);
      for (const entry of influence) entry[1] *= 1 - flexible;
      influence.push([firstBone + a, arcWeight * (1 - mix)], [firstBone + a + 1, arcWeight * mix],
        [headIndex, flexible * skullAmount]);
    }
    influence.sort((a, b) => b[1] - a[1]);
    const total = influence.slice(0, 4).reduce((sum, entry) => sum + entry[1], 0);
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
  bindSkinnedSurface(parent, torso, geometry, skinMaterial, bones, 'Infield grazer');

  const previous = new T.Vector3(), velocity = new T.Vector3(), target = new T.Vector3();
  const travel = new T.Vector3();
  const settleTarget = new T.Vector3();
  const direction = new T.Vector3(), pole = new T.Vector3(), upper = new T.Vector3(), lowerLeg = new T.Vector3();
  const down = v(0, -1, 0), up = v(0, 1, 0);
  const inverse = new T.Quaternion(), heading = new T.Quaternion();
  const groundFoot = point => { point.y = .18 + roadHeightAt(point.x, point.z); };
  let lastTime = -1;
  return { neck, tail, animation, pose(time, stride, walk, feed, turn) {
    const reset = time < lastTime || lastTime < 0;
    const elapsed = time - lastTime;
    if (reset) velocity.set(0, 0, 0);
    else if (elapsed > 0) velocity.subVectors(parent.position, previous).divideScalar(elapsed).clampLength(0, 1.25);
    previous.copy(parent.position);
    lastTime = time;
    torso.position.y = -.034 - .050 * walk - .038 * feed
      + Math.sin(stride * 2 - .32) * walk * .022 + Math.sin(time * 1.8) * .010;
    const bodyWave = Math.sin(stride - .45) * walk;
    torso.position.x = bodyWave * .055;
    torso.rotation.z = Math.cos(stride) * walk * .051 + turn * .074;
    chest.position.x = -.13 * turn - bodyWave * .034;
    pelvis.position.x = -.10 * turn - bodyWave * .026;
    chest.rotation.set(
      Math.sin(stride * 2 - .45) * walk * .064 - feed * .11,
      Math.sin(stride - .32) * walk * .14 + turn * .32,
      Math.cos(stride - .38) * walk * .055
    );
    pelvis.rotation.set(
      Math.sin(stride * 2 - 1.15) * walk * .051 + feed * .033,
      -Math.sin(stride - 1.12) * walk * .13 - turn * .25,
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
        groundFoot(leg.planted);
        leg.next.copy(leg.planted);
        leg.contactYaw = leg.nextYaw = parent.rotation.y;
        leg.settleAt = null;
      }
      if (stance && !leg.stance && !reset) {
        leg.planted.copy(activeStance ? leg.next : leg.lastTarget);
        groundFoot(leg.planted);
        leg.contactYaw = leg.nextYaw;
        footprint?.(leg.planted, leg.contactYaw, front);
      }
      if (stance) {
        target.copy(leg.planted);
        if (walk < .085 && !reset) {
          parent.localToWorld(settleTarget.set(x, .18, z));
          groundFoot(settleTarget);
          if (leg.settleAt == null && leg.planted.distanceTo(settleTarget) > .27) leg.settleAt = time;
          if (leg.settleAt != null) {
            const settle = Math.min(1, (time - leg.settleAt) / .31);
            target.lerp(settleTarget, smooth(settle, 0, 1));
            target.y += .085 * Math.sin(settle * Math.PI) ** 2;
            if (settle === 1) {
              leg.planted.copy(target);
              leg.settleAt = null;
              footprint?.(leg.planted, leg.contactYaw, front);
            }
          }
        } else leg.settleAt = null;
      } else {
        leg.settleAt = null;
        // Predict the next grounded contact during swing. Neither root translation nor turning can drag a planted foot.
        const remaining = (1 - progress) * .30;
        const yawLead = (remaining + .13) * turn * 1.65;
        leg.nextYaw = parent.rotation.y + yawLead;
        const lead = remaining + .23;
        travel.copy(velocity).applyAxisAngle(up, lead * turn * 1.65 * .5);
        leg.next.set(x, .18, z).applyAxisAngle(up, leg.nextYaw).add(parent.position)
          .addScaledVector(travel, lead);
        groundFoot(leg.next);
        target.copy(leg.planted).lerp(leg.next, swing);
        target.y = Math.max(target.y, .18 + roadHeightAt(target.x, target.z));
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
