import * as T from 'three';
import { makeArchVines } from './arch-vines.js';
import { gateCount, makeArches, makeLapTracker, recordCrossing } from './checkpoints.js';
import { makeDizzyMarkers } from './dizzy-markers.js';
import { bumpCars, coastDizzy, driveRival, groundSpeedFactor, hitLargeRocks, makeDriver, resetDriver, resetRival, rideOverRocks, steerPlayer, updateRockRecovery } from './driving.js';
import { makeGround } from './ground.js';
import { makeFoliage, makeLeafDebris } from './foliage.js';
import { makeDinosaur, makeDinoHabitat } from './dinosaur.js';
import { makeParking } from './parking.js';
import { makeRaceLog } from './race-log.js';
import { makeRacePresentation } from './race-presentation.js';
import { makeRoadBumps, roadMounds } from './road-bumps.js';
import { lapsPerRace, racesPerSeries, restartDelay, stageRivals } from './race-series.js';
import { containBuggy, makeTrack, startingYaw, trackPosition } from './track.js';
import { makeFocus } from './focus.js';
import { makeWheelSpray } from './wheel-spray.js';
import { makeTireTracks } from './tire-tracks.js';
import { vehicleTypes } from './vehicle-types.js';
import './style.css';

const buggyScale = .47;
const playerEnabled = !new URLSearchParams(location.search).has('balance');
const physicsStep = 1 / 120;
const parkingGrace = 8.5;
const status = document.querySelector('#status');

