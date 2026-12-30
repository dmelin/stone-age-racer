import * as T from 'three';
import { makeBuggy } from './buggy.js';
import { isOnTrack, trackLength, trackPosition } from './track.js';

export function makeDriver(scene, number, scale, colors) {
  const car = makeBuggy(number, colors);
  car.root.scale.setScalar(scale);
  scene.add(car.root);
  return {
    ...car, scale,
    velocity: new T.Vector3(),
    knock: new T.Vector3(),
    offset: new T.Vector3(),
    wheels: car.wheels.map(wheel => ({
      ...wheel, baseHeight: wheel.steer.position.y, lift: 0, springSpeed: 0
    }))
  };
}

export function resetDriver(driver) {
  driver.velocity.set(0, 0, 0);
  driver.knock.set(0, 0, 0);
  driver.offset.set(0, 0, 0);
  driver.body.position.y = 0;
  driver.body.rotation.set(0, 0, 0);
  for (const wheel of driver.wheels) {
    wheel.lift = 0;
    wheel.springSpeed = 0;
    wheel.steer.position.y = wheel.baseHeight;
    wheel.spin.rotation.x = 0;
    wheel.steer.rotation.y = 0;
  }
}

const wheelPoint = new T.Vector3();

export function groundSpeedFactor(driver) {
  let offTrack = 0;
  for (const wheel of driver.wheels) {
    wheel.steer.getWorldPosition(wheelPoint);
    if (!isOnTrack(wheelPoint.x, wheelPoint.z)) offTrack++;
  }
  return (20 - offTrack) / 20;
}

export function rideOverRocks(driver, rocks, dt, pitch, roll) {
  let heave = 0, pitchLift = 0, rollLift = 0;
  for (const wheel of driver.wheels) {
    wheel.steer.getWorldPosition(wheelPoint);
    let bump = 0;
    for (const rock of rocks) {
      const radius = rock.radius + .08;
      const distance = (rock.x - wheelPoint.x) ** 2 + (rock.z - wheelPoint.z) ** 2;
      if (distance < radius ** 2) {
        bump = Math.max(bump, Math.min(.26, rock.height * .64) * (1 - distance / radius ** 2));
      }
    }
    const target = bump / driver.scale;
    wheel.springSpeed += ((target - wheel.lift) * 640 - wheel.springSpeed * 15) * dt;
    wheel.lift += wheel.springSpeed * dt;
    if (wheel.lift < 0) {
      wheel.lift = 0;
      wheel.springSpeed = 0;
    }
    wheel.steer.position.y = wheel.baseHeight + wheel.lift;
    heave += wheel.lift;
    pitchLift += (wheel.front ? 1 : -1) * wheel.lift;
    rollLift += Math.sign(wheel.steer.position.x) * wheel.lift;
  }
  driver.body.position.y = heave * .22;
  driver.body.rotation.x = T.MathUtils.damp(driver.body.rotation.x, pitch + pitchLift * .16, 15, dt);
  driver.body.rotation.z = T.MathUtils.damp(driver.body.rotation.z, roll + rollLift * .16, 15, dt);
}

const next = new T.Vector3();
const ahead = new T.Vector3();
const probe = new T.Vector3();
const direction = new T.Vector3();
const upcoming = new T.Vector3();

function aimRival(rival, point) {
  trackPosition(rival.distance + 1.25, rival.lane, ahead);
  direction.subVectors(ahead, point).normalize();
  rival.root.rotation.y = Math.atan2(-direction.x, -direction.z);
}

export function resetRival(rival) {
  resetDriver(rival);
  rival.speed = 0;
  rival.distance = rival.start;
  trackPosition(rival.distance, rival.lane, next);
  rival.root.position.copy(next);
  aimRival(rival, next);
}

export function driveRival(rival, rocks, dt) {
  trackPosition(rival.distance, rival.lane, next);
  aimRival(rival, next);
  trackPosition(rival.distance + 5, rival.lane, probe);
  trackPosition(rival.distance + 9, rival.lane, ahead);
  upcoming.subVectors(ahead, probe).normalize();
  const corner = T.MathUtils.clamp((1 - direction.dot(upcoming)) * 1.9, 0, .40);
  rival.speed = T.MathUtils.damp(rival.speed, rival.cruise * (1 - corner), 1.8, dt);
  const pace = rival.speed * groundSpeedFactor(rival);
  rival.distance = (rival.distance + pace * dt) % trackLength;
  rival.offset.addScaledVector(rival.knock, dt).multiplyScalar(Math.exp(-1.6 * dt));
  rival.knock.multiplyScalar(Math.exp(-4.3 * dt));
  trackPosition(rival.distance, rival.lane, next);
  aimRival(rival, next);
  next.add(rival.offset);
  rival.velocity.subVectors(next, rival.root.position).multiplyScalar(1 / dt);
  rival.root.position.copy(next);
  const steering = T.MathUtils.clamp(direction.cross(upcoming).y, -.38, .38);
  for (const wheel of rival.wheels) {
    wheel.spin.rotation.x -= pace * dt / (wheel.radius * rival.scale);
    if (wheel.front) wheel.steer.rotation.y = steering;
  }
  rideOverRocks(rival, rocks, dt, 0, 0);
}

const normal = new T.Vector3();
const relative = new T.Vector3();

// Two circles per buggy give it a longer footprint for nose-to-tail contact.
export function bumpCars(a, b) {
  const pa = a.root.position, pb = b.root.position;
  if (pa.distanceToSquared(pb) > 6.25) return;
  const ya = a.root.rotation.y, yb = b.root.rotation.y;
  let closest = 1.54 ** 2, dx = 0, dz = 0;
  for (const first of [-.42, .42]) {
    for (const last of [-.42, .42]) {
      const x = pa.x + first * Math.sin(ya) - pb.x - last * Math.sin(yb);
      const z = pa.z + first * Math.cos(ya) - pb.z - last * Math.cos(yb);
      const distance = x * x + z * z;
      if (distance >= closest) continue;
      closest = distance;
      dx = x;
      dz = z;
    }
  }
  if (closest >= 1.54 ** 2) return;
  const distance = Math.sqrt(closest);
  if (distance > .0001) normal.set(dx / distance, 0, dz / distance);
  else normal.set(Math.cos(ya), 0, -Math.sin(ya));
  const penetration = (1.54 - distance) * .5;
  pa.addScaledVector(normal, penetration);
  pb.addScaledVector(normal, -penetration);
  if (a.cruise) a.offset.addScaledVector(normal, penetration);
  if (b.cruise) b.offset.addScaledVector(normal, -penetration);
  const closing = relative.subVectors(a.velocity, b.velocity).dot(normal);
  if (closing >= 0) return;
  const impulse = Math.min(7, -closing * .68);
  (a.cruise ? a.knock : a.velocity).addScaledVector(normal, impulse);
  (b.cruise ? b.knock : b.velocity).addScaledVector(normal, -impulse);
}
