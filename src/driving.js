import * as T from 'three';
import { makeBuggy, makeHeavy, makeSpeedster } from './buggy.js';
import { distanceToCheckpoint } from './checkpoints.js';
import { angleDelta } from './race-presentation.js';
import { roadBumpAt, roadHeightAt } from './road-bumps.js';
import { blockingRockHeight as blockingHeight, strikeBoulder } from './rolling-boulders.js';
import { halfWidth, isOnTrack, trackLength, trackPosition } from './track.js';
import { vehicleInverseMass, vehicleTopSpeed, vehicleTypes } from './vehicle-types.js';

const inverseYawInertia = 2.8;
const dizzyThreshold = 5.4;
const wheelReturnDuration = .32;
const rearWheelReturnDelay = .045;
const rivalStyles = {
  standard: { cornerBraking: 1.85, drift: 1.00, puntSpeed: 3.2, boulderMassRatio: .80, boulderSpeed: 9.5 },
  speedster: { cornerBraking: 1.85, drift: 1.30, puntSpeed: 0, boulderMassRatio: Infinity, boulderSpeed: 0 },
  heavy: { cornerBraking: 2.15, drift: .46, puntSpeed: 5.3, boulderMassRatio: 1.05, boulderSpeed: 11.5, aggression: 1 }
};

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
  const steeringRate = driver.steering * turnResponse * Math.sign(forwardSpeed)
    * (drifting ? 3.05 : roadRate) * handlingScale;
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
  const noseLength = -new T.Box3().setFromObject(car.root, true).min.z;
  scene.add(car.root);
  return {
    ...car, number, scale, type, topSpeed: vehicleTopSpeed(type), inverseMass: vehicleInverseMass(type), bumperRadius, bumperOffset, noseLength,
    rivalStyle: rivalStyles[speedster ? 'speedster' : heavy ? 'heavy' : 'standard'],
    velocity: new T.Vector3(),
    knock: new T.Vector3(),
    offset: new T.Vector3(),
    contactOffset: new T.Vector3(),
    steering: 0,
    yawRate: 0,
    yawOffset: 0,
    hopSpeed: 0,
    airborne: false,
    landingQueued: false,
    roadSupport: 0,
    lastJumpBump: null,
    rideVelocity: new T.Vector3(),
    rideAcceleration: new T.Vector3(),
    heaveRate: 0,
    pitchRate: 0,
    rollRate: 0,
    dizzy: 0,
    wheelFall: 0,
    wheelReturnTime: 0,
    rockCooldown: 0,
    lastStunRock: null,
    lastLoggedRock: null,
    rockLogDelay: 0,
    rockStallOrigin: new T.Vector3(),
    rockStallTime: 0,
    rockContactGrace: 0,
    wheels: car.wheels.map(wheel => {
      const falling = new T.Group();
      wheel.steer.add(falling);
      falling.add(wheel.spin);
      return {
        ...wheel, baseHeight: wheel.steer.position.y, lift: 0, springSpeed: 0, contact: null,
        compression: 0, compressionSpeed: 0, touchdownIn: -1, touchdownKick: 0, touchdownImpact: null,
        falling
      };
    })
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
  driver.airborne = false;
  driver.landingQueued = false;
  driver.roadSupport = 0;
  driver.lastJumpBump = null;
  driver.rideVelocity.set(0, 0, 0);
  driver.rideAcceleration.set(0, 0, 0);
  driver.heaveRate = driver.pitchRate = driver.rollRate = 0;
  driver.dizzy = 0;
  driver.wheelFall = driver.wheelReturnTime = 0;
  driver.rockCooldown = 0;
  driver.lastStunRock = null;
  driver.lastLoggedRock = null;
  driver.rockLogDelay = 0;
  driver.rockStallTime = driver.rockContactGrace = 0;
  driver.root.position.y = 0;
  driver.body.position.y = 0;
  driver.body.rotation.set(0, 0, 0);
  for (const wheel of driver.wheels) {
    wheel.lift = 0;
    wheel.springSpeed = 0;
    wheel.compression = wheel.compressionSpeed = wheel.touchdownKick = 0;
    wheel.touchdownIn = -1;
    wheel.touchdownImpact = null;
    wheel.contact = null;
    wheel.steer.position.y = wheel.baseHeight;
    wheel.spin.rotation.x = 0;
    wheel.steer.rotation.y = 0;
    wheel.falling.position.set(0, 0, 0);
    wheel.falling.rotation.z = 0;
  }
}

export function updateCrashWheels(driver, dt) {
  if (driver.dizzy > 0) {
    driver.wheelFall = Math.min(1, driver.wheelFall + dt / .25);
    driver.wheelReturnTime = 0;
  } else if (driver.wheelFall > 0) {
    driver.wheelReturnTime += dt;
    if (driver.wheelReturnTime >= wheelReturnDuration + rearWheelReturnDelay) {
      driver.wheelFall = driver.wheelReturnTime = 0;
    }
  }
  const fall = T.MathUtils.smoothstep(driver.wheelFall, 0, 1);
  for (const wheel of driver.wheels) {
    const side = Math.sign(wheel.steer.position.x);
    const delay = wheel.front ? 0 : rearWheelReturnDelay;
    const progress = T.MathUtils.clamp((driver.wheelReturnTime - delay) / wheelReturnDuration, 0, 1);
    // Lift and turn the tire upright, then close the last stretch with a fast push onto the axle.
    const reach = 1 - .63 * T.MathUtils.smoothstep(progress, .08, .74)
      - .37 * T.MathUtils.smoothstep(progress, .74, 1);
    const lift = .62 * Math.sin(Math.PI * progress) * (1 - T.MathUtils.smoothstep(progress, .68, 1));
    const tilt = 1 - T.MathUtils.smoothstep(progress, .04, .76);
    wheel.falling.position.set(
      side * fall * reach * (wheel.front ? .85 : 1.08),
      ((wheel.width * .5 - wheel.radius) * fall + Math.sin(Math.PI * fall) * .19) * reach + fall * lift,
      fall * reach * (wheel.front ? -.18 : .23)
    );
    wheel.falling.rotation.z = -side * fall * tilt * Math.PI / 2;
  }
}

const wheelPoint = new T.Vector3();

export function groundSpeedFactor(driver) {
  if (driver.airborne) return 1;
  return (20 - offroadWheelCount(driver)) / 20;
}

export function offroadWheelCount(driver) {
  let offTrack = 0;
  for (const wheel of driver.wheels) {
    wheel.steer.getWorldPosition(wheelPoint);
    if (!isOnTrack(wheelPoint.x, wheelPoint.z)) offTrack++;
  }
  return offTrack;
}

export function coastAirborne(driver, rocks, dt, turn = 0) {
  const { root, velocity } = driver;
  root.position.addScaledVector(velocity, dt);
  root.rotation.y += driver.yawRate * dt;
  driver.steering = T.MathUtils.damp(driver.steering, driver.dizzy > 0 ? 0 : turn, 15, dt);
  const rollSpeed = -Math.sin(root.rotation.y) * velocity.x - Math.cos(root.rotation.y) * velocity.z;
  for (const wheel of driver.wheels) {
    if (wheel.front) wheel.steer.rotation.y = driver.steering * .52;
    wheel.spin.rotation.x -= rollSpeed * dt / (wheel.radius * driver.scale);
  }
  hitLargeRocks(driver, rocks);
  rideOverRocks(driver, rocks, dt, 0, 0);
  if (driver.dizzy > 0) tickDizzy(driver, dt);
}

