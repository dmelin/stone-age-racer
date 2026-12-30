import * as T from 'three';
import { makeBuggy, makeHeavy, makeSpeedster } from './buggy.js';
import { distanceToCheckpoint } from './checkpoints.js';
import { angleDelta } from './race-presentation.js';
import { halfWidth, isOnTrack, trackLength, trackPosition } from './track.js';
import { vehicleInverseMass, vehicleTopSpeed, vehicleTypes } from './vehicle-types.js';

const inverseYawInertia = 2.8;
const blockingHeight = .33;
const dizzyThreshold = 5.4;

const playerForward = new T.Vector3();
const playerRight = new T.Vector3();

export function steerPlayer(driver, throttle, turn, drifting, dt) {
  const { root, velocity } = driver;
  const handling = driver.type.handling - 5;
  const yaw = root.rotation.y;
  playerForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  playerRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
  let forwardSpeed = velocity.dot(playerForward);
  const sidewaysSpeed = velocity.dot(playerRight);

  driver.steering = T.MathUtils.damp(driver.steering, turn, 19 + handling * 3, dt);
  if (throttle) {
    const braking = forwardSpeed * throttle < -.12;
    forwardSpeed += throttle * (braking ? 21 + handling * 2 : throttle > 0 ? 8.6 : 5.2) * dt;
  }
  forwardSpeed *= Math.exp(-(drifting ? .73 : throttle ? .28 : 1.05) * dt);
  forwardSpeed = T.MathUtils.clamp(forwardSpeed, -5.3, driver.topSpeed);

  const speed = Math.abs(forwardSpeed);
  const turnResponse = T.MathUtils.smoothstep(speed, 0, 2.35);
  const roadRate = 2.85 + .48 * T.MathUtils.smoothstep(speed, 2, 6)
    - .33 * T.MathUtils.smoothstep(speed, 9, driver.topSpeed);
  const handlingScale = 1 + handling * .09;
  const steeringRate = driver.steering * turnResponse * Math.sign(forwardSpeed) * (drifting ? 3.05 : roadRate) * handlingScale;
  const heading = yaw + (steeringRate + driver.yawRate) * dt;
  const inSpin = Math.abs(driver.yawRate) > 1.4;
  root.rotation.y = heading;
  driver.yawRate *= Math.exp(-2.2 * dt);

  // Resolve the moving tires against the new heading so grip takes effect this step.
  velocity.copy(playerForward).multiplyScalar(forwardSpeed).addScaledVector(playerRight, sidewaysSpeed);
  playerForward.set(-Math.sin(heading), 0, -Math.cos(heading));
  playerRight.set(Math.cos(heading), 0, -Math.sin(heading));
  const grip = inSpin ? 2.1 : drifting ? 4.7 + handling * .5 : 25 + handling * 4;
  const longitudinal = velocity.dot(playerForward);
  const lateral = velocity.dot(playerRight) * Math.exp(-grip * dt);
  velocity.copy(playerForward).multiplyScalar(longitudinal).addScaledVector(playerRight, lateral);
  return { longitudinal, lateral, turnResponse };
}

export function makeDriver(scene, number, scale, colors, type = vehicleTypes.standard) {
  const speedster = type === vehicleTypes.speedster;
  const heavy = type === vehicleTypes.heavy;
  const car = speedster ? makeSpeedster(number) : heavy ? makeHeavy(number) : makeBuggy(number, colors);
  const bumperRadius = (speedster ? .73 : heavy ? .86 : .77) * scale / .47;
  const bumperOffset = (speedster ? .58 : heavy ? .44 : .42) * scale / .47;
  car.root.scale.setScalar(scale);
  scene.add(car.root);
  return {
    ...car, number, scale, type, topSpeed: vehicleTopSpeed(type), inverseMass: vehicleInverseMass(type), bumperRadius, bumperOffset,
    velocity: new T.Vector3(),
    knock: new T.Vector3(),
    offset: new T.Vector3(),
    contactOffset: new T.Vector3(),
    steering: 0,
    yawRate: 0,
    yawOffset: 0,
    hopSpeed: 0,
    dizzy: 0,
    rockCooldown: 0,
    lastStunRock: null,
    lastLoggedRock: null,
    rockLogDelay: 0,
    wheels: car.wheels.map(wheel => ({
      ...wheel, baseHeight: wheel.steer.position.y, lift: 0, springSpeed: 0, contact: null
    }))
  };
}

