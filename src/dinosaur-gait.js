import * as T from 'three';
import { roadHeightAt } from './road-bumps.js';

export function makeDinosaurGait(parent, torso, chest, pelvis, legs, footprint) {
  const previous = new T.Vector3(), velocity = new T.Vector3(), target = new T.Vector3();
  const travel = new T.Vector3();
  const settleTarget = new T.Vector3();
  const direction = new T.Vector3(), pole = new T.Vector3(), upper = new T.Vector3(), lowerLeg = new T.Vector3();
  const down = new T.Vector3(0, -1, 0), up = new T.Vector3(0, 1, 0);
  const inverse = new T.Quaternion(), heading = new T.Quaternion();
  const smooth = T.MathUtils.smoothstep;
  let lastTime = -1;
  return function pose(time, stride, walk, feed, turn) {
    const reset = time === 0 || time < lastTime || lastTime < 0;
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
    for (const leg of legs) {
      const { hip, knee, ankle, front, sign, x, z, segmentLength = .60, footHeight = .18 } = leg;
      const groundFoot = point => { point.y = footHeight + roadHeightAt(point.x, point.z); };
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
        parent.localToWorld(leg.planted.set(x, footHeight, z));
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
          parent.localToWorld(settleTarget.set(x, footHeight, z));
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
        leg.next.set(x, footHeight, z).applyAxisAngle(up, leg.nextYaw).add(parent.position)
          .addScaledVector(travel, lead);
        groundFoot(leg.next);
        target.copy(leg.planted).lerp(leg.next, swing);
        target.y = Math.max(target.y, footHeight + roadHeightAt(target.x, target.z));
        target.y += .17 * walk * Math.sin(Math.PI * progress) ** 2;
      }
      leg.stance = stance;
      leg.lastTarget.copy(target);
      hip.parent.worldToLocal(target);
      direction.copy(target).sub(hip.position);
      const reach = Math.min(segmentLength * 2 - .003, direction.length());
      direction.normalize();
      pole.set(0, 0, front ? 1 : -1);
      pole.addScaledVector(direction, -pole.dot(direction)).normalize();
      const flex = Math.sqrt(segmentLength ** 2 - (reach / 2) ** 2);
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
  };
}