export function rideOverRocks(driver, rocks, dt, pitch, roll, { allowLaunch = true } = {}) {
  let heave = 0, pitchLift = 0, rollLift = 0;
  let roadHeight = 0, roadPitch = 0, roadRoll = 0;
  let compression = 0, compressionPitch = 0, compressionRoll = 0;
  let firstTouchHeight = -Infinity;
  let rockKick = 0;
  const speed = driver.velocity.length();
  const grounded = !driver.airborne;
  for (const wheel of driver.wheels) {
    wheel.steer.getWorldPosition(wheelPoint);
    wheel.surfaceHeight = roadHeightAt(wheelPoint.x, wheelPoint.z);
    const tire = wheel.steer.position;
    wheel.airTilt = (Math.sin(driver.body.rotation.z) * tire.x - Math.sin(driver.body.rotation.x) * tire.z) * .76;
    wheel.touchHeight = wheel.surfaceHeight - wheel.airTilt * driver.scale;
    firstTouchHeight = Math.max(firstTouchHeight, wheel.touchHeight);
    roadHeight += wheel.surfaceHeight;
    let bump = 0;
    let contact = null;
    for (const rock of rocks) {
      if (rock.height >= blockingHeight || !grounded || wheel.surfaceHeight > rock.height * .6) continue;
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
      rockKick = Math.max(rockKick, Math.min(1.85, kick * .38));
    }
    wheel.contact = contact;
    const target = bump / driver.scale;
    wheel.springSpeed += ((target - wheel.lift) * 420 - wheel.springSpeed * 12) * dt;
    wheel.lift += wheel.springSpeed * dt;
    if (wheel.lift < 0) {
      wheel.lift = 0;
      wheel.springSpeed = 0;
    }
    heave += wheel.lift;
    pitchLift += (wheel.front ? 1 : -1) * wheel.lift;
    rollLift += Math.sign(wheel.steer.position.x) * wheel.lift;
  }
  roadHeight /= driver.wheels.length;
  const position = driver.root.position;
  const verticalSpeed = (rockKick ? Math.max(driver.hopSpeed, rockKick) : driver.hopSpeed) - 11.5 * dt;
  const freeHeight = position.y + verticalSpeed * dt;
  const clearance = freeHeight - roadHeight;
  if (!grounded && !driver.landingQueued && verticalSpeed < -1.15 && freeHeight <= firstTouchHeight + .006) {
    queueTouchdown(driver, firstTouchHeight, -verticalSpeed);
  }
  if ((!grounded || allowLaunch) && clearance > (grounded ? .0008 : 0)) {
    position.y = freeHeight;
    driver.hopSpeed = verticalSpeed;
    driver.airborne = true;
    if (grounded) driver.landingQueued = false;
    if (grounded && !rockKick && verticalSpeed > .35) {
      const bump = roadBumpAt(position.x, position.z);
      if (bump && driver.lastJumpBump !== bump) {
        driver.lastJumpBump = bump;
        driver.report?.('log-jump', { bump, speed: +(speed * 3.6).toFixed(1), lift: +verticalSpeed.toFixed(2) });
      }
    }
  } else {
    position.y = roadHeight;
    // Wheel contact imparts the rate of the rising surface. Gravity owns the free step.
    const supportSpeed = (roadHeight - driver.roadSupport) / dt;
    const steepFace = T.MathUtils.smoothstep(supportSpeed / Math.max(speed, .5), .37, .98);
    const maxClimb = speed * (.43 - steepFace * .30);
    driver.hopSpeed = T.MathUtils.clamp(supportSpeed, -speed * .43, maxClimb);
    // At a steep face the tires scrub speed instead of converting the full climb into lift.
    if (steepFace > 0) driver.velocity.multiplyScalar(Math.exp(-12 * steepFace * dt));
    driver.airborne = false;
  }
  driver.roadSupport = roadHeight;
  if (!driver.airborne && driver.lastJumpBump && !roadBumpAt(position.x, position.z)) driver.lastJumpBump = null;
  for (const wheel of driver.wheels) {
    stepTouchdownSpring(driver, wheel, dt);
    const rise = driver.airborne
      ? Math.max(wheel.airTilt, (wheel.surfaceHeight - position.y) / driver.scale)
      : (wheel.surfaceHeight - roadHeight) / driver.scale;
    wheel.steer.position.y = wheel.baseHeight + wheel.lift + rise;
    const axle = wheel.front ? 1 : -1;
    const side = Math.sign(wheel.steer.position.x);
    roadPitch += axle * rise;
    roadRoll += side * rise;
    compression += wheel.compression;
    compressionPitch += axle * wheel.compression;
    compressionRoll += side * wheel.compression;
  }
  const jumpPitch = driver.airborne ? driver.hopSpeed * .052 : roadPitch * .19;
  springChassis(driver, dt, (heave - compression) * .25,
    pitch + pitchLift * .24 + jumpPitch - compressionPitch * .31,
    roll + rollLift * .24 + (driver.airborne ? 0 : roadRoll * .19) - compressionRoll * .31);
}

function queueTouchdown(driver, firstHeight, downwardSpeed) {
  driver.landingQueued = true;
  const load = Math.min(7.6, downwardSpeed * .88 / driver.scale);
  const { x, z } = driver.velocity;
  const impact = { x, z, downwardSpeed };
  driver.onLanding?.(impact);
  for (const wheel of driver.wheels) {
    const delay = Math.min(.13, (firstHeight - wheel.touchHeight) / downwardSpeed);
    wheel.touchdownIn = delay;
    wheel.touchdownKick = load * (1 - 2.8 * delay);
    wheel.touchdownImpact = impact;
  }
}

function stepTouchdownSpring(driver, wheel, dt) {
  if (wheel.touchdownIn >= 0) {
    wheel.touchdownIn -= dt;
    if (wheel.touchdownIn <= 0) {
      wheel.compressionSpeed += wheel.touchdownKick;
      wheel.touchdownIn = -1;
      driver.onWheelTouchdown?.(wheel, wheel.touchdownImpact);
      wheel.touchdownImpact = null;
    }
  }
  // The shock returns through its neutral position once before damping out.
  wheel.compressionSpeed += (-172 * wheel.compression - 13 * wheel.compressionSpeed) * dt;
  wheel.compression += wheel.compressionSpeed * dt;
}

