import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Scene, Vector3 } from 'three';

globalThis.location = { search: '?track=stoneback' };
const { bumpCars, driveRival, makeDriver, resetRival, maxRollingCurvature } = await import('../src/driving.js');
const { makeParking } = await import('../src/parking.js');
const { angleDelta } = await import('../src/race-presentation.js');
const { finishMeter, isOnTrack } = await import('../src/track.js');
const { vehicleTypes } = await import('../src/vehicle-types.js');

const dt = 1 / 120;

function makeFinisher() {
  const driver = {
    root: new Group(), body: new Group(), wheels: [], scale: .47, bumperRadius: .77, bumperOffset: .42,
    autopilot: true, start: finishMeter + .05, lane: 1.05, inverseMass: 1, rivalStyle: { puntSpeed: 3.2 },
    velocity: new Vector3(), knock: new Vector3(), offset: new Vector3(), contactOffset: new Vector3(),
    rideVelocity: new Vector3(), rideAcceleration: new Vector3(), rockStallOrigin: new Vector3()
  };
  driver.root.add(driver.body);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const steer = new Group();
      steer.position.set(x, 0, z);
      driver.root.add(steer);
      driver.wheels.push({ steer, spin: new Group(), falling: new Group(), front: z < 0, radius: .4, baseHeight: 0 });
    }
  }
  resetRival(driver);
  driver.root.rotation.y = -94 * Math.PI / 180;
  driver.velocity.set(-Math.sin(driver.root.rotation.y), 0, -Math.cos(driver.root.rotation.y)).multiplyScalar(13.5);
  return driver;
}

function parkAndCheckSteering(parking, driver) {
  for (let frame = 0; frame < 5 / dt && !parking.isParked(driver); frame++) {
    const { x, z } = driver.root.position;
    const yaw = driver.root.rotation.y;
    parking.step(driver, dt);
    const dx = driver.root.position.x - x, dz = driver.root.position.z - z;
    const travel = Math.hypot(dx, dz);
    assert.ok(Math.abs(angleDelta(driver.root.rotation.y, yaw)) <= maxRollingCurvature * travel + 1e-8);
    if (travel > 1e-8) {
      const travelYaw = Math.atan2(-dx, -dz);
      assert.ok(Math.abs(angleDelta(travelYaw, driver.root.rotation.y)) < .1, 'car follows the parking bend nose first');
    }
  }
  assert.ok(parking.isParked(driver));
  assert.equal(isOnTrack(driver.root.position.x, driver.root.position.z), false);
}

test('a Stoneback finisher rolls through the parking turn without sliding sideways', () => {
  const driver = makeFinisher();
  parkAndCheckSteering(makeParking([], [driver]), driver);
});

test('a blocked finisher holds its heading and resumes parking when the path clears', () => {
  const driver = makeFinisher();
  const drivers = [driver];
  const parking = makeParking([], drivers);
  for (let frame = 0; frame < 20; frame++) parking.step(driver, dt);

  const position = driver.root.position.clone();
  const yaw = driver.root.rotation.y;
  const blocker = { root: new Group(), bumperRadius: driver.bumperRadius, inverseMass: .5 };
  blocker.root.position.copy(position).addScaledVector(new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), 1.6);
  drivers.push(blocker);
  for (let frame = 0; frame < 30; frame++) {
    parking.step(driver, dt);
    assert.equal(driver.root.position.x, position.x);
    assert.equal(driver.root.position.z, position.z);
    assert.equal(driver.root.rotation.y, yaw);
  }

  drivers.pop();
  parkAndCheckSteering(parking, driver);
});

test('a finisher punts a lighter car that enters its parking path', () => {
  const driver = makeFinisher();
  const drivers = [driver];
  const parking = makeParking([], drivers);
  for (let frame = 0; frame < 20; frame++) parking.step(driver, dt);

  const blocker = makeFinisher();
  blocker.inverseMass = 2;
  blocker.velocity.set(0, 0, 0);
  const yaw = driver.root.rotation.y;
  const forward = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  blocker.root.rotation.y = yaw;
  blocker.root.position.copy(driver.root.position).addScaledVector(forward, 2.65);
  drivers.push(blocker);
  for (let frame = 0; frame < 1 / dt && blocker.velocity.dot(forward) < .5; frame++) {
    parking.step(driver, dt);
    bumpCars(driver, blocker);
  }
  assert.ok(blocker.velocity.dot(forward) >= .5);
});

