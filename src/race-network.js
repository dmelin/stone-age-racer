import { angleDelta } from './race-presentation.js';
import { validCar } from './race-protocol.js';

export function connectRoom(request, handlers) {
  const address = new URL('/race', location.href);
  address.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(address);
  let closed = false;
  let sentAt;
  const send = message => {
    if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 64 * 1024) {
      socket.send(JSON.stringify(message));
      return true;
    }
    return false;
  };
  socket.addEventListener('open', () => {
    sentAt = Date.now();
    send(request);
  });
  socket.addEventListener('message', ({ data }) => {
    if (closed) return;
    const message = JSON.parse(data);
    if (message.type === 'welcome') message.clockOffset = message.now - (sentAt + Date.now()) / 2;
    handlers[message.type]?.(message);
  });
  socket.addEventListener('close', () => { if (!closed) handlers.closed(); });
  return {
    send,
    close() {
      closed = true;
      socket.close();
    }
  };
}

export function carState({ driver, progress, finishedAt, lapTiming }, impacts) {
  const { root, body, velocity, wheels } = driver;
  const pose = [
    root.position.x, root.position.y, root.position.z, root.rotation.y,
    velocity.x, velocity.y, velocity.z, driver.yawRate,
    body.position.y, body.rotation.x, body.rotation.z,
    wheels.find(wheel => wheel.front).steer.rotation.y, driver.dizzy, Number(driver.airborne),
    ...wheels.map(wheel => wheel.steer.position.y)
  ];
  return {
    pose,
    progress: [progress.nextGate, progress.laps, Number(progress.started)],
    finish: finishedAt ?? null,
    ...(lapTiming && { lapTiming }),
    ...(driver.raceStats && { stats: driver.raceStats.totals }),
    ...(impacts?.length && { impacts })
  };
}

export function receiveCar(driver, state) {
  if (!validCar(state)) return;
  driver.remotePose = state.pose;
  driver.remoteAge = 0;
  const { x, y, z } = driver.root.position;
  if (Math.hypot(x - state.pose[0], y - state.pose[1], z - state.pose[2]) > 5) {
    driver.root.position.fromArray(state.pose);
    driver.root.rotation.y = state.pose[3];
  }
}

export function advanceRemoteCar(driver, dt) {
  if (!driver.remotePose) return;
  const [x, y, z, yaw, vx, vy, vz, yawRate, heave, pitch, roll, steer, dizzy, airborne, ...heights] = driver.remotePose;
  const { root, body, wheels } = driver;
  driver.remoteAge += dt;
  const age = Math.min(driver.remoteAge, .12);
  const blend = 1 - Math.exp(-24 * dt);
  // Remote poses send height snapshots, so estimate the descent from the height correction.
  const touchdown = driver.airborne && !airborne
    ? { x: vx, z: vz, downwardSpeed: Math.max(1.15, (root.position.y - y) * blend / dt) }
    : null;
  root.position.x += (x + vx * age - root.position.x) * blend;
  root.position.y += (y - root.position.y) * blend;
  root.position.z += (z + vz * age - root.position.z) * blend;
  root.rotation.y += angleDelta(yaw, root.rotation.y) * blend;
  driver.yawRate = yawRate;
  driver.dizzy = dizzy;
  driver.airborne = Boolean(airborne);
  if (touchdown) driver.onLanding?.(touchdown);
  if (driver.remoteAge < .3) driver.velocity.set(vx, vy, vz);
  else driver.velocity.set(0, 0, 0);
  body.position.y += (heave - body.position.y) * blend;
  body.rotation.x += (pitch - body.rotation.x) * blend;
  body.rotation.z += (roll - body.rotation.z) * blend;
  const longitudinal = -driver.velocity.x * Math.sin(root.rotation.y) - driver.velocity.z * Math.cos(root.rotation.y);
  wheels.forEach((wheel, index) => {
    if (wheel.front) wheel.steer.rotation.y += (steer - wheel.steer.rotation.y) * blend;
    wheel.steer.position.y += (heights[index] - wheel.steer.position.y) * blend;
    wheel.spin.rotation.x -= longitudinal * dt / (wheel.radius * driver.scale);
    if (touchdown) driver.onWheelTouchdown?.(wheel, touchdown);
  });
}