function springChassis(driver, dt, height, pitch, roll) {
  const { body, rideAcceleration: acceleration, rideVelocity: previousVelocity, velocity } = driver;
  const ax = T.MathUtils.clamp((velocity.x - previousVelocity.x) / dt, -42, 42);
  const az = T.MathUtils.clamp((velocity.z - previousVelocity.z) / dt, -42, 42);
  acceleration.x = T.MathUtils.damp(acceleration.x, ax, 17, dt);
  acceleration.z = T.MathUtils.damp(acceleration.z, az, 17, dt);
  previousVelocity.copy(velocity);
  const yaw = driver.root.rotation.y;
  const forward = -acceleration.x * Math.sin(yaw) - acceleration.z * Math.cos(yaw);
  const lateral = acceleration.x * Math.cos(yaw) - acceleration.z * Math.sin(yaw);
  const load = driver.airborne ? .18 : 1;
  const pitchTarget = pitch * .72 + T.MathUtils.clamp(forward * .0070, -.16, .11) * load;
  const rollTarget = roll * .64 - T.MathUtils.clamp(lateral * .0075, -.21, .21) * load;
  const stiffness = T.MathUtils.clamp(Math.sqrt(driver.inverseMass), .82, 1.18);
  driver.heaveRate += ((height - body.position.y) * 148 * stiffness - driver.heaveRate * 14) * dt;
  driver.pitchRate += ((pitchTarget - body.rotation.x) * 120 * stiffness - driver.pitchRate * 13.5) * dt;
  driver.rollRate += ((rollTarget - body.rotation.z) * 122 * stiffness - driver.rollRate * 12.5) * dt;
  body.position.y = T.MathUtils.clamp(body.position.y + driver.heaveRate * dt, -.31, .45);
  body.rotation.x = T.MathUtils.clamp(body.rotation.x + driver.pitchRate * dt, -.38, .38);
  body.rotation.z = T.MathUtils.clamp(body.rotation.z + driver.rollRate * dt, -.40, .40);
}

const next = new T.Vector3();
const ahead = new T.Vector3();
const probe = new T.Vector3();
const direction = new T.Vector3();
const upcoming = new T.Vector3();
const routeStart = new T.Vector3();
const routeEnd = new T.Vector3();
const trafficPoint = new T.Vector3();
const routeOffset = new T.Vector3();
const routeForward = new T.Vector3();
const laneOptions = [-2.15, -1.05, 0, 1.05, 2.15];

function laneChangeRate(rival) {
  return 3.4 + (rival.type.handling - 5) * .55;
}

const maxPassAngle = .55;

function alignedTraffic(rival, other, forwardX, forwardZ) {
  if (other.airborne || Math.abs(rival.root.position.y - other.root.position.y) > .42) return false;
  const yaw = other.root.rotation.y;
  return -Math.sin(yaw) * forwardX - Math.cos(yaw) * forwardZ > .83;
}

export function canPuntCar(rival, other, forwardX, forwardZ) {
  return Boolean(rival.rivalStyle?.puntSpeed) && rival.inverseMass <= other.inverseMass
    && alignedTraffic(rival, other, forwardX, forwardZ);
}

export function puntSpeedAgainst(rival, other) {
  const massBonus = rival.rivalStyle.aggression ? Math.sqrt(other.inverseMass / rival.inverseMass) : 1;
  return rival.rivalStyle.puntSpeed * massBonus;
}

function canShoveBoulder(rival, rock) {
  return Boolean(rock.motion && rock.motion.inverseMass >= rival.inverseMass * rival.rivalStyle.boulderMassRatio);
}

function getTraffic(rival, drivers, forward) {
  const ahead = [];
  let alongside = null;
  for (const other of drivers) {
    if (other === rival) continue;
    const dx = other.root.position.x - rival.root.position.x;
    const dz = other.root.position.z - rival.root.position.z;
    const gap = dx * forward.x + dz * forward.z;
    const across = dx * forward.z - dz * forward.x;
    const width = rival.bumperRadius + other.bumperRadius;
    if (gap > .85 && gap < 23 && Math.abs(across) < 6.5) {
      ahead.push(other);
    } else if (Math.abs(gap) <= .85 && Math.abs(across) > width * .78 && Math.abs(across) < width + .74) {
      const yaw = other.root.rotation.y;
      const aligned = -Math.sin(yaw) * forward.x - Math.cos(yaw) * forward.z;
      const approach = other.velocity.dot(forward);
      if (aligned > .73 && Math.abs(approach - rival.speed) < 3.4
        && (!alongside || Math.abs(across) < Math.abs(alongside.across))) {
        alongside = { other, across, width };
      }
    }
  }
  return { ahead, alongside };
}

function chooseTrafficManeuver(rival, drivers, forward, gateRoom) {
  if (rival.hitRock) return null;
  const { position } = rival.root;
  const laneLimit = gateRoom < 6 ? 1.9 : 2.15;
  let best = null;
  for (const other of drivers) {
    if (other === rival || !alignedTraffic(rival, other, forward.x, forward.z)) continue;
    const dx = other.root.position.x - position.x, dz = other.root.position.z - position.z;
    const gap = dx * forward.x + dz * forward.z;
    const across = dx * forward.z - dz * forward.x;
    if (Math.abs(across) > 4.5) continue;
    const otherSpeed = other.velocity.dot(forward);
    const relativeSpeed = otherSpeed - rival.speed;
    const width = rival.bumperRadius + other.bumperRadius;
    const canRam = rival.rivalStyle.aggression && other.inverseMass > rival.inverseMass;
    const closing = relativeSpeed > .6 && -gap / relativeSpeed < 3;
    const holdingBlock = rival.defendingAgainst === other && relativeSpeed > -1.35;
    let reason, priority;
    if (canRam && Math.abs(gap) <= width + .65 && Math.abs(across) > width * .58 && Math.abs(relativeSpeed) < 6 && rival.speed > 4) {
      reason = 'side-ram';
      priority = 1.25;
    } else if (gap < -(width + .8) && gap > -16 && (closing || holdingBlock)) {
      reason = 'block-pass';
      priority = 1.05;
    } else if (canRam && gap > 1 && gap < 18 && otherSpeed < Math.max(rival.speed, rival.topSpeed * .94) - .45) {
      reason = 'rear-punt';
      priority = 1.15;
    } else {
      continue;
    }
    const lateralSpeed = other.velocity.x * forward.z - other.velocity.z * forward.x;
    const line = T.MathUtils.clamp(rival.line + across + lateralSpeed * .22, -laneLimit, laneLimit);
    if (Math.abs(line - rival.line - across) > width * .75) continue;
    const massAdvantage = canRam ? Math.min(4, other.inverseMass / rival.inverseMass) : 0;
    const score = (7 + 2.4 * massAdvantage) * priority / (1 + Math.abs(gap) * .042);
    if (!best || score > best.score) best = { line, reason, score, other };
  }
  return best;
}

function approachSpeed(rival, drivers) {
  const yaw = rival.heading + rival.passAngle;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let cap = rival.topSpeed;
  let blocker = null;
  for (const other of drivers) {
    if (other === rival) continue;
    const dx = other.root.position.x - rival.root.position.x, dz = other.root.position.z - rival.root.position.z;
    const ahead = dx * fx + dz * fz;
    const gap = ahead - rival.bumperOffset - other.bumperOffset - rival.bumperRadius - other.bumperRadius;
    const side = dx * fz - dz * fx;
    const lateralMotion = other.velocity.x * fz - other.velocity.z * fx;
    const time = Math.max(0, ahead) / Math.max(5, rival.speed);
    const halfWidth = rival.bumperRadius + other.bumperRadius + .12;
    if (ahead <= .85 || ahead > 13 || Math.abs(side) >= halfWidth
      || Math.abs(side + lateralMotion * Math.min(.38, time)) >= halfWidth) continue;
    const otherSpeed = Math.max(0, other.velocity.x * fx + other.velocity.z * fz);
    const punt = canPuntCar(rival, other, fx, fz);
    const room = Math.max(0, gap - (punt ? 0 : .26 + otherSpeed * .15));
    const contactSpeed = otherSpeed + (punt ? puntSpeedAgainst(rival, other) : 0);
    const safeSpeed = Math.sqrt(contactSpeed ** 2 + 2 * 8.5 * room);
    if (safeSpeed < cap) {
      cap = safeSpeed;
      blocker = other;
    }
  }
  return { cap, blocker };
}

