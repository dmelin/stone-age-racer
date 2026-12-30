import * as T from 'three';
import { makeBuggy } from './buggy.js';
import { isOnTrack, trackLength, trackPosition } from './track.js';

const bumperRadius = .77;
const bumperOffset = .42;
const inverseYawInertia = 2.8;
const blockingHeight = .33;

export function makeDriver(scene, number, scale, colors) {
  const car = makeBuggy(number, colors);
  car.root.scale.setScalar(scale);
  scene.add(car.root);
  return {
    ...car, scale,
    velocity: new T.Vector3(),
    knock: new T.Vector3(),
    offset: new T.Vector3(),
    yawRate: 0,
    yawOffset: 0,
    hopSpeed: 0,
    wheels: car.wheels.map(wheel => ({
      ...wheel, baseHeight: wheel.steer.position.y, lift: 0, springSpeed: 0, contact: null
    }))
  };
}

export function resetDriver(driver) {
  driver.velocity.set(0, 0, 0);
  driver.knock.set(0, 0, 0);
  driver.offset.set(0, 0, 0);
  driver.yawRate = 0;
  driver.yawOffset = 0;
  driver.hopSpeed = 0;
  driver.root.position.y = 0;
  driver.body.position.y = 0;
  driver.body.rotation.set(0, 0, 0);
  for (const wheel of driver.wheels) {
    wheel.lift = 0;
    wheel.springSpeed = 0;
    wheel.contact = null;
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
  const speed = driver.velocity.length();
  const grounded = driver.root.position.y < .09;
  for (const wheel of driver.wheels) {
    wheel.steer.getWorldPosition(wheelPoint);
    let bump = 0;
    let contact = null;
    for (const rock of rocks) {
      if (rock.height >= blockingHeight || !grounded) continue;
      const radius = rock.radius + .13;
      const distance = (rock.x - wheelPoint.x) ** 2 + (rock.z - wheelPoint.z) ** 2;
      if (distance < radius ** 2) {
        const height = rock.height * (1 - distance / radius ** 2);
        if (height <= bump) continue;
        bump = height;
        contact = rock;
      }
    }
    if (contact && contact !== wheel.contact && speed > 1) {
      const kick = Math.min(7, contact.height * speed * 2.8);
      wheel.springSpeed += kick / driver.scale;
      driver.hopSpeed = Math.max(driver.hopSpeed, Math.min(3.2, kick * .55));
    }
    wheel.contact = contact;
    const target = bump / driver.scale;
    wheel.springSpeed += ((target - wheel.lift) * 420 - wheel.springSpeed * 12) * dt;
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
  if (driver.root.position.y > 0 || driver.hopSpeed > 0) {
    driver.hopSpeed -= 11.5 * dt;
    driver.root.position.y = Math.max(0, driver.root.position.y + driver.hopSpeed * dt);
    if (driver.root.position.y === 0) driver.hopSpeed = 0;
  }
  driver.body.position.y = heave * .23;
  driver.body.rotation.x = T.MathUtils.damp(driver.body.rotation.x, pitch + pitchLift * .24, 19, dt);
  driver.body.rotation.z = T.MathUtils.damp(driver.body.rotation.z, roll + rollLift * .24, 19, dt);
}

const next = new T.Vector3();
const ahead = new T.Vector3();
const probe = new T.Vector3();
const direction = new T.Vector3();
const upcoming = new T.Vector3();

function aimRival(rival, point) {
  trackPosition(rival.distance + 1.25, rival.lane, ahead);
  direction.subVectors(ahead, point).normalize();
  rival.root.rotation.y = Math.atan2(-direction.x, -direction.z) + rival.yawOffset;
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
  rival.yawOffset += rival.yawRate * dt;
  rival.yawRate *= Math.exp(-1.35 * dt);
  if (Math.abs(rival.yawRate) < .75) {
    const headingError = T.MathUtils.euclideanModulo(rival.yawOffset + Math.PI, 2 * Math.PI) - Math.PI;
    rival.yawOffset -= headingError * (1 - Math.exp(-3.3 * dt));
  }
  trackPosition(rival.distance, rival.lane, next);
  aimRival(rival, next);
  trackPosition(rival.distance + 5, rival.lane, probe);
  trackPosition(rival.distance + 9, rival.lane, ahead);
  upcoming.subVectors(ahead, probe).normalize();
  const corner = T.MathUtils.clamp((1 - direction.dot(upcoming)) * 1.9, 0, .40);
  const alignment = .38 + .62 * Math.max(0, Math.cos(rival.yawOffset));
  rival.speed = T.MathUtils.damp(rival.speed, rival.cruise * (1 - corner) * alignment, 1.8, dt);
  const pace = rival.speed * groundSpeedFactor(rival);
  rival.distance = (rival.distance + pace * dt) % trackLength;
  rival.offset.addScaledVector(rival.knock, dt).multiplyScalar(Math.exp(-.95 * dt));
  rival.knock.multiplyScalar(Math.exp(-2.2 * dt));
  trackPosition(rival.distance, rival.lane, next);
  aimRival(rival, next);
  next.add(rival.offset);
  next.y = rival.root.position.y;
  rival.velocity.subVectors(next, rival.root.position).multiplyScalar(1 / dt);
  rival.root.position.copy(next);
  hitLargeRocks(rival, rocks);
  const steering = T.MathUtils.clamp(direction.cross(upcoming).y, -.38, .38);
  for (const wheel of rival.wheels) {
    wheel.spin.rotation.x -= pace * dt / (wheel.radius * rival.scale);
    if (wheel.front) wheel.steer.rotation.y = steering;
  }
  rideOverRocks(rival, rocks, dt, 0, 0);
}

const normal = new T.Vector3();
const contact = new T.Vector3();
const armA = new T.Vector3();
const armB = new T.Vector3();

function turnArm(arm, axis) {
  return arm.z * axis.x - arm.x * axis.z;
}

function applyImpact(driver, axis, strength, lever) {
  driver.velocity.addScaledVector(axis, strength);
  if (driver.cruise) driver.knock.addScaledVector(axis, strength);
  driver.yawRate = T.MathUtils.clamp(driver.yawRate + lever * strength * inverseYawInertia, -9, 9);
}

function separate(driver, axis, distance) {
  driver.root.position.addScaledVector(axis, distance);
  if (driver.cruise) driver.offset.addScaledVector(axis, distance);
}

// Two overlapping circles approximate the longer nose-to-tail footprint.
export function bumpCars(a, b) {
  const pa = a.root.position, pb = b.root.position;
  if (pa.distanceToSquared(pb) > 6.25 || Math.abs(pa.y - pb.y) > .55) return;
  const ya = a.root.rotation.y, yb = b.root.rotation.y;
  const ax = Math.sin(ya) * bumperOffset, az = Math.cos(ya) * bumperOffset;
  const bx = Math.sin(yb) * bumperOffset, bz = Math.cos(yb) * bumperOffset;
  const diameter = 2 * bumperRadius;
  let closest = diameter ** 2, dx = 0, dz = 0, first = 0, last = 0;
  for (const signA of [-1, 1]) {
    for (const signB of [-1, 1]) {
      const x = pa.x + signA * ax - pb.x - signB * bx;
      const z = pa.z + signA * az - pb.z - signB * bz;
      const distance = x * x + z * z;
      if (distance >= closest) continue;
      closest = distance;
      [dx, dz, first, last] = [x, z, signA, signB];
    }
  }
  if (!first) return;
  const distance = Math.sqrt(closest);
  if (distance > .0001) normal.set(dx / distance, 0, dz / distance);
  else normal.set(Math.cos(ya), 0, -Math.sin(ya));
  contact.set((pa.x + first * ax + pb.x + last * bx) * .5, 0, (pa.z + first * az + pb.z + last * bz) * .5);
  armA.subVectors(contact, pa);
  armB.subVectors(contact, pb);
  const leverA = turnArm(armA, normal), leverB = turnArm(armB, normal);
  const closing = a.velocity.dot(normal) - b.velocity.dot(normal) + a.yawRate * leverA - b.yawRate * leverB;
  const penetration = (diameter - distance) * .5;
  separate(a, normal, penetration);
  separate(b, normal, -penetration);
  if (closing >= 0) return;

  const effectiveMass = 2 + inverseYawInertia * (leverA ** 2 + leverB ** 2);
  const impulse = Math.min(12, -closing * 1.38 / effectiveMass);
  applyImpact(a, normal, impulse, leverA);
  applyImpact(b, normal, -impulse, leverB);
}

export function hitLargeRocks(driver, rocks) {
  const position = driver.root.position;
  const yaw = driver.root.rotation.y;
  const ax = Math.sin(yaw) * bumperOffset, az = Math.cos(yaw) * bumperOffset;
  let penetration = 0, hitSide = 0;
  for (const rock of rocks) {
    if (rock.height < blockingHeight || position.y > rock.height * .76) continue;
    const reach = bumperRadius + rock.radius;
    const offsetX = position.x - rock.x, offsetZ = position.z - rock.z;
    if (Math.abs(offsetX) > reach + bumperOffset || Math.abs(offsetZ) > reach + bumperOffset) continue;
    for (const side of [-1, 1]) {
      const x = offsetX + side * ax, z = offsetZ + side * az;
      const distance = Math.hypot(x, z);
      if (reach - distance <= penetration) continue;
      penetration = reach - distance;
      hitSide = side;
      if (distance > .001) normal.set(x / distance, 0, z / distance);
      else normal.set(-side * Math.sin(yaw), 0, -side * Math.cos(yaw));
    }
  }
  if (!hitSide) return;
  armA.set(hitSide * ax - normal.x * bumperRadius, 0, hitSide * az - normal.z * bumperRadius);
  const lever = turnArm(armA, normal);
  const closing = driver.velocity.dot(normal) + driver.yawRate * lever;
  separate(driver, normal, penetration);
  if (closing >= 0) return;
  applyImpact(driver, normal, Math.min(22, -closing * 1.25 / (1 + inverseYawInertia * lever ** 2)), lever);
  driver.hopSpeed = Math.max(driver.hopSpeed, Math.min(2.4, -closing * .22));
  if (driver.cruise) {
    // Pick a way around the obstacle even on a square hit.
    const side = Math.sign(lever) || Math.sign(driver.lane);
    driver.knock.x += Math.cos(yaw) * side * Math.min(5, -closing);
    driver.knock.z -= Math.sin(yaw) * side * Math.min(5, -closing);
    driver.speed *= .45;
  }
}
