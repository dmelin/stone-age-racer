import * as T from 'three';
import { randomFrom } from './buggy.js';
import { makeArches, makeLapTracker, recordCrossing } from './checkpoints.js';
import { bumpCars, driveRival, groundSpeedFactor, hitLargeRocks, makeDriver, resetDriver, resetRival, rideOverRocks } from './driving.js';
import { makeGround } from './ground.js';
import { containBuggy, makeTrack, startingYaw, trackPosition } from './track.js';
import { makeFocus } from './focus.js';
import './style.css';

const maxSpeed = 15.5;
const buggyScale = .47;
const gridDistance = -3.4;
const random = randomFrom(23);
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
  const buggy = makeDriver(scene, '23', buggyScale);
  const rivals = [
    { ...makeDriver(scene, '07', buggyScale, ['#438a8a', '#8fd3c4', '#386867']), lane: -1.85, start: gridDistance + 1.5, cruise: 11.9 },
    { ...makeDriver(scene, '42', buggyScale, ['#8c6b9f', '#c4a0d4', '#674967']), lane: 1.85, start: gridDistance + 1.8, cruise: 12.6 }
  ];
  const entries = [buggy, ...rivals].map((driver, i) => ({
    driver, cells: document.querySelectorAll('.standings tbody tr')[i].cells, progress: null
  }));
  const camera = new T.PerspectiveCamera(38, 1, .2, 100);
  const focus = makeFocus(renderer, camera);
  const follow = new T.Vector3();
  const cameraOffset = new T.Vector3(8, 29, 17);
  const sunOffset = new T.Vector3(-6, 13, -5);
  const aim = new T.Vector3();
  const velocity = buggy.velocity;
  const forward = new T.Vector3();
  const right = new T.Vector3();
  const world = new T.Vector3();

  const stamp = new T.Object3D();
  const markGeometry = new T.PlaneGeometry(1, 1);
  markGeometry.rotateX(-Math.PI / 2);
  const marks = new T.InstancedMesh(markGeometry, new T.MeshBasicMaterial({
    color: 0x735136, transparent: true, opacity: .14, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1
  }), 700);
  marks.frustumCulled = false;
  scene.add(marks);

  const dustCanvas = document.createElement('canvas');
  dustCanvas.width = dustCanvas.height = 32;
  const dustContext = dustCanvas.getContext('2d');
  const puff = dustContext.createRadialGradient(16, 16, 0, 16, 16, 16);
  puff.addColorStop(0, '#fff0d6ed');
  puff.addColorStop(.4, '#fff0d6a0');
  puff.addColorStop(1, '#fff0d600');
  dustContext.fillStyle = puff;
  dustContext.fillRect(0, 0, 32, 32);
  const dustMap = new T.CanvasTexture(dustCanvas);
  dustMap.colorSpace = T.SRGBColorSpace;
  const dust = Array.from({ length: 60 }, () => {
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: dustMap, color: 0xd4ad77, depthWrite: false, transparent: true }));
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, life: 0, dx: 0, dz: 0 };
  });

  const keyboard = new Set();
  const pointers = new Map();
  const controlKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyR', 'KeyF']);
  const held = (...codes) => codes.some(code => keyboard.has(code) || [...pointers.values()].includes(code));
  const focusButton = document.querySelector('#focus');
  const focusText = document.querySelector('#focus-text');
  const speedText = document.querySelector('#speed');
  const meter = document.querySelector('#meter-fill');
  let blur = true;
  let yaw = startingYaw;
  let steer = 0;
  let markCursor = 0;
  let dustCursor = 0;
  let distanceSinceMark = 0;
  let shownSpeed = -1;
  let accumulator = 0;
  let speedFactor = 1;

  function reset() {
    resetDriver(buggy);
    for (const rival of rivals) resetRival(rival);
    trackPosition(gridDistance, 0, buggy.root.position);
    for (const entry of entries) entry.progress = makeLapTracker(entry.driver.root.position);
    yaw = startingYaw;
    steer = 0;
    speedFactor = 1;
    buggy.root.rotation.y = yaw;
    follow.copy(buggy.root.position);
    marks.count = 0;
    markCursor = 0;
    dustCursor = 0;
    distanceSinceMark = 0;
    for (const particle of dust) {
      particle.life = 0;
      particle.sprite.visible = false;
    }
  }

  function toggleFocus() {
    blur = !blur;
    focusButton.setAttribute('aria-pressed', String(blur));
    focusText.textContent = blur ? 'Tilt-shift on' : 'Tilt-shift off';
  }

  window.addEventListener('keydown', event => {
    if (!controlKeys.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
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
  }
  window.addEventListener('resize', resize);

  function leaveTrail(speed, slip, drifting, dt) {
    distanceSinceMark += speed * dt;
    if (speed < 2.2 || distanceSinceMark < .33) return;
    const length = Math.min(distanceSinceMark, .38);
    distanceSinceMark = 0;
    for (const wheel of buggy.wheels) {
      if (wheel.front) continue;
      wheel.steer.getWorldPosition(world);
      const skidding = drifting || slip > 1.3;
      stamp.position.set(world.x, .011, world.z);
      stamp.rotation.y = yaw;
      stamp.scale.set((skidding ? .47 : .28) * buggyScale, 1, length + .08);
      stamp.updateMatrix();
      marks.setMatrixAt(markCursor, stamp.matrix);
      marks.count = Math.min(marks.count + 1, marks.instanceMatrix.count);
      markCursor = (markCursor + 1) % marks.instanceMatrix.count;
      if (random() < (skidding ? .93 : .32)) {
        const particle = dust[dustCursor];
        dustCursor = (dustCursor + 1) % dust.length;
        particle.life = 1;
        particle.dx = (random() - .5) * 1.1 + velocity.x * .10;
        particle.dz = (random() - .5) * 1.1 + velocity.z * .10;
        particle.sprite.visible = true;
        particle.sprite.scale.setScalar(.43 * buggyScale);
        particle.sprite.material.opacity = .42;
        particle.sprite.position.set(world.x, .23 * buggyScale, world.z);
      }
    }
    marks.instanceMatrix.needsUpdate = true;
  }

  function step(dt) {
    const input = Number(held('KeyW', 'ArrowUp')) - Number(held('KeyS', 'ArrowDown'));
    const turn = Number(held('KeyA', 'ArrowLeft')) - Number(held('KeyD', 'ArrowRight'));
    const drifting = held('Space');
    forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    let longitudinal = velocity.dot(forward);
    const lateral = velocity.dot(right);
    steer = T.MathUtils.damp(steer, turn, 11, dt);
    if (input) {
      const braking = longitudinal * input < -.12;
      longitudinal += input * (braking ? 16 : input > 0 ? 8.6 : 5.2) * dt;
    }
    longitudinal *= Math.exp(-(drifting ? .85 : input ? .28 : 1.05) * dt);
    longitudinal = T.MathUtils.clamp(longitudinal, -5.3, maxSpeed);
    const sideGrip = drifting || Math.abs(buggy.yawRate) > 1.4 ? 1.45 : 7.0;
    velocity.copy(forward).multiplyScalar(longitudinal).addScaledVector(right, lateral * Math.exp(-sideGrip * dt));
    const rate = T.MathUtils.smoothstep(Math.abs(longitudinal), 0, 3.1);
    yaw += (steer * rate * Math.sign(longitudinal) * (drifting ? 2.10 : 1.63) + buggy.yawRate) * dt;
    buggy.yawRate *= Math.exp(-2.2 * dt);

    const position = buggy.root.position;
    buggy.root.rotation.y = yaw;
    speedFactor = groundSpeedFactor(buggy);
    position.addScaledVector(velocity, dt * speedFactor);
    hitLargeRocks(buggy, rocks);
    for (const rival of rivals) {
      driveRival(rival, rocks, dt);
      bumpCars(buggy, rival);
    }
    bumpCars(rivals[0], rivals[1]);
    containBuggy(position, velocity, 1.65 * buggyScale);
    for (const { driver, progress } of entries) recordCrossing(progress, driver.root.position);
    rideOverRocks(buggy, rocks, dt, input * rate * .025, steer * rate * (drifting ? -.073 : -.045));
    for (const wheel of buggy.wheels) {
      if (wheel.front) wheel.steer.rotation.y = steer * .41;
      wheel.spin.rotation.x -= longitudinal * dt * speedFactor / (wheel.radius * buggyScale);
    }
    leaveTrail(velocity.length() * speedFactor, Math.abs(lateral), drifting, dt);

    for (const particle of dust) {
      if (particle.life <= 0) continue;
      particle.life -= dt * 1.15;
      const { sprite } = particle;
      sprite.visible = particle.life > 0;
      sprite.position.x += particle.dx * dt;
      sprite.position.z += particle.dz * dt;
      sprite.position.y += dt * .34;
      sprite.scale.setScalar((.43 + (1 - particle.life) * 1.3) * buggyScale);
      sprite.material.opacity = .42 * Math.max(0, particle.life) ** 2;
    }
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
    aim.copy(buggy.root.position).addScaledVector(velocity, .17 * speedFactor);
    follow.lerp(aim, 1 - Math.exp(-4.3 * dt));
    camera.position.copy(follow).add(cameraOffset);
    aim.copy(follow);
    aim.y = 1.85;
    camera.lookAt(aim);
    sun.target.position.copy(follow);
    sun.position.copy(follow).add(sunOffset);

    const speed = Math.round(velocity.length() * speedFactor * 3.6);
    if (speed !== shownSpeed) {
      speedText.textContent = String(speed).padStart(2, '0');
      meter.style.transform = 'scaleX(' + Math.min(1, speed / (maxSpeed * 3.6)) + ')';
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