function hasRoomBehind(rival, drivers) {
  const fx = -Math.sin(rival.heading), fz = -Math.cos(rival.heading);
  return drivers.every(other => {
    if (other === rival) return true;
    const dx = other.root.position.x - rival.root.position.x;
    const dz = other.root.position.z - rival.root.position.z;
    const along = dx * fx + dz * fz;
    const across = Math.abs(dx * fz - dz * fx);
    return along >= 0 || along < -5.8 || across > rival.bumperRadius + other.bumperRadius + .32;
  });
}

function chooseRivalLine(rival, rocks, drivers) {
  const searchRadius = 25;
  const position = rival.root.position;
  const obstacles = rocks.filter(rock => rock.height >= blockingHeight
    && (rock.x - position.x) ** 2 + (rock.z - position.z) ** 2 < searchRadius ** 2);
  trackPosition(rival.distance, rival.line, routeStart);
  trackPosition(rival.distance + 1, rival.line, routeForward).sub(routeStart).normalize();
  const { ahead: traffic, alongside } = getTraffic(rival, drivers, routeForward);
  const gateRoom = distanceToCheckpoint(rival.distance);
  const maneuver = chooseTrafficManeuver(rival, drivers, routeForward, gateRoom);
  const preferred = T.MathUtils.clamp(rival.lane + .32 * Math.sin(rival.routeLap * 2.4 + (rival.routeSeed ?? 0) + rival.lane), -2.13, 2.13);
  const options = [...new Set([preferred, ...laneOptions, T.MathUtils.clamp(rival.targetLine, -2.15, 2.15)])];
  if (gateRoom > 14) options.push(-3.32, -2.76, 2.76, 3.32);
  if (gateRoom > 7 && traffic.some(other => other.velocity.lengthSq() < .72)) options.push(-4.05, 4.05);
  const { puntSpeed, boulderSpeed } = rival.rivalStyle;
  const contest = alongside && !rival.hitRock && rival.speed > 5.2 && rival.inverseMass <= alongside.other.inverseMass && puntSpeed
    ? T.MathUtils.clamp(rival.line + Math.sign(alongside.across) * (puntSpeed * .26), -2.04, 2.04) : null;
  if (contest !== null) options.push(contest);
  if (maneuver) options.push(maneuver.line);
  const planningSpeed = Math.max(4.5, rival.speed, rival.topSpeed * .44);
  const lateralRate = laneChangeRate(rival);
  const reach = rival.bumperRadius + rival.bumperOffset * .45;
  trackPosition(rival.distance, rival.line, routeOffset);
  routeOffset.subVectors(position, routeOffset);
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
  let maneuverReason;
  for (const lane of options) {
    let risk = 0;
    let blocked = 0;
    let tailgating = 0;
    let travel = 0;
    let safeSpeed = rival.topSpeed;
    routeStart.copy(position);
    for (let distance = 1; distance <= 21; distance += 2) {
      const time = distance / planningSpeed;
      const shift = Math.min(lateralRate * time, distance * Math.tan(maxPassAngle));
      const gateAhead = gateRoom - distance;
      const permittedLane = gateAhead > -2 && gateAhead < 5 ? T.MathUtils.clamp(lane, -1.9, 1.9) : lane;
      const sampleLane = rival.line + T.MathUtils.clamp(permittedLane - rival.line, -shift, shift);
      trackPosition(rival.distance + distance, sampleLane, routeEnd);
      routeEnd.addScaledVector(routeOffset, Math.exp(-1.3 * time));
      const dx = routeEnd.x - routeStart.x, dz = routeEnd.z - routeStart.z;
      const lengthSq = dx * dx + dz * dz;
      const offSandward = T.MathUtils.smoothstep(Math.abs(sampleLane) + halfAxle, halfWidth - .13, halfWidth + .13);
      const offRoadward = T.MathUtils.smoothstep(Math.abs(sampleLane) - halfAxle, halfWidth - .13, halfWidth + .13);
      travel += Math.sqrt(lengthSq) / (1 - .10 * (offSandward + offRoadward));
      for (const rock of obstacles) {
        const x = rock.x - routeStart.x, z = rock.z - routeStart.z;
        const t = T.MathUtils.clamp((x * dx + z * dz) / Math.max(lengthSq, .0001), 0, 1);
        const clearance = Math.hypot(x - dx * t, z - dz * t) - rock.radius - reach;
        const shove = canShoveBoulder(rival, rock) && rock !== rival.hitRock;
        const weight = 1.45 - distance / 25;
        risk = Math.max(risk, Math.max(0, .46 - clearance) * weight * (shove ? .12 : 1));
        blocked += Math.max(0, -clearance) * weight * (shove ? .025 : 1);
        if (clearance < .25) {
          const aheadOfCar = Math.max(0, distance - 2) + t * Math.min(distance, 2);
          const passingSpeed = shove ? boulderSpeed
            : T.MathUtils.lerp(2.4, 9.5, T.MathUtils.smoothstep(clearance, -.15, .25));
          // A distant rock influences the line now and speed when it enters braking range.
          const brakingRoom = Math.max(0, aheadOfCar - 1.3);
          safeSpeed = Math.min(safeSpeed, Math.sqrt(passingSpeed ** 2 + 2 * 11 * brakingRoom));
        }
      }
      for (const other of traffic) {
        if (other.autopilot && other.dizzy <= 0 && other.velocity.lengthSq() >= .72) {
          trackPosition(other.distance + other.speed * time, other.line, trafficPoint).add(other.offset);
        } else {
          trafficPoint.copy(other.root.position).addScaledVector(other.velocity, Math.min(time, 1.35));
        }
        const pathLength = Math.sqrt(Math.max(lengthSq, .0001));
        const diffX = trafficPoint.x - routeEnd.x, diffZ = trafficPoint.z - routeEnd.z;
        const lateral = Math.abs(diffX * dz - diffZ * dx) / pathLength;
        const along = (diffX * dx + diffZ * dz) / pathLength;
        const width = rival.bumperRadius + other.bumperRadius + .18;
        const longitudinal = width + rival.bumperOffset + other.bumperOffset + .40;
        if (lateral < width && along > -1.0 && along < longitudinal + .8) {
          const overlap = (1 - lateral / width) * Math.max(0, longitudinal + .8 - Math.abs(along));
          const punt = canPuntCar(rival, other, dx / pathLength, dz / pathLength);
          const heavyPunt = punt && rival.rivalStyle.aggression && other.inverseMass > rival.inverseMass;
          const contactCost = heavyPunt ? .035 : punt ? (other.velocity.lengthSq() < .72 ? .4 : .15) : 1;
          tailgating = Math.max(tailgating, overlap * (1.3 - distance / 24) * contactCost);
        }
      }
      routeStart.copy(routeEnd);
    }
    const recoveryRisk = rival.hitRock
      ? Math.max(0, rival.hitRock.radius + rival.bumperRadius + .32 - Math.abs(lane - blockedLane)) : 0;
    const canContest = lane === contest && blocked < .04 && risk < .26 && tailgating < .32;
    const useManeuver = maneuver && lane === maneuver.line && blocked < .04 && risk < .26 && tailgating < .55;
    const pressure = useManeuver ? maneuver.score
      : canContest ? puntSpeed + Math.min(2.5, alongside.other.inverseMass / rival.inverseMass - 1) : 0;
    const reversingPass = Math.abs(rival.targetLine - rival.line) > .3 && (lane - rival.line) * (rival.targetLine - rival.line) < 0;
    const changeCost = Math.abs(lane - rival.targetLine) * (traffic.length ? .72 : .28);
    const cost = travel * .87 + risk * 12 + blocked * 21 + recoveryRisk * 13 + tailgating * 4.3
      + Math.abs(lane - preferred) * .25 + changeCost + (traffic.length && reversingPass ? 1.05 : 0) - pressure;
    if (cost < best) {
      best = cost;
      target = lane;
      hazard = safeSpeed / rival.topSpeed;
      trafficAhead = tailgating;
      maneuverReason = useManeuver ? maneuver.reason : canContest ? 'side-pressure' : undefined;
    }
  }
  if (Math.abs(target - rival.targetLine) > .65) {
    rival.report?.('line-change', {
      from: +rival.targetLine.toFixed(2), to: +target.toFixed(2),
      reason: rival.hitRock ? 'rock-recovery' : maneuverReason ?? (traffic.length ? 'traffic'
        : Math.abs(target) > 2.3 ? 'sand-cut' : 'corner')
    });
  }
  rival.targetLine = target;
  rival.defendingAgainst = maneuverReason === 'block-pass' ? maneuver.other : null;
  rival.rockPace = Math.min(hazard, 1 - T.MathUtils.clamp(trafficAhead * .33, 0, .68));
}