function start(renderer) {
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

  const tireTracks = makeTireTracks(renderer);
  const rocks = makeGround(scene, tireTracks);
  makeTrack(scene, tireTracks, roadMounds);
  makeRoadBumps(scene);
  const archSurfaces = [];
  rocks.push(...makeArches(scene, surface => archSurfaces.push(surface)));
  const leafDebris = makeLeafDebris(scene);
  const habitat = makeDinoHabitat();
  const foliage = makeFoliage(scene, leafDebris, habitat.foodPositions);
  const dinosaur = makeDinosaur(scene, habitat, foliage.forage);
  rocks.push(...dinosaur.colliders);
  const vines = makeArchVines(scene, archSurfaces, leafDebris);
  const heavy = makeDriver(scene, '88', buggyScale, undefined, vehicleTypes.heavy);
  const buggy = playerEnabled ? heavy : null;
  const drivers = [
    makeDriver(scene, '18', buggyScale, ['#826744', '#ddc28a', '#796449']),
    makeDriver(scene, '99', buggyScale, undefined, vehicleTypes.speedster),
    heavy
  ];
  const rivals = drivers.filter(driver => driver !== buggy);
  const parking = makeParking(rocks, drivers);
  const raceLog = makeRaceLog();
  for (const driver of drivers) driver.report = (event, data) => raceLog.write(event, { car: driver.number, ...data });
  const presentation = makeRacePresentation(drivers);
  document.querySelector('main').classList.toggle('spectating', !buggy);
  if (buggy) document.querySelector('[data-racer="88"] th').textContent = '88 · Heavy (you)';
  const raceRows = document.querySelectorAll('.standings tbody tr');
  const spray = makeWheelSpray(scene, drivers);
  const updateDizzyMarkers = makeDizzyMarkers(scene, drivers);
  const entries = drivers.map((driver, i) => ({
    driver, cells: raceRows[i].cells, progress: null
  }));
  const camera = new T.PerspectiveCamera(38, 1, .2, 100);
  const focus = makeFocus(renderer, camera);
  const follow = new T.Vector3();
  const cameraOffset = new T.Vector3(8, 29, 17);
  const dinoOffset = new T.Vector3();
  const viewOffset = cameraOffset.clone();
  let dinoViewTime = 0;
  let dinoCameraBlend = 0;
  const sunOffset = new T.Vector3(-6, 13, -5);
  const aim = new T.Vector3();

  const keyboard = new Set();
  const pointers = new Map();
  const controlKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyR', 'KeyF']);
  const held = (...codes) => codes.some(code => keyboard.has(code) || [...pointers.values()].includes(code));
  const focusButton = document.querySelector('#focus');
  const startButton = document.querySelector('#start-race');
  const spectateButton = document.querySelector('#spectate');
  const raceStatus = document.querySelector('#race-status');
  const raceResults = document.querySelector('#race-results');
  spectateButton.hidden = Boolean(buggy);
  const focusText = document.querySelector('#focus-text');
  const speedText = document.querySelector('#speed');
  const meter = document.querySelector('#meter-fill');
  let blur = true;
  let shownSpeed = -1;
  let accumulator = 0;
  let speedFactor = 1;
  let watchedIndex = 0;
  const watched = () => buggy ?? rivals[watchedIndex];
  let raceNumber = 1;
  let winner = null;
  let ready = false;
  let paused = false;
  const finishers = [];
  let intermission = 0;
  let parkingTime = 0;

  function resetRace() {
    winner = null;
    parkingTime = 0;
    ready = Boolean(buggy);
    paused = false;
    startButton.textContent = 'Start race';
    finishers.length = 0;
    startButton.hidden = !ready;
    stageRivals(drivers, raceNumber, buggy);
    raceLog.startRace(raceNumber, drivers);
    raceStatus.textContent = ready ? 'Ready · ' + lapsPerRace + ' laps'
      : 'Race ' + raceNumber + ' of ' + racesPerSeries + ' · ' + lapsPerRace + ' laps';
    if (buggy) {
      resetDriver(buggy);
      trackPosition(buggy.start, buggy.lane, buggy.root.position);
      buggy.root.rotation.y = startingYaw;
    }
    for (const rival of rivals) resetRival(rival);
    presentation.capture();
    for (const entry of entries) {
      entry.progress = makeLapTracker(entry.driver.root.position);
      entry.lapStarted = null;
      entry.finished = false;
    }
    speedFactor = 1;
    tireTracks.reset();
    spray.reset();
    parking.reset();
    foliage.reset();
    dinosaur.reset();
    dinoViewTime = 0;
    dinoCameraBlend = Number(ready && dinosaur.visible);
    follow.copy(dinoCameraBlend ? dinosaur.position : watched().root.position);
    viewOffset.copy(dinoCameraBlend ? dinoOffset.set(-8.8, 5.2, -7.0) : cameraOffset);
    vines.reset();
    leafDebris.reset();
  }

  function restartSeries() {
    raceNumber = 1;
    intermission = 0;
    raceResults.replaceChildren();
    raceLog.startSeries();
    resetRace();
  }

  function finishRace(entry) {
    entry.finished = true;
    finishers.push(entry);
    const time = raceLog.time();
    entry.finishedAt = time;
    const result = document.createElement('li');
    result.textContent = entry.cells[0].textContent + ' · ' + time.toFixed(1) + ' s';
    raceResults.appendChild(result);
    if (buggy) {
      raceLog.write('car-finish', { car: entry.driver.number, place: finishers.length, seconds: +time.toFixed(3) });
      if (entry.driver !== buggy) {
        if (!winner) raceStatus.textContent = 'Keep racing · ' + lapsPerRace + ' laps';
        return;
      }
    }
    winner = finishers[0].driver;
    intermission = restartDelay;
    raceLog.write('race-finish', {
      winner: winner.number, seconds: +finishers[0].finishedAt.toFixed(3),
      ...(buggy ? { playerPlace: finishers.length, playerSeconds: +time.toFixed(3) } : {}),
      orderAtFinish: entries.map(({ driver, progress }) => ({
        car: driver.number, laps: progress.laps, nextGate: progress.nextGate + 1,
        checkpoints: progress.started ? progress.nextGate || gateCount : 0
      })).sort((a, b) => b.laps - a.laps || b.checkpoints - a.checkpoints)
    });
    raceStatus.textContent = buggy ? 'Finished · Place ' + finishers.length : raceNumber === racesPerSeries
      ? 'Series complete · ' + racesPerSeries + ' races' : 'Race ' + raceNumber + ' complete';
    raceLog.flush();
  }

  function startPlayerRace() {
    if (paused) {
      setPaused(false);
      return;
    }
    if (!ready) return;
    ready = false;
    startButton.hidden = true;
    raceStatus.textContent = 'Race underway · ' + lapsPerRace + ' laps';
    raceLog.write('green-flag');
  }

  function setPaused(value) {
    paused = value;
    keyboard.clear();
    pointers.clear();
    startButton.hidden = !paused;
    startButton.textContent = paused ? 'Resume race' : 'Start race';
    raceStatus.textContent = paused ? 'Paused' : winner ? 'Finished · Place ' + finishers.length
      : 'Race underway · ' + lapsPerRace + ' laps';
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
    if (buggy && event.code === 'Escape' && !ready) {
      event.preventDefault();
      if (!event.repeat) setPaused(!paused);
      return;
    }
    if (!buggy && event.code === 'KeyC') {
      if (!event.repeat) watchNext();
      return;
    }
    if (!controlKeys.has(event.code) || (!buggy && event.code !== 'KeyR' && event.code !== 'KeyF')) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    keyboard.add(event.code);
    if (event.code === 'KeyW' || event.code === 'ArrowUp') startPlayerRace();
    if (event.repeat) return;
    if (event.code === 'KeyR') restartSeries();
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
      if (button.dataset.drive === 'KeyW') startPlayerRace();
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
  startButton.addEventListener('click', startPlayerRace);
  document.querySelector('#race-log').addEventListener('click', () => raceLog.download());
  document.querySelector('#reset').addEventListener('click', event => {
    restartSeries();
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
  window.addEventListener('pagehide', raceLog.flush);

  function step(dt) {
    presentation.capture();
    dinosaur.step(drivers, dt);
    if (ready || paused) {
      foliage.step([], dt);
      return;
    }
    const contactFade = Math.exp(-22 * dt);
    for (const driver of drivers) driver.contactOffset.multiplyScalar(contactFade);
    if (winner && !buggy) {
      parkingTime += dt;
      parking.step(winner, dt);
      if (raceNumber < racesPerSeries && (intermission -= dt) <= 0
        && (parking.isParked(winner) || parkingTime >= parkingGrace)) {
        raceNumber++;
        resetRace();
      }
    } else {
      raceStep(dt);
    }
    for (const driver of drivers) tireTracks.record(driver);
    spray.step(dt);
    foliage.step(drivers, dt);
    vines.step(drivers, dt);
    leafDebris.step(dt);
  }

  function raceStep(dt) {
    raceLog.advance(dt);
    let handling;
    let throttle = 0;
    let drifting = false;
    const playerRacing = buggy && !winner;
    if (playerRacing) updateRockRecovery(buggy, dt);
    if (playerRacing && !coastDizzy(buggy, rocks, dt)) {
      throttle = Number(held('KeyW', 'ArrowUp')) - Number(held('KeyS', 'ArrowDown'));
      const turn = Number(held('KeyA', 'ArrowLeft')) - Number(held('KeyD', 'ArrowRight'));
      drifting = held('Space');
      handling = steerPlayer(buggy, throttle, turn, drifting, dt);
      speedFactor = groundSpeedFactor(buggy);
      buggy.root.position.addScaledVector(buggy.velocity, dt * speedFactor);
      hitLargeRocks(buggy, rocks);
    }
    for (const { driver, finished } of entries) {
      if (finished) parking.step(driver, dt);
      else if (driver !== buggy) driveRival(driver, rocks, dt, drivers);
    }
    for (let i = 0; i < drivers.length; i++) {
      for (let j = i + 1; j < drivers.length; j++) bumpCars(drivers[i], drivers[j]);
    }
    if (playerRacing) containBuggy(buggy.root.position, buggy.velocity, 1.65 * buggyScale);
    if (handling && buggy.dizzy === 0) {
      const { longitudinal, turnResponse } = handling;
      rideOverRocks(buggy, rocks, dt, throttle * turnResponse * .025, buggy.steering * turnResponse * (drifting ? -.073 : -.045));
      for (const wheel of buggy.wheels) {
        if (wheel.front) wheel.steer.rotation.y = buggy.steering * .52;
        wheel.spin.rotation.x -= longitudinal * dt * speedFactor / (wheel.radius * buggyScale);
      }
      spray.emit(buggy, speedFactor, drifting, dt);
    } else if (playerRacing) {
      rideOverRocks(buggy, rocks, dt, 0, 0);
      spray.emit(buggy, 1, false, dt);
    }
    for (const entry of entries) {
      if (entry.finished) continue;
      const { driver, progress } = entry;
      const gate = progress.nextGate;
      const laps = progress.laps;
      recordCrossing(progress, driver.root.position);
      if (progress.nextGate !== gate) {
        raceLog.write('checkpoint', { car: driver.number, gate: gate + 1 });
        if (gate === 0) {
          const time = raceLog.time();
          if (progress.laps > laps) {
            raceLog.write('lap', { car: driver.number, lap: progress.laps, seconds: +(time - entry.lapStarted).toFixed(3) });
          }
          entry.lapStarted = time;
        }
      }
      if (progress.laps >= lapsPerRace) {
        finishRace(entry);
        if (!buggy) break;
      }
    }
    raceLog.sample(entries);
    for (const rival of rivals) {
      const sliding = Math.abs(rival.drift) > .22;
      spray.emit(rival, 1, sliding, dt);
    }
  }

  let previous = performance.now();
  function frame(now) {
    const dt = Math.min((now - previous) / 1000, .05);
    previous = now;
    accumulator += dt;
    while (accumulator >= physicsStep) {
      step(physicsStep);
      accumulator -= physicsStep;
    }
    tireTracks.flush();
    spray.upload();
    raceLog.save(now);
    presentation.apply(accumulator / physicsStep);
    updateDizzyMarkers(now);
    const cameraTarget = watched();
    const cameraSpeedFactor = buggy ? speedFactor : 1;
    const watchDino = (ready || paused) && dinosaur.visible;
    const blend = 1 - Math.exp(-4.3 * dt);
    dinoCameraBlend += (Number(watchDino) - dinoCameraBlend) * blend;
    if (watchDino) {
      dinoViewTime += dt;
      const orbit = -.90 + Math.sin(dinoViewTime * .14) * .46;
      dinoOffset.set(Math.sin(orbit) * 11.25, 5.2, -Math.cos(orbit) * 11.25);
      aim.copy(dinosaur.position);
    } else {
      aim.copy(cameraTarget.root.position).addScaledVector(cameraTarget.velocity, .17 * cameraSpeedFactor);
    }
    follow.lerp(aim, blend);
    viewOffset.lerp(watchDino ? dinoOffset : cameraOffset, blend);
    camera.position.copy(follow).add(viewOffset);
    aim.copy(follow);
    aim.y = T.MathUtils.lerp(1.85, 1.64, dinoCameraBlend);
    camera.lookAt(aim);
    sun.target.position.copy(follow);
    sun.position.copy(follow).add(sunOffset);

    const speed = Math.round(cameraTarget.velocity.length() * cameraSpeedFactor * 3.6);
    if (speed !== shownSpeed) {
      speedText.textContent = String(speed).padStart(2, '0');
      meter.style.transform = 'scaleX(' + Math.min(1, speed / (cameraTarget.topSpeed * 3.6)) + ')';
      shownSpeed = speed;
    }
    for (const { cells, progress, finished } of entries) {
      const next = finished ? 'DONE' : progress.nextGate === 0 && progress.started ? 'FIN' : String(progress.nextGate + 1);
      if (cells[1].textContent !== next) cells[1].textContent = next;
      const laps = String(progress.laps);
      if (cells[2].textContent !== laps) cells[2].textContent = laps;
    }
    try {
      dinosaur.render();
      focus.draw(scene, blur && dinoCameraBlend < .45);
    } finally {
      presentation.restore();
    }
  }

  restartSeries();
  resize();
  frame(previous);
  status.hidden = true;
  renderer.setAnimationLoop(frame);
}

let renderer;
try {
  renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  console.error(error);
  status.textContent = 'The proving ground needs WebGL 2. Try a browser with hardware acceleration enabled.';
}
if (renderer) {
  try {
    start(renderer);
  } catch (error) {
    console.error(error);
    status.textContent = 'The race could not load. Reload the page to try again.';
  }
}