test('a rival punts at close range and passes when there is room to change lanes', () => {
  for (const { gap, speed, shouldPunt } of [{ gap: 3.1, speed: 3, shouldPunt: true }, { gap: 8, speed: 7, shouldPunt: false }]) {
    const rival = makeFinisher();
    Object.assign(rival, {
      start: finishMeter + 8, lane: 0, topSpeed: 14.6, type: { handling: 5 },
      rivalStyle: { puntSpeed: 3.2, cornerBraking: 1.85, drift: 1 }
    });
    resetRival(rival);
    rival.speed = speed;
    rival.velocity.set(speed, 0, 0);

    const blocker = makeFinisher();
    blocker.inverseMass = 2;
    blocker.velocity.set(0, 0, 0);
    blocker.root.rotation.y = rival.root.rotation.y;
    blocker.root.position.copy(rival.root.position);
    blocker.root.position.x += gap;
    const drivers = [rival, blocker];
    let impact = 0;
    for (let frame = 0; frame < 3 / dt && rival.root.position.x < blocker.root.position.x + 3; frame++) {
      driveRival(rival, [], dt, drivers);
      bumpCars(rival, blocker, true, true, (_position, closingSpeed) => { impact = Math.max(impact, closingSpeed); });
      blocker.root.position.addScaledVector(blocker.velocity, dt);
      blocker.velocity.multiplyScalar(Math.exp(-4.9 * dt));
    }
    assert.ok(rival.root.position.x > blocker.root.position.x + 3);
    assert.equal(impact > .55, shouldPunt);
  }
});

function makeTrafficCar(type, distance, lane, speed) {
  // The driving test only needs the model geometry and wheel transforms.
  const context = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }) }, {
    get: (target, key) => target[key] ?? (() => {})
  });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  let driver;
  try {
    driver = makeDriver(new Scene(), '18', .47, undefined, type);
  } finally {
    delete globalThis.document;
  }
  Object.assign(driver, { autopilot: true, start: finishMeter + 28 + distance, lane });
  resetRival(driver);
  driver.speed = speed;
  driver.velocity.set(speed, 0, 0);
  return driver;
}

test('a heavy lines up a punt, blocks a closing speedster, and rams alongside', () => {
  const scenarios = [
    { gap: 7, lane: 1.65, speed: 5, reason: 'rear-punt' },
    { gap: -7, lane: 1.65, speed: 13, reason: 'block-pass' },
    { gap: -.5, lane: 1.75, speed: 9.5, reason: 'side-ram' }
  ];
  for (const { gap, lane, speed, reason } of scenarios) {
    const heavy = makeTrafficCar(vehicleTypes.heavy, 0, 0, 9);
    const speedster = makeTrafficCar(vehicleTypes.speedster, gap, lane, speed);
    let decision;
    heavy.report = (event, data) => { if (event === 'line-change') decision = data.reason; };
    driveRival(heavy, [], dt, [heavy, speedster]);
    assert.equal(decision, reason);
    assert.ok(Math.abs(heavy.targetLine - lane) < .1);

    if (reason !== 'block-pass') {
      let closingSpeed = 0;
      for (let frame = 0; frame < 2 / dt && closingSpeed === 0; frame++) {
        speedster.root.position.addScaledVector(speedster.velocity, dt);
        driveRival(heavy, [], dt, [heavy, speedster]);
        bumpCars(heavy, speedster, true, true, (_position, impact) => { closingSpeed = impact; });
      }
      assert.ok(closingSpeed > .55, `heavy makes contact during ${reason}`);
      assert.ok(speedster.knock.length() > heavy.knock.length() * 2, 'the speedster absorbs most of the velocity change');
    }
  }
});

test('every AI class defends against a closing rival before overlap', () => {
  for (const type of Object.values(vehicleTypes)) {
    const defender = makeTrafficCar(type, 0, -.5, 9);
    const chaser = makeTrafficCar(vehicleTypes.speedster, -8, 1.5, 13);
    const drivers = [defender, chaser];
    driveRival(defender, [], dt, drivers);
    assert.ok(defender.targetLine > 1.3, 'defender covers the approaching lane');
    for (let frame = 0; frame < .5 / dt; frame++) {
      chaser.root.position.addScaledVector(chaser.velocity, dt);
      driveRival(defender, [], dt, drivers);
    }
    assert.ok(defender.line > .25, `defender moves into the approaching lane (mass ${type.mass}, line ${defender.line})`);

    const sideBySide = makeTrafficCar(type, 0, -.5, 9);
    chaser.root.position.x = sideBySide.root.position.x;
    if (type !== vehicleTypes.heavy) {
      driveRival(sideBySide, [], dt, [sideBySide, chaser]);
      assert.ok(sideBySide.targetLine < .5, 'defensive blocking ends once the opponent is alongside');
    }
  }
});