function rivalDirection(rival, point, line = rival.line) {
  trackPosition(rival.distance + 1.25, line, ahead);
  direction.subVectors(ahead, point).normalize();
}

export const maxRollingCurvature = .55;

export function rollingTurn(turn, distance) {
  const maxTurn = distance * maxRollingCurvature;
  return T.MathUtils.clamp(turn, -maxTurn, maxTurn);
}

function aimRival(rival, point, dt, rollingDistance) {
  rivalDirection(rival, point);
  const target = Math.atan2(-direction.x, -direction.z);
  rival.heading = dt === 0 ? target : rival.heading + angleDelta(target, rival.heading) * (1 - Math.exp(-13 * dt));
  const desiredYaw = rival.heading + rival.passAngle + rival.yawOffset + rival.drift * .48;
  if (dt === 0) rival.root.rotation.y = desiredYaw;
  else rival.root.rotation.y += rollingTurn(angleDelta(desiredYaw, rival.root.rotation.y) * (1 - Math.exp(-19 * dt)), rollingDistance);
}

export function resetRival(rival) {
  resetDriver(rival);
  rival.speed = 0;
  rival.routeLap = 0;
  rival.distance = rival.start;
  rival.line = rival.targetLine = rival.lane;
  rival.laneAngle = rival.passAngle = 0;
  rival.waitingForTraffic = 0;
  rival.defendingAgainst = null;
  rival.reverseBlocker = null;
  rival.drift = 0;
  rival.hitRock = null;
  rival.reverseFor = 0;
  rival.reverseSpeed = 0;
  rival.blockedContacts = 0;
  rival.escapeLine = null;
  rival.escapeRemaining = 0;
  rival.trafficPass = false;
  rival.nudgeTime = 0;
  rival.nudgeLine = rival.line;
  rival.rockPace = 1;
  rival.scanIn = 0;
  trackPosition(rival.distance, rival.line, next);
  rival.root.position.copy(next);
  aimRival(rival, next, 0);
}

