import * as T from 'three';
import { makeArches, makeLapTracker, recordCrossing } from './checkpoints.js';
import { bumpCars, driveRival, groundSpeedFactor, hitLargeRocks, makeDriver, resetDriver, resetRival, rideOverRocks, steerPlayer } from './driving.js';
import { makeGround } from './ground.js';
import { containBuggy, makeTrack, startingYaw, trackPosition } from './track.js';
import { makeFocus } from './focus.js';
import { makeWheelSpray } from './wheel-spray.js';
import { vehicleTypes } from './vehicle-types.js';
import './style.css';

const buggyScale = .47;
const gridDistance = -4.7;
const rivalGridDistance = -2.0;
const playerEnabled = false;
const status = document.querySelector('#status');

function start() {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  document.querySelector('#viewport').appendChild(renderer.domElement);

  const scene = new T.Scene();
  scene.background = new T.Color(0xbf9a63);
  scene.fog = new T.FogExp2(0xc5a77d, .013);
  scene.add(new T.HemisphereLight(0xffefd6, 0x876954, 2.05));
  const sun = new T.DirectionalLight(0xffe6c1, 3.0);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: .5, far: 53 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -.00022;
  sun.shadow.normalBias = .026;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);

  const rocks = makeGround(scene);
  makeTrack(scene);
  rocks.push(...makeArches(scene));
  const buggy = playerEnabled ? makeDriver(scene, '23', buggyScale) : null;
  const rivals = [
    { ...makeDriver(scene, '18', buggyScale, ['#826744', '#ddc28a', '#796449']), lane: -1.85 },
    { ...makeDriver(scene, '07', buggyScale, ['#438a8a', '#8fd3c4', '#386867'], vehicleTypes.speedster), lane: 0 },
    { ...makeDriver(scene, '42', buggyScale, ['#8c6b9f', '#c4a0d4', '#674967'], vehicleTypes.heavy), lane: 1.85 }
  ];
  for (const rival of rivals) {
    rival.start = rivalGridDistance;
    rival.autopilot = true;
  }
  const drivers = buggy ? [buggy, ...rivals] : rivals;
  document.querySelector('main').classList.toggle('spectating', !buggy);
  document.querySelector('[data-racer="23"]').hidden = !buggy;
  const raceRows = document.querySelectorAll('.standings tbody tr:not([hidden])');
  const spray = makeWheelSpray(scene, drivers);
  const entries = drivers.map((driver, i) => ({
    driver, cells: raceRows[i].cells, progress: null
  }));
  const camera = new T.PerspectiveCamera(38, 1, .2, 100);
  const focus = makeFocus(renderer, camera);
  const follow = new T.Vector3();
  const cameraOffset = new T.Vector3(8, 29, 17);
  const sunOffset = new T.Vector3(-6, 13, -5);
  const aim = new T.Vector3();
  const world = new T.Vector3();

  const stamp = new T.Object3D();
  const markGeometry = new T.PlaneGeometry(1, 1);
  markGeometry.rotateX(-Math.PI / 2);
  const marks = new T.InstancedMesh(markGeometry, new T.MeshBasicMaterial({
    color: 0x735136, transparent: true, opacity: .14, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1
  }), 700);
  marks.frustumCulled = false;
  scene.add(marks);

  const keyboard = new Set();
  const pointers = new Map();
  const controlKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyR', 'KeyF']);
  const held = (...codes) => codes.some(code => keyboard.has(code) || [...pointers.values()].includes(code));
  const focusButton = document.querySelector('#focus');
  const spectateButton = document.querySelector('#spectate');
  spectateButton.hidden = Boolean(buggy);
  const focusText = document.querySelector('#focus-text');
  const speedText = document.querySelector('#speed');
  const meter = document.querySelector('#meter-fill');
  let blur = true;
  let markCursor = 0;
  const trailDistances = new Map();
  let shownSpeed = -1;
  let accumulator = 0;
  let speedFactor = 1;
  let watchedIndex = 0;
  const watched = () => buggy ?? rivals[watchedIndex];

  function reset() {
    if (buggy) {
      resetDriver(buggy);
      trackPosition(gridDistance, 0, buggy.root.position);
      buggy.root.rotation.y = startingYaw;
    }
    for (const rival of rivals) resetRival(rival);
    for (const entry of entries) entry.progress = makeLapTracker(entry.driver.root.position);
    speedFactor = 1;
    follow.copy(watched().root.position);
    marks.count = 0;
    markCursor = 0;
    trailDistances.clear();
    spray.reset();
  }

  function toggleFocus() {
    blur = !blur;
    focusButton.setAttribute('aria-pressed', String(blur));
    focusText.textContent = blur ? 'Tilt-shift on' : 'Tilt-shift off';
  }

  function watchNext() {
    watchedIndex = (watchedIndex + 1) % rivals.length;
    spectateButton.textContent = 'Watching ' + entries[watchedIndex].cells[0].textContent;
    follow.copy(watched().root.position);
    shownSpeed = -1;
  }

  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!buggy && event.code === 'KeyC') {
      if (!event.repeat) watchNext();
      return;
    }
    if (!controlKeys.has(event.code) || (!buggy && event.code !== 'KeyR' && event.code !== 'KeyF')) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    keyboard.add(event.code);
    if (event.repeat) return;
    if (event.code === 'KeyR') reset();
    if (event.code === 'KeyF') toggleFocus();
  });
  window.addEventListener('keyup', event => keyboard.delete(event.code));
  window.addEventListener('blur', () => {
    keyboard.clear();
    pointers.clear();
  });
  for (const button of document.querySelectorAll('[data-drive]')) {
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, button.dataset.drive);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => pointers.delete(event.pointerId));
    }
  }
  focusButton.addEventListener('click', event => {
    toggleFocus();
    if (event.detail) focusButton.blur();
  });
  spectateButton.addEventListener('click', watchNext);
  document.querySelector('#reset').addEventListener('click', event => {
    reset();
    if (event.detail) event.currentTarget.blur();
  });

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = camera.aspect < .85 ? 50 : 38;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    focus.resize();
    spray.resize(renderer);
  }
  window.addEventListener('resize', resize);

  function leaveTrail(driver, speed, skidding, dt) {
    const distanceSinceMark = (trailDistances.get(driver) ?? 0) + speed * dt;
    trailDistances.set(driver, distanceSinceMark);
    if (speed < 2.2 || distanceSinceMark < .33) return;
    const length = Math.min(distanceSinceMark, .38);
    trailDistances.set(driver, 0);
    for (const wheel of driver.wheels) {
      if (wheel.front) continue;
      wheel.steer.getWorldPosition(world);
      stamp.position.set(world.x, .011, world.z);
      stamp.rotation.y = driver.root.rotation.y;
      stamp.scale.set((skidding ? .47 : .28) * buggyScale, 1, length + .08);
      stamp.updateMatrix();
      marks.setMatrixAt(markCursor, stamp.matrix);
      marks.count = Math.min(marks.count + 1, marks.instanceMatrix.count);
      markCursor = (markCursor + 1) % marks.instanceMatrix.count;
    }
    marks.instanceMatrix.needsUpdate = true;
  }

  function step(dt) {
    let handling;
    let throttle = 0;
    let drifting = false;
    if (buggy) {
      throttle = Number(held('KeyW', 'ArrowUp')) - Number(held('KeyS', 'ArrowDown'));
      const turn = Number(held('KeyA', 'ArrowLeft')) - Number(held('KeyD', 'ArrowRight'));
      drifting = held('Space');
      handling = steerPlayer(buggy, throttle, turn, drifting, dt);
      speedFactor = groundSpeedFactor(buggy);
      buggy.root.position.addScaledVector(buggy.velocity, dt * speedFactor);
      hitLargeRocks(buggy, rocks);
    }
    for (const rival of rivals) driveRival(rival, rocks, dt);
    for (let i = 0; i < drivers.length; i++) {
      for (let j = i + 1; j < drivers.length; j++) bumpCars(drivers[i], drivers[j]);
    }
    if (buggy) {
      const { longitudinal, lateral, turnResponse } = handling;
      containBuggy(buggy.root.position, buggy.velocity, 1.65 * buggyScale);
      rideOverRocks(buggy, rocks, dt, throttle * turnResponse * .025, buggy.steering * turnResponse * (drifting ? -.073 : -.045));
      for (const wheel of buggy.wheels) {
        if (wheel.front) wheel.steer.rotation.y = buggy.steering * .52;
        wheel.spin.rotation.x -= longitudinal * dt * speedFactor / (wheel.radius * buggyScale);
      }
      leaveTrail(buggy, buggy.velocity.length() * speedFactor, drifting || Math.abs(lateral) > 1.3, dt);
      spray.emit(buggy, speedFactor, drifting, dt);
    }
    for (const { driver, progress } of entries) recordCrossing(progress, driver.root.position);
    for (const rival of rivals) {
      const sliding = Math.abs(rival.drift) > .22;
      if (sliding) leaveTrail(rival, rival.velocity.length(), true, dt);
      else trailDistances.delete(rival);
      spray.emit(rival, 1, sliding, dt);
    }
    spray.step(dt);
  }

  let previous = performance.now();
  function frame(now) {
    const dt = Math.min((now - previous) / 1000, .05);
    previous = now;
    accumulator += dt;
    while (accumulator >= 1 / 120) {
      step(1 / 120);
      accumulator -= 1 / 120;
    }
    spray.upload();
    const cameraTarget = watched();
    const cameraSpeedFactor = buggy ? speedFactor : 1;
    aim.copy(cameraTarget.root.position).addScaledVector(cameraTarget.velocity, .17 * cameraSpeedFactor);
    follow.lerp(aim, 1 - Math.exp(-4.3 * dt));
    camera.position.copy(follow).add(cameraOffset);
    aim.copy(follow);
    aim.y = 1.85;
    camera.lookAt(aim);
    sun.target.position.copy(follow);
    sun.position.copy(follow).add(sunOffset);

    const speed = Math.round(cameraTarget.velocity.length() * cameraSpeedFactor * 3.6);
    if (speed !== shownSpeed) {
      speedText.textContent = String(speed).padStart(2, '0');
      meter.style.transform = 'scaleX(' + Math.min(1, speed / (cameraTarget.topSpeed * 3.6)) + ')';
      shownSpeed = speed;
    }
    for (const { cells, progress } of entries) {
      const next = progress.nextGate === 0 && progress.started ? 'FIN' : String(progress.nextGate + 1);
      if (cells[1].textContent !== next) cells[1].textContent = next;
      const laps = String(progress.laps);
      if (cells[2].textContent !== laps) cells[2].textContent = laps;
    }
    focus.draw(scene, blur);
  }

  reset();
  resize();
  frame(previous);
  status.hidden = true;
  renderer.setAnimationLoop(frame);
}

try {
  start();
} catch (error) {
  console.error(error);
  status.textContent = 'The proving ground needs WebGL 2. Try a browser with hardware acceleration enabled.';
}