export function resetDriver(driver) {
  driver.velocity.set(0, 0, 0);
  driver.knock.set(0, 0, 0);
  driver.offset.set(0, 0, 0);
  driver.contactOffset.set(0, 0, 0);
  driver.steering = 0;
  driver.yawRate = 0;
  driver.yawOffset = 0;
  driver.hopSpeed = 0;
  driver.dizzy = 0;
  driver.rockCooldown = 0;
  driver.lastStunRock = null;
  driver.lastLoggedRock = null;
  driver.rockLogDelay = 0;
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
      const kick = Math.min(5.5, contact.height * speed * 2.3);
      wheel.springSpeed += kick / driver.scale;
      driver.hopSpeed = Math.max(driver.hopSpeed, Math.min(1.85, kick * .38));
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
const routeStart = new T.Vector3();
const routeEnd = new T.Vector3();
const trafficPoint = new T.Vector3();
const laneOptions = [-2.15, -1.05, 0, 1.05, 2.15];

function chooseRivalLine(rival, rocks, drivers) {
  const searchRadius = 16;
  const position = rival.root.position;
  const obstacles = rocks.filter(rock => rock.height >= blockingHeight
    && (rock.x - position.x) ** 2 + (rock.z - position.z) ** 2 < searchRadius ** 2);
  const traffic = drivers.filter(other => other !== rival && other.autopilot
    && T.MathUtils.euclideanModulo(other.distance - rival.distance, trackLength) < 14
    && other.speed + .5 < Math.max(rival.speed, rival.topSpeed * .75));
  const gateRoom = distanceToCheckpoint(rival.distance);
  const preferred = T.MathUtils.clamp(rival.lane + .32 * Math.sin(rival.routeLap * 2.4 + (rival.routeSeed ?? 0) + rival.lane), -2.13, 2.13);
  const options = [preferred, ...laneOptions];
  if (gateRoom > 15) options.push(-3.32, -2.76, 2.76, 3.32);
  const halfAxle = Math.max(...rival.wheels.map(wheel => Math.abs(wheel.steer.position.x))) * rival.scale;
  let blockedLane = 0;
  if (rival.hitRock) {
    trackPosition(rival.distance, 0, probe);
    trackPosition(rival.distance + 1, 0, ahead);
    ahead.sub(probe).normalize();
    const x = rival.hitRock.x - probe.x, z = rival.hitRock.z - probe.z;
    const forwardDistance = x * ahead.x + z * ahead.z;
    if (forwardDistance < -2.25 || forwardDistance > 5.5) {
      rival.hitRock = null;
    } else {
      blockedLane = x * ahead.z - z * ahead.x;
    }
  }
  let best = Infinity;
  let target = rival.lane;
  let hazard = 0;
  let trafficAhead = 0;
  for (const lane of options) {
    let risk = 0;
    let tailgating = 0;
    let travel = 0;
    trackPosition(rival.distance - .9, rival.line, routeStart);
    for (let distance = 1; distance <= 13; distance += 2) {
      const progress = T.MathUtils.clamp(distance / (1 + Math.abs(lane - rival.line) * 1.9), 0, 1);
      const sampleLane = T.MathUtils.lerp(rival.line, lane, progress);
      trackPosition(rival.distance + distance, sampleLane, routeEnd);
      const dx = routeEnd.x - routeStart.x, dz = routeEnd.z - routeStart.z;
      const lengthSq = dx * dx + dz * dz;
      const offSandward = T.MathUtils.smoothstep(Math.abs(sampleLane) + halfAxle, halfWidth - .13, halfWidth + .13);
      const offRoadward = T.MathUtils.smoothstep(Math.abs(sampleLane) - halfAxle, halfWidth - .13, halfWidth + .13);
      travel += Math.sqrt(lengthSq) / (1 - .10 * (offSandward + offRoadward));
      for (const rock of obstacles) {
        const x = rock.x - routeStart.x, z = rock.z - routeStart.z;
        const t = T.MathUtils.clamp((x * dx + z * dz) / lengthSq, 0, 1);
        const clearance = Math.hypot(x - dx * t, z - dz * t) - rock.radius - rival.bumperRadius;
        const danger = Math.max(0, .51 - clearance);
        risk = Math.max(risk, danger * (1.35 - distance / 24));
      }
      for (const other of traffic) {
        const time = distance / Math.max(rival.speed, rival.topSpeed * .66);
        trackPosition(other.distance + other.speed * time, other.line, trafficPoint);
        trafficPoint.add(other.offset);
        const spacing = routeEnd.distanceTo(trafficPoint);
        tailgating = Math.max(tailgating, Math.max(0, 2.0 - spacing) * (1.25 - distance / 22));
      }
      routeStart.copy(routeEnd);
    }
    const recoveryRisk = rival.hitRock
      ? Math.max(0, rival.hitRock.radius + rival.bumperRadius + .32 - Math.abs(lane - blockedLane)) : 0;
    const cost = travel * .87 + risk * 12 + recoveryRisk * 13 + tailgating * 3.1
      + Math.abs(lane - preferred) * .25 + Math.abs(lane - rival.targetLine) * .20;
    if (cost < best) {
      best = cost;
      target = lane;
      hazard = risk;
      trafficAhead = tailgating;
    }
  }
  if (Math.abs(target - rival.targetLine) > .65) {
    rival.report?.('line-change', {
      from: +rival.targetLine.toFixed(2), to: +target.toFixed(2),
      reason: rival.hitRock ? 'rock-recovery' : Math.abs(target) > 2.3 ? 'sand-cut' : traffic.length ? 'traffic' : 'corner'
    });
  }
  rival.targetLine = target;
  rival.rockPace = 1 - T.MathUtils.clamp(Math.max(hazard * .90, trafficAhead * .33), 0, .68);
}

function rivalDirection(rival, point, line = rival.line) {
  trackPosition(rival.distance + 1.25, line, ahead);
  direction.subVectors(ahead, point).normalize();
}

function aimRival(rival, point, dt) {
  rivalDirection(rival, point, T.MathUtils.lerp(rival.line, rival.targetLine, .14));
  const target = Math.atan2(-direction.x, -direction.z);
  rival.heading = dt === 0 ? target : rival.heading + angleDelta(target, rival.heading) * (1 - Math.exp(-13 * dt));
  rival.root.rotation.y = rival.heading + rival.yawOffset + rival.drift * .48;
}

export function resetRival(rival) {
  resetDriver(rival);
  rival.speed = 0;
  rival.routeLap = 0;
  rival.distance = rival.start;
  rival.line = rival.targetLine = rival.lane;
  rival.drift = 0;
  rival.hitRock = null;
  rival.rockPace = 1;
  rival.scanIn = 0;
  trackPosition(rival.distance, rival.line, next);
  rival.root.position.copy(next);
  aimRival(rival, next, 0);
}

export function driveRival(rival, rocks, dt, drivers = []) {
  updateRockRecovery(rival, dt);
  if (coastDizzy(rival, rocks, dt)) {
    rival.drift = T.MathUtils.damp(rival.drift, 0, 8, dt);
    rideOverRocks(rival, rocks, dt, 0, 0);
    return;
  }
  const handling = rival.type.handling - 5;
  rival.scanIn -= dt;
  if (rival.scanIn <= 0) {
    chooseRivalLine(rival, rocks, drivers);
    rival.scanIn = .14 - .025 * handling;
  }
  const lineStep = (3.4 + handling * .55) * dt;
  rival.line += T.MathUtils.clamp(rival.targetLine - rival.line, -lineStep, lineStep);
  rival.yawOffset += rival.yawRate * dt;
  rival.yawRate *= Math.exp(-1.35 * dt);
  if (Math.abs(rival.yawRate) < .75) {
    const headingError = T.MathUtils.euclideanModulo(rival.yawOffset + Math.PI, 2 * Math.PI) - Math.PI;
    rival.yawOffset -= headingError * (1 - Math.exp(-3.3 * dt));
  }
  trackPosition(rival.distance, rival.line, next);
  rivalDirection(rival, next);
  trackPosition(rival.distance + 5, rival.line, probe);
  trackPosition(rival.distance + 9, rival.line, ahead);
  upcoming.subVectors(ahead, probe).normalize();
  const bendDot = T.MathUtils.clamp(direction.dot(upcoming), -1, 1);
  const bendAngle = Math.atan2(direction.z * upcoming.x - direction.x * upcoming.z, bendDot);
  const corner = T.MathUtils.clamp((1 - bendDot) * (2.25 - handling * .95), 0, .49);
  const settled = !rival.hitRock && Math.abs(rival.yawRate) < .6 && Math.abs(rival.yawOffset) < .18
    && rival.knock.lengthSq() < 1 && rival.rockPace > .90 && Math.abs(rival.targetLine - rival.line) < .48;
  const drift = settled ? Math.sign(bendAngle)
    * T.MathUtils.smoothstep(Math.abs(bendAngle), .22, .58)
    * T.MathUtils.smoothstep(rival.speed, 6.8, 11.6) * (1 - handling * .09) : 0;
  rival.drift = T.MathUtils.damp(rival.drift, drift, settled ? 4.6 : 8, dt);
  const alignment = .38 + .62 * Math.max(0, Math.cos(rival.yawOffset));
  const recovering = rival.hitRock && Math.abs(rival.line - rival.targetLine) > .3;
  const targetSpeed = rival.topSpeed * .94 * (1 - corner) * alignment * rival.rockPace
    * (recovering ? .29 : 1 - Math.abs(rival.drift) * .045);
  const response = targetSpeed < rival.speed ? 3.5 + handling * .65 : 1.8;
  rival.speed = T.MathUtils.damp(rival.speed, targetSpeed, response, dt);
  const pace = rival.speed * groundSpeedFactor(rival);
  trackPosition(rival.distance - .40, rival.line, probe);
  trackPosition(rival.distance + .40, rival.line, ahead);
  const laneDistance = T.MathUtils.clamp(ahead.distanceTo(probe) / .80, .57, 1.55);
  rival.distance += pace * dt / laneDistance;
  if (rival.distance >= trackLength) {
    rival.distance -= trackLength;
    rival.routeLap++;
  }
  rival.offset.addScaledVector(rival.knock, dt).multiplyScalar(Math.exp(-.95 * dt));
  rival.knock.multiplyScalar(Math.exp(-2.2 * dt));
  trackPosition(rival.distance, rival.line, next);
  rivalDirection(rival, next);
  const slideLimit = Math.max(2.17, Math.abs(rival.line));
  const slide = T.MathUtils.clamp(rival.line - rival.drift * .32, -slideLimit, slideLimit) - rival.line;
  const slideX = direction.z * slide, slideZ = -direction.x * slide;
  aimRival(rival, next, dt);
  next.x += slideX;
  next.z += slideZ;
  next.add(rival.offset);
  next.y = rival.root.position.y;
  rival.velocity.subVectors(next, rival.root.position).multiplyScalar(1 / dt);
  rival.root.position.copy(next);
  hitLargeRocks(rival, rocks);
  const steering = T.MathUtils.clamp(bendAngle - rival.drift * .76, -.43, .43);
  for (const wheel of rival.wheels) {
    wheel.spin.rotation.x -= pace * dt / (wheel.radius * rival.scale);
    if (wheel.front) wheel.steer.rotation.y = steering;
  }
  rideOverRocks(rival, rocks, dt, 0, rival.drift * -.075);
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
  if (driver.autopilot) driver.knock.addScaledVector(axis, strength);
  driver.yawRate = T.MathUtils.clamp(driver.yawRate + lever * strength * inverseYawInertia, -9, 9);
}

function separate(driver, axis, distance) {
  driver.root.position.addScaledVector(axis, distance);
  driver.contactOffset.addScaledVector(axis, -distance).clampLength(0, .48);
  if (driver.autopilot) driver.offset.addScaledVector(axis, distance);
}

export function coastDizzy(driver, rocks, dt) {
  if (driver.dizzy <= 0) return false;
  const rotation = driver.yawRate * dt;
  driver.yawRate *= Math.exp(-5.4 * dt);
  driver.root.rotation.y += rotation;
  if (driver.autopilot) driver.yawOffset += rotation;
  driver.velocity.multiplyScalar(Math.exp(-6.4 * dt));
  if (driver.velocity.lengthSq() < .0144) driver.velocity.set(0, 0, 0);
  driver.root.position.addScaledVector(driver.velocity, dt);
  if (driver.autopilot) driver.offset.addScaledVector(driver.velocity, dt);
  for (const wheel of driver.wheels) {
    if (wheel.front) wheel.steer.rotation.y = T.MathUtils.damp(wheel.steer.rotation.y, 0, 9, dt);
  }
  hitLargeRocks(driver, rocks);
  driver.dizzy = Math.max(0, driver.dizzy - dt);
  if (driver.dizzy === 0) driver.report?.('stun-end', {});
  return true;
}

export function updateRockRecovery(driver, dt) {
  driver.rockCooldown = Math.max(0, driver.rockCooldown - dt);
  driver.rockLogDelay = Math.max(0, driver.rockLogDelay - dt);
  const rock = driver.lastStunRock;
  if (!rock) return;
  const { x, z } = driver.root.position;
  if ((x - rock.x) ** 2 + (z - rock.z) ** 2 > (rock.radius + driver.bumperRadius + 1.65) ** 2) {
    driver.lastStunRock = null;
  }
}

// Two overlapping circles approximate the longer nose-to-tail footprint.
export function bumpCars(a, b) {
  const pa = a.root.position, pb = b.root.position;
  const diameter = a.bumperRadius + b.bumperRadius;
  if (pa.distanceToSquared(pb) > (diameter + a.bumperOffset + b.bumperOffset) ** 2 || Math.abs(pa.y - pb.y) > .55) return;
  const ya = a.root.rotation.y, yb = b.root.rotation.y;
  const ax = Math.sin(ya) * a.bumperOffset, az = Math.cos(ya) * a.bumperOffset;
  const bx = Math.sin(yb) * b.bumperOffset, bz = Math.cos(yb) * b.bumperOffset;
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
  const reach = (distance + a.bumperRadius - b.bumperRadius) * .5;
  contact.set(pa.x + first * ax - normal.x * reach, 0, pa.z + first * az - normal.z * reach);
  armA.subVectors(contact, pa);
  armB.subVectors(contact, pb);
  const leverA = turnArm(armA, normal), leverB = turnArm(armB, normal);
  const approachA = a.velocity.dot(normal);
  const approachB = b.velocity.dot(normal);
  const closing = approachA - approachB + a.yawRate * leverA - b.yawRate * leverB;
  const penetration = (diameter - distance) / (a.inverseMass + b.inverseMass);
  separate(a, normal, penetration * a.inverseMass);
  separate(b, normal, -penetration * b.inverseMass);
  if (closing >= 0) return;

  const pushA = Math.max(0, -approachA);
  const pushB = Math.max(0, approachB);
  // Give the car driving into the hit more weight along the contact normal.
  const similarity = Math.min(a.inverseMass, b.inverseMass) / Math.max(a.inverseMass, b.inverseMass);
  const pushBias = .42 * similarity * (pushA - pushB) / Math.max(1, pushA + pushB);
  const responseA = (1 - pushBias) * a.inverseMass;
  const responseB = (1 + pushBias) * b.inverseMass;
  const effectiveMass = responseA * (1 + inverseYawInertia * leverA ** 2)
    + responseB * (1 + inverseYawInertia * leverB ** 2);
  const impulse = Math.min(12, -closing * 1.05 / effectiveMass);
  applyImpact(a, normal, impulse * responseA, leverA);
  applyImpact(b, normal, -impulse * responseB, leverB);
}

export function hitLargeRocks(driver, rocks) {
  const { bumperRadius, bumperOffset } = driver;
  const position = driver.root.position;
  const yaw = driver.root.rotation.y;
  const ax = Math.sin(yaw) * bumperOffset, az = Math.cos(yaw) * bumperOffset;
  let penetration = 0, hitSide = 0, hitRock;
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
      hitRock = rock;
      if (distance > .001) normal.set(x / distance, 0, z / distance);
      else normal.set(-side * Math.sin(yaw), 0, -side * Math.cos(yaw));
    }
  }
  if (!hitSide) return;
  armA.set(hitSide * ax - normal.x * bumperRadius, 0, hitSide * az - normal.z * bumperRadius);
  const lever = turnArm(armA, normal);
  const inward = Math.max(0, -driver.velocity.dot(normal));
  const impact = Math.max(inward, inward - driver.yawRate * lever);
  separate(driver, normal, penetration);
  if (impact <= .08) return;
  driver.velocity.addScaledVector(normal, inward).multiplyScalar(.69);
  driver.yawRate = T.MathUtils.clamp(driver.yawRate + lever * impact * 2.45, -7, 7);
  driver.hopSpeed = Math.min(driver.hopSpeed, 0);
  const sameRock = driver.lastStunRock === hitRock;
  const threshold = dizzyThreshold + Math.max(0, driver.type.mass - vehicleTypes.standard.mass) * 1.25;
  const stun = inward >= threshold && !sameRock && driver.dizzy === 0 && driver.rockCooldown === 0;
  if (stun) {
    driver.dizzy = Math.min(3, .40 + (inward - threshold) * .33);
    driver.rockCooldown = driver.dizzy + 2.6;
    driver.lastStunRock = hitRock;
  }
  if (stun || (inward > .35 && (driver.lastLoggedRock !== hitRock || driver.rockLogDelay === 0))) {
    driver.report?.('rock-hit', {
      x: +hitRock.x.toFixed(2), z: +hitRock.z.toFixed(2), speed: +(inward * 3.6).toFixed(1),
      stun: stun ? +driver.dizzy.toFixed(2) : 0,
      outcome: stun ? 'stunned' : sameRock ? 'same-rock' : driver.rockCooldown ? 'recovering' : 'light-contact'
    });
    driver.lastLoggedRock = hitRock;
    driver.rockLogDelay = .65;
  }
  if (driver.autopilot) {
    driver.hitRock = hitRock;
    driver.knock.set(0, 0, 0);
    driver.speed = Math.min(driver.speed, driver.velocity.length());
    driver.scanIn = 0;
  }
}