export function driveRival(rival, rocks, dt, drivers = []) {
  updateRockRecovery(rival, dt);
  if (rival.airborne) {
    trackPosition(rival.distance, rival.line, probe);
    trackPosition(rival.distance + .45, rival.line, ahead).sub(probe);
    const tangentLength = Math.max(.12, ahead.length());
    rival.distance += Math.max(0, rival.velocity.dot(ahead) * .45 / tangentLength ** 2) * dt;
    if (rival.distance >= trackLength) {
      rival.distance -= trackLength;
      rival.routeLap++;
    }
    coastAirborne(rival, rocks, dt);
    if (!rival.airborne) recoverRivalLanding(rival);
    return;
  }
  if (coastDizzy(rival, rocks, dt)) {
    rival.drift = T.MathUtils.damp(rival.drift, 0, 8, dt);
    rideOverRocks(rival, rocks, dt, 0, 0);
    return;
  }
  if (rival.reverseFor > 0) {
    backOut(rival, rocks, dt);
    return;
  }
  rival.blockedContacts = Math.max(0, rival.blockedContacts - dt * 3);
  const handling = rival.type.handling - 5;
  rival.scanIn -= dt;
  if (rival.escapeLine !== null) {
    rival.targetLine = rival.escapeLine;
    rival.rockPace = 1;
  } else if (rival.nudgeTime > 0) {
    rival.targetLine = rival.nudgeLine;
  } else if (rival.scanIn <= 0) {
    chooseRivalLine(rival, rocks, drivers);
    rival.scanIn = .14 - .025 * handling;
  }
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
  const { cornerBraking, drift: driftBias } = rival.rivalStyle;
  const corner = Math.min((1 - bendDot) * cornerBraking, .46);
  const settled = !rival.airborne && !rival.hitRock && Math.abs(rival.yawRate) < .6 && Math.abs(rival.yawOffset) < .18
    && rival.knock.lengthSq() < 1 && rival.rockPace > .72 && Math.abs(rival.targetLine - rival.line) < .8;
  const drift = settled ? Math.sign(bendAngle)
    * T.MathUtils.smoothstep(Math.abs(bendAngle) * Math.sqrt(driftBias), .13, .52)
    * T.MathUtils.smoothstep(rival.speed, 6.0, 10.1) * driftBias : 0;
  rival.drift = T.MathUtils.damp(rival.drift, drift, settled ? 4.6 : 8, dt);
  const slideAmount = Math.abs(rival.drift);
  const alignment = .38 + .62 * Math.max(0, Math.cos(rival.yawOffset));
  const recovering = rival.hitRock && Math.abs(rival.line - rival.targetLine) > .3;
  const cornerSpeed = 1 - corner * (1 - slideAmount * .30);
  const freeSpeed = rival.topSpeed * .98 * cornerSpeed * alignment * rival.rockPace
    * (recovering ? .29 : 1 - slideAmount * .025);
  const escapePace = rival.escapeLine !== null && Math.abs(rival.line - rival.escapeLine) > .27
    ? (rival.trafficPass ? 4.2 : 1.35) : Infinity;
  const { cap, blocker } = approachSpeed(rival, drivers);
  const stoppedBlocker = blocker && blocker.velocity.lengthSq() < .72;
  let approachCap = cap;
  let nudging = false;
  rival.nudgeTime = Math.max(0, rival.nudgeTime - dt);
  if (stoppedBlocker && rival.trafficPass && rival.escapeLine !== null) {
    // The checked path still needs forward motion to steer around the stopped car.
    approachCap = Math.max(cap, 2.3);
  } else if (stoppedBlocker && rival.nudgeTime > 0) {
    approachCap = Math.max(cap, 2.15);
    nudging = true;
  } else if (stoppedBlocker && cap < 1.3 && rival.speed < 1.7) {
    rival.waitingForTraffic += dt;
    if (rival.waitingForTraffic > .23 && rival.escapeLine === null) {
      const lane = chooseStoppedPass(rival, rocks, drivers);
      if (lane !== null) {
        rival.targetLine = rival.escapeLine = lane;
        rival.escapeRemaining = 7.5;
        rival.trafficPass = true;
        rival.waitingForTraffic = 0;
        approachCap = 2.3;
        rival.report?.('traffic-pass', { behind: blocker.number, sand: Math.abs(lane) > halfWidth });
      } else if (!rival.hitRock && clearForNudge(rival, rocks, direction) &&
        (rival.inverseMass <= blocker.inverseMass * 1.15 || !hasRoomBehind(rival, drivers))) {
        rival.nudgeTime = .58;
        rival.waitingForTraffic = 0;
        const angle = T.MathUtils.clamp((rival.targetLine - rival.line) * .35, -.31, .31);
        const suggested = probe.set(direction.x * Math.cos(angle) + direction.z * Math.sin(angle), 0,
          direction.z * Math.cos(angle) - direction.x * Math.sin(angle));
        rival.nudgeLine = clearForNudge(rival, rocks, suggested) ? rival.targetLine : rival.line;
        rival.targetLine = rival.nudgeLine;
        approachCap = 2.15;
        nudging = true;
        rival.report?.('traffic-nudge', { behind: blocker.number });
      }
    }
    if (rival.waitingForTraffic > .55 && hasRoomBehind(rival, drivers)) {
      rival.reverseFor = .96;
      rival.reverseSpeed = 0;
      rival.reverseBlocker = blocker;
      rival.waitingForTraffic = 0;
      rival.report?.('traffic-back-out', { behind: blocker.number });
      return;
    }
  } else {
    rival.waitingForTraffic = 0;
  }
  const targetSpeed = Math.min(nudging ? Math.max(freeSpeed, 2.15) : freeSpeed, approachCap, escapePace);
  const response = targetSpeed < rival.speed ? 3.8 + handling * .65 : 1.8;
  rival.speed = T.MathUtils.damp(rival.speed, targetSpeed, response, dt);
  const pace = rival.speed * groundSpeedFactor(rival);
  const laneError = rival.targetLine - rival.line;
  const lookAhead = 1.32 + pace * .16;
  const desiredAngle = T.MathUtils.clamp(Math.atan2(laneError, lookAhead), -maxPassAngle, maxPassAngle);
  const steeringResponse = (6.6 + handling * .60) * (rival.airborne ? .37 : 1);
  rival.laneAngle = T.MathUtils.damp(rival.laneAngle, desiredAngle, steeringResponse, dt);
  const lateralLimit = Math.min(laneChangeRate(rival), pace * Math.sin(maxPassAngle));
  const lateralSpeed = T.MathUtils.clamp(pace * Math.sin(rival.laneAngle), -lateralLimit, lateralLimit);
  const laneStep = lateralSpeed * dt;
  const laneMove = laneStep * laneError > 0 ? Math.sign(laneStep) * Math.min(Math.abs(laneStep), Math.abs(laneError)) : 0;
  rival.line += laneMove;
  const sideways = laneMove / dt;
  const forward = Math.sqrt(Math.max(0, pace ** 2 - sideways ** 2));
  if (pace > .08) rival.passAngle = Math.atan2(sideways, forward);
  trackPosition(rival.distance - .40, rival.line, probe);
  trackPosition(rival.distance + .40, rival.line, ahead);
  const laneDistance = T.MathUtils.clamp(ahead.distanceTo(probe) / .80, .57, 1.55);
  const progress = forward * dt / laneDistance;
  rival.distance += progress;
  if (rival.escapeLine !== null) {
    rival.escapeRemaining -= progress;
    if (rival.escapeRemaining <= 0) {
      rival.escapeLine = null;
      rival.trafficPass = false;
    }
  }
  if (rival.distance >= trackLength) {
    rival.distance -= trackLength;
    rival.routeLap++;
  }
  rival.offset.addScaledVector(rival.knock, dt).multiplyScalar(Math.exp(-Math.min(.95, pace * .14) * dt));
  rival.knock.multiplyScalar(Math.exp(-2.2 * dt));
  trackPosition(rival.distance, rival.line, next);
  rivalDirection(rival, next);
  const slideLimit = Math.max(2.17, Math.abs(rival.line));
  const slide = T.MathUtils.clamp(rival.line - rival.drift * .44, -slideLimit, slideLimit) - rival.line;
  const slideX = direction.z * slide, slideZ = -direction.x * slide;
  const { x, z } = rival.root.position;
  const travel = Math.hypot(next.x + slideX + rival.offset.x - x, next.z + slideZ + rival.offset.z - z);
  aimRival(rival, next, dt, Math.min(travel, pace * dt));
  next.x += slideX;
  next.z += slideZ;
  next.add(rival.offset);
  next.y = rival.root.position.y;
  rival.velocity.subVectors(next, rival.root.position).multiplyScalar(1 / dt);
  rival.root.position.copy(next);
  const touchingRock = hitLargeRocks(rival, rocks);
  checkRockStall(rival, touchingRock, dt);
  const steering = T.MathUtils.clamp(bendAngle + rival.laneAngle - rival.drift * .76, -.50, .50);
  for (const wheel of rival.wheels) {
    wheel.spin.rotation.x -= pace * dt / (wheel.radius * rival.scale);
    if (wheel.front) wheel.steer.rotation.y = steering;
  }
  rideOverRocks(rival, rocks, dt, 0, rival.drift * -.075);
}

function recoverRivalLanding(rival) {
  const position = rival.root.position;
  const yaw = rival.root.rotation.y;
  // Only search the current branch, so landing over a crossing keeps route progress.
  let best = Infinity;
  const start = rival.distance;
  for (let step = -6; step <= 6; step++) {
    const meter = start + step * .7;
    trackPosition(meter, 0, probe);
    const distance = (position.x - probe.x) ** 2 + (position.z - probe.z) ** 2;
    if (distance < best) {
      best = distance;
      rival.distance = meter;
    }
  }
  if (rival.distance >= trackLength) {
    rival.distance -= trackLength;
    rival.routeLap++;
  }
  trackPosition(rival.distance, 0, probe);
  trackPosition(rival.distance + .45, 0, ahead).sub(probe).normalize();
  rival.line = T.MathUtils.clamp((position.x - probe.x) * ahead.z - (position.z - probe.z) * ahead.x, -4.4, 4.4);
  trackPosition(rival.distance, rival.line, next);
  rival.offset.subVectors(position, next).setY(0);
  rival.passAngle = rival.laneAngle = rival.drift = 0;
  rival.knock.set(0, 0, 0);
  rival.speed = Math.max(0, rival.velocity.dot(ahead)) / groundSpeedFactor(rival);
  aimRival(rival, next, 0);
  rival.yawOffset = angleDelta(yaw, rival.heading);
  rival.root.rotation.y = yaw;
  rival.scanIn = 0;
}

export function takeOverRival(rival, laps) {
  const { position, rotation } = rival.root;
  const forwardX = -Math.sin(rotation.y), forwardZ = -Math.cos(rotation.y);
  let best = Infinity;
  for (let meter = 0; meter < trackLength; meter += .7) {
    trackPosition(meter, 0, probe);
    trackPosition(meter + .45, 0, ahead).sub(probe).normalize();
    const cost = (position.x - probe.x) ** 2 + (position.z - probe.z) ** 2
      + 4 * (1 - forwardX * ahead.x - forwardZ * ahead.z);
    if (cost >= best) continue;
    best = cost;
    rival.distance = meter;
  }
  rival.routeLap = laps;
  rival.autopilot = true;
  recoverRivalLanding(rival);
}

function backOut(rival, rocks, dt) {
  rival.reverseFor = Math.max(0, rival.reverseFor - dt);
  rival.reverseSpeed = T.MathUtils.damp(rival.reverseSpeed, 2.8, 8, dt);
  rival.laneAngle = T.MathUtils.damp(rival.laneAngle, 0, 8, dt);
  rival.passAngle = T.MathUtils.damp(rival.passAngle, 0, 8, dt);
  trackPosition(rival.distance, rival.line, next);
  rivalDirection(rival, next);
  rival.velocity.copy(direction).multiplyScalar(-rival.reverseSpeed);
  rival.root.position.addScaledVector(rival.velocity, dt);
  rival.distance -= rival.reverseSpeed * dt;
  trackPosition(rival.distance, rival.line, next);
  aimRival(rival, next, dt, rival.reverseSpeed * dt);
  rival.yawOffset *= Math.exp(-4.5 * dt);
  rival.yawRate *= Math.exp(-5 * dt);
  rival.drift = T.MathUtils.damp(rival.drift, 0, 9, dt);
  rival.offset.subVectors(rival.root.position, next);
  rival.offset.y = 0;
  hitLargeRocks(rival, rocks);
  for (const wheel of rival.wheels) {
    wheel.spin.rotation.x += rival.reverseSpeed * dt / (wheel.radius * rival.scale);
    if (wheel.front) wheel.steer.rotation.y = T.MathUtils.damp(wheel.steer.rotation.y, 0, 9, dt);
  }
  rideOverRocks(rival, rocks, dt, 0, 0);
  if (rival.reverseFor === 0) {
    const blocker = rival.reverseBlocker;
    const obstructions = blocker ? [...rocks, {
      x: blocker.root.position.x, z: blocker.root.position.z,
      radius: blocker.bumperRadius + blocker.bumperOffset + .21, height: blockingHeight
    }] : rocks;
    rival.reverseBlocker = null;
    rival.escapeLine = chooseEscapeLine(rival, obstructions);
    rival.escapeRemaining = 9;
    rival.trafficPass = Boolean(blocker);
  }
}

function startRockBackOut(rival) {
  rival.reverseFor = 1.25;
  rival.reverseSpeed = 0;
  rival.blockedContacts = 0;
  rival.rockStallTime = rival.rockContactGrace = 0;
  const { x, z } = rival.root.position;
  rival.report?.('back-out', { x: +x.toFixed(2), z: +z.toFixed(2) });
}

function checkRockStall(rival, touchingRock, dt) {
  rival.rockContactGrace = touchingRock ? .35 : Math.max(0, rival.rockContactGrace - dt);
  if (rival.rockContactGrace === 0 || rival.reverseFor > 0 || rival.dizzy > 0) {
    rival.rockStallTime = rival.rockContactGrace = 0;
    return;
  }
  const { x, z } = rival.root.position;
  const origin = rival.rockStallOrigin;
  // Measure the car after collision separation; its route can advance while it is pinned.
  if (rival.rockStallTime === 0 || (x - origin.x) ** 2 + (z - origin.z) ** 2 > 1) {
    origin.set(x, 0, z);
    rival.rockStallTime = 0;
  }
  rival.rockStallTime += dt;
  if (rival.rockStallTime >= 1.4) startRockBackOut(rival);
}

function clearForNudge(rival, rocks, forward) {
  const { position } = rival.root;
  return rocks.every(rock => {
    if (rock.height < blockingHeight) return true;
    const x = rock.x - position.x, z = rock.z - position.z;
    const ahead = x * forward.x + z * forward.z;
    const side = Math.abs(x * forward.z - z * forward.x);
    return ahead < 0 || ahead > 1.45 + rock.radius || side > rival.bumperRadius + rock.radius + .05;
  });
}

function chooseStoppedPass(rival, rocks, drivers) {
  const gateRoom = distanceToCheckpoint(rival.distance);
  const lanes = gateRoom > 6 ? [...laneOptions, -4.15, -3.30, 3.30, 4.15] : laneOptions;
  const { position } = rival.root;
  const nearby = rocks.filter(rock => rock.height >= blockingHeight
    && (rock.x - position.x) ** 2 + (rock.z - position.z) ** 2 < 13 ** 2);
  for (const other of drivers) {
    if (other === rival || other.root.position.distanceToSquared(position) > 13 ** 2) continue;
    const yaw = other.root.rotation.y;
    const distance = other.velocity.lengthSq() < .72 ? 0 : .30;
    for (const sign of [-1, 1]) nearby.push({
      x: other.root.position.x + Math.sin(yaw) * other.bumperOffset * sign + other.velocity.x * distance,
      z: other.root.position.z + Math.cos(yaw) * other.bumperOffset * sign + other.velocity.z * distance,
      radius: other.bumperRadius
    });
  }
  let best = null, bestCost = Infinity;
  for (const lane of lanes) {
    if (Math.abs(lane - rival.line) < .42) continue;
    let clear = true;
    routeStart.copy(position);
    for (let distance = .7; distance <= 8.5; distance += .7) {
      const shift = distance * Math.tan(maxPassAngle) * .81;
      const goal = gateRoom - distance > -2 && gateRoom - distance < 3.2 ? T.MathUtils.clamp(lane, -1.9, 1.9) : lane;
      const line = rival.line + T.MathUtils.clamp(goal - rival.line, -shift, shift);
      trackPosition(rival.distance + distance, line, routeEnd).addScaledVector(rival.offset, Math.exp(-distance * .55));
      const dx = routeEnd.x - routeStart.x, dz = routeEnd.z - routeStart.z;
      const length = Math.max(.0001, dx * dx + dz * dz);
      if (nearby.some(obstacle => {
        const x = obstacle.x - routeStart.x, z = obstacle.z - routeStart.z;
        const t = T.MathUtils.clamp((x * dx + z * dz) / length, 0, 1);
        const reach = rival.bumperRadius + obstacle.radius + .08;
        // A car already beside the bumper can be left behind without backing up.
        return Math.hypot(x - dx * t, z - dz * t) < Math.min(reach, Math.hypot(x, z) - .025);
      })) {
        clear = false;
        break;
      }
      routeStart.copy(routeEnd);
    }
    const cost = Math.abs(lane - rival.line) + .38 * Math.max(0, Math.abs(lane) - 2.5);
    if (clear && cost < bestCost) {
      bestCost = cost;
      best = lane;
    }
  }
  return best;
}

function chooseEscapeLine(rival, rocks) {
  const options = distanceToCheckpoint(rival.distance) > 12 ? [...laneOptions, -3.32, 3.32] : laneOptions;
  const clearance = rival.bumperRadius + rival.bumperOffset * .42;
  let bestCost = Infinity;
  let best = rival.line;
  for (const lane of options) {
    let cost = Math.abs(lane - rival.line) * .28;
    trackPosition(rival.distance, lane, routeStart);
    for (let distance = 1.5; distance <= 10.5; distance += 1.5) {
      trackPosition(rival.distance + distance, lane, routeEnd);
      const dx = routeEnd.x - routeStart.x, dz = routeEnd.z - routeStart.z;
      const length = dx * dx + dz * dz;
      for (const rock of rocks) {
        if (rock.height < blockingHeight) continue;
        const x = rock.x - routeStart.x, z = rock.z - routeStart.z;
        if (Math.abs(x) > 4 || Math.abs(z) > 4) continue;
        const t = T.MathUtils.clamp((x * dx + z * dz) / Math.max(length, .0001), 0, 1);
        const overlap = rock.radius + clearance + .23 - Math.hypot(x - dx * t, z - dz * t);
        if (overlap > 0) cost += 20 * overlap;
      }
      routeStart.copy(routeEnd);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = lane;
    }
  }
  return best;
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
  const yaw = driver.root.rotation.y;
  driver.rollRate -= (axis.x * Math.cos(yaw) - axis.z * Math.sin(yaw)) * strength * .43;
  driver.pitchRate -= (axis.x * Math.sin(yaw) + axis.z * Math.cos(yaw)) * strength * .23;
  driver.heaveRate += Math.min(.95, Math.abs(strength) * .095);
  driver.yawRate = T.MathUtils.clamp(driver.yawRate + lever * strength * inverseYawInertia, -9, 9);
}

function separate(driver, axis, distance) {
  driver.root.position.addScaledVector(axis, distance);
  driver.contactOffset.addScaledVector(axis, -distance).clampLength(0, .48);
  if (driver.autopilot) driver.offset.addScaledVector(axis, distance);
}

export function coastDizzy(driver, rocks, dt) {
  if (driver.dizzy <= 0) return false;
  const moving = driver.autopilot ? T.MathUtils.smoothstep(Math.hypot(driver.velocity.x, driver.velocity.z), .12, 1.8) : 1;
  const rotation = driver.yawRate * moving * dt;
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
  tickDizzy(driver, dt);
  return true;
}

function tickDizzy(driver, dt) {
  driver.dizzy = Math.max(0, driver.dizzy - dt);
  if (driver.dizzy === 0) driver.report?.('stun-end', {});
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
export function bumpCars(a, b, moveA = true, moveB = true, onImpact) {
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
  if (moveA) separate(a, normal, penetration * a.inverseMass);
  if (moveB) separate(b, normal, -penetration * b.inverseMass);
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
  if (closing < -.55) {
    contact.y = (pa.y + pb.y) * .5;
    onImpact?.(contact, -closing, pushA === pushB ? null : pushA > pushB ? a : b, normal);
  }
  if (moveA) applyImpact(a, normal, impulse * responseA, leverA);
  if (moveB) applyImpact(b, normal, -impulse * responseB, leverB);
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
  if (!hitSide) return false;
  armA.set(hitSide * ax - normal.x * bumperRadius, 0, hitSide * az - normal.z * bumperRadius);
  const lever = turnArm(armA, normal);
  const inward = Math.max(0, (hitRock.motion?.velocity.dot(normal) ?? 0) - driver.velocity.dot(normal));
  const impact = Math.max(inward, inward - driver.yawRate * lever);
  separate(driver, normal, penetration);
  if (impact <= .08) return true;
  if (impact > .35) {
    hitRock.onImpact?.(driver);
    if (driver.onObstacleImpact) {
      contact.set(hitRock.x + hitRock.radius * normal.x, position.y, hitRock.z + hitRock.radius * normal.z);
      driver.onObstacleImpact(hitRock, impact, contact, normal);
    }
  }
  const shove = driver.autopilot && !driver.airborne && !driver.reverseFor && !driver.hitRock && hitSide < 0
    && Math.sin(yaw) * normal.x + Math.cos(yaw) * normal.z > .48 && canShoveBoulder(driver, hitRock);
  const loss = strikeBoulder(hitRock, normal, driver.inverseMass, inward);
  const retainedImpact = inward > .08 ? impact * Math.min(1, loss / inward) : impact;
  driver.velocity.addScaledVector(normal, loss).multiplyScalar(shove ? .94 : .69);
  driver.yawRate = T.MathUtils.clamp(driver.yawRate + lever * retainedImpact * 2.45, -7, 7);
  driver.hopSpeed = Math.min(driver.hopSpeed, 0);
  const sameRock = driver.lastStunRock === hitRock;
  const threshold = dizzyThreshold + Math.max(0, driver.type.mass - vehicleTypes.standard.mass) * 1.25;
  const stun = (shove ? retainedImpact : inward) >= threshold && !sameRock && driver.dizzy === 0 && driver.rockCooldown === 0;
  if (stun) {
    driver.dizzy = Math.min(3, .40 + (inward - threshold) * .33);
    driver.rockCooldown = driver.dizzy + 2.6;
    driver.lastStunRock = hitRock;
  }
  if (stun || (inward > .35 && (driver.lastLoggedRock !== hitRock || driver.rockLogDelay === 0))) {
    driver.report?.(hitRock.sponsor ? 'sponsor-hit' : 'rock-hit', {
      x: +hitRock.x.toFixed(2), z: +hitRock.z.toFixed(2), speed: +(inward * 3.6).toFixed(1),
      ...(hitRock.motion && { rollSpeed: +(hitRock.motion.velocity.length() * 3.6).toFixed(1) }),
      stun: stun ? +driver.dizzy.toFixed(2) : 0,
      outcome: stun ? 'stunned' : shove ? 'boulder-punt' : sameRock ? 'same-rock' : driver.rockCooldown ? 'recovering' : 'light-contact'
    });
    driver.lastLoggedRock = hitRock;
    driver.rockLogDelay = .65;
  }
  if (driver.autopilot) {
    driver.hitRock = shove && !stun ? null : hitRock;
    driver.knock.set(0, 0, 0);
    driver.speed = Math.min(driver.speed, driver.velocity.length());
    driver.scanIn = 0;
    if (!shove && driver.reverseFor === 0 && inward > .32 && ++driver.blockedContacts >= 4) {
      startRockBackOut(driver);
    }
  }
  return true;
}
