import * as T from 'three';
import { makeAirborneClouds } from './airborne-clouds.js';
import { makeArchVines } from './arch-vines.js';
import { canopyColors } from './buggy.js';
import { averageLapTime, gateCount, lapArc, makeArches, makeLapTracker, makeStartLines, passedArcs, placeAtStartGate, rankRacers, recordCrossing } from './checkpoints.js';
import { makeCheckpointBird } from './checkpoint-bird.js';
import { makeCheckpointTrail } from './checkpoint-trail.js';
import { makeDizzyMarkers } from './dizzy-markers.js';
import { bumpCars, coastAirborne, coastDizzy, driveRival, groundSpeedFactor, hitLargeRocks, makeDriver, offroadWheelCount, resetDriver, resetRival, rideOverRocks, steerPlayer, takeOverRival, updateCrashWheels, updateRockRecovery } from './driving.js';
import { makeGround } from './ground.js';
import { makeFoliage, makeLeafDebris } from './foliage.js';
import { makeDinosaurHabitat } from './dinosaur-habitat.js';
import { makeImpactDebris } from './impact-debris.js';
import { makeParking } from './parking.js';
import { collisionSounds, makeRaceAudio } from './race-audio.js';
import { makeRaceLog } from './race-log.js';
import { raceColors, shuffledRaceColors } from './race-colors.js';
import { shuffledGridSlots } from './race-grid.js';
import { makeLobby } from './race-lobby.js';
import { makeRaceHud } from './race-hud.js';
import { wireRaceSetup } from './race-setup.js';
import { advanceRemoteCar, carState, connectRoom, receiveCar } from './race-network.js';
import { countdownSeconds, defaultLaps, footprintBatchSize, seatCount, sendInterval, validLapCount } from './race-protocol.js';
import { makeRaceResults } from './race-results.js';
import { roster } from './race-roster.js';
import { makeRaceStats } from './race-stats.js';
import { normalizeRoomCode } from './room-code.js';
import { angleDelta, makeRacePresentation } from './race-presentation.js';
import { makeRoadBumps, roadHeightAt, roadMounds } from './road-bumps.js';
import { racesPerSeries, restartDelay, stageRivals } from './race-series.js';
import { containBuggy, finishMeter, makeTrack, trackId, trackPosition } from './track.js';
import { makeTrackDinosaurs } from './track-dinosaurs.js';
import { makeTrackReptiles } from './track-reptiles.js';
import { makeFocus } from './focus.js';
import { makeWheelSpray } from './wheel-spray.js';
import { makeTireTracks } from './tire-tracks.js';
import { makeSponsorSigns } from './sponsors.js';
import { vehicleTypes } from './vehicle-types.js';
import './style.css';

const buggyScale = .47;
const options = new URLSearchParams(location.search);
const playerEnabled = !options.has('balance');
const physicsStep = 1 / 120;
const parkingGrace = 8.5;
const goDuration = .65;
const vehicleNames = { standard: 'Balanced', speedster: 'Speedster', heavy: 'Heavy' };

async function start(renderer, nextStage) {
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

  await nextStage('track');
  const tireTracks = makeTireTracks(renderer);
  const audio = makeRaceAudio();
  const { rocks, boulders } = makeGround(scene, tireTracks);
  makeTrack(scene, tireTracks, roadMounds);
  makeRoadBumps(scene);

  await nextStage('scenery');
  let texturesReady;
  const textureManager = new T.LoadingManager();
  textureManager.onStart = () => {
    texturesReady = new Promise(resolve => {
      textureManager.onLoad = () => {
        texturesReady = undefined;
        resolve();
      };
    });
  };
  const textureLoader = new T.TextureLoader(textureManager);
  const archSurfaces = [];
  rocks.push(...makeArches(scene, surface => archSurfaces.push(surface)));
  rocks.push(...makeSponsorSigns(scene, rocks, textureLoader));
  const showStartLines = makeStartLines(scene);
  const showCheckpointTrail = playerEnabled ? makeCheckpointTrail(scene) : null;
  const leafDebris = makeLeafDebris(scene);
  const habitat = makeDinosaurHabitat(rocks, archSurfaces);
  const foliage = makeFoliage(scene, leafDebris, habitat.foodPositions);
  const wildlife = makeTrackDinosaurs(scene, habitat, foliage.forage, rocks, recordDinoFootprint, textureLoader);
  const reptiles = makeTrackReptiles(scene, rocks);
  const { dinosaurs } = wildlife;
  function resetWildlife() {
    const seed = onlineRound?.dinosaurSeed ?? Math.floor(Math.random() * 2 ** 32);
    wildlife.reset(seed);
    const time = onlineRound ? (Date.now() + room.clockOffset - onlineRound.at) / 1000 : 0;
    reptiles.reset(seed, dinosaurs.length, time);
  }
  const setupCameraPosition = trackPosition(finishMeter, 0, new T.Vector3());
  const wildlifeCameraTarget = () => dinosaurs.find(dinosaur => dinosaur.visible)?.position ?? setupCameraPosition;
  const vines = makeArchVines(scene, archSurfaces, leafDebris);

  await nextStage('buggies');
  const garage = roster.slice(0, playerEnabled ? roster.length : 3).map(([number, name, model, colors]) => {
    const driver = makeDriver(scene, number, buggyScale, colors, vehicleTypes[model]);
    driver.racerName = name;
    driver.model = model;
    driver.root.visible = false;
    return driver;
  });

  await nextStage('setup');
  const primaryCars = garage.slice(0, 3);
  let buggy = null;
  const drivers = [];
  let rivals = [], entries = [];
  const parking = makeParking(rocks, drivers);
  const raceLog = makeRaceLog(trackId);
  for (const driver of garage) driver.report = (event, data) => raceLog.write(event, { car: driver.number, ...data });
  const presentation = makeRacePresentation(garage);
  const main = document.querySelector('main');
  main.classList.toggle('spectating', !playerEnabled);
  const hud = makeRaceHud();
  const spray = makeWheelSpray(scene, garage);
  const impactDebris = makeImpactDebris(scene);
  const checkpointBird = makeCheckpointBird(scene, archSurfaces, spray.launchDust,
    position => audio.play('takeoff', position, .67));
  const updateDizzyMarkers = makeDizzyMarkers(scene, garage);
  const updateAirborneClouds = makeAirborneClouds(scene, garage);
  const onlineGarage = roster.map(([, , model], slot) => new Map([[model, garage[slot]]]));
  const camera = new T.PerspectiveCamera(38, 1, .2, 100);
  const focus = makeFocus(renderer, camera);
  const follow = new T.Vector3();
  const cameraOffset = new T.Vector3(8, 29, 17);
  const chaseOffset = new T.Vector3(0, cameraOffset.y, Math.hypot(cameraOffset.x, cameraOffset.z));
  const chaseYawResponse = 9;
  const cameraAimHeight = 1.85;
  const sunOffset = new T.Vector3(-6, 13, -5);
  const aim = new T.Vector3();
  const birdOffset = new T.Vector3(-2.65, 1.55, -3.50);
  const birdViewOffset = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);
  let birdCamera = options.has('bird');
  let birdViewYaw;
  let chaseYaw;

  const keyboard = new Set();
  const pointers = new Map();
  const controlKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyR', 'KeyF']);
  const held = (...codes) => codes.some(code => keyboard.has(code) || [...pointers.values()].includes(code));
  const setup = document.querySelector('#race-setup');
  const setupButton = document.querySelector('#race-setup-button');
  const requestedVehicle = options.get('vehicle');
  const vehicleChoices = document.querySelector('#vehicle-choices');
  const results = makeRaceResults(setupButton);
  const roomError = document.querySelector('#room-error');
  const joinCode = document.querySelector('#join-code');
  const racerName = document.querySelector('#racer-name');
  for (const [model, name] of Object.entries(vehicleNames)) {
    const { mass, handling, speed } = vehicleTypes[model];
    const label = document.createElement('label');
    label.className = 'vehicle-choice';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'vehicle';
    radio.value = model;
    radio.defaultChecked = model === (Object.hasOwn(vehicleTypes, requestedVehicle) ? requestedVehicle : 'heavy');
    const card = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = name;
    const stats = document.createElement('small');
    stats.className = 'vehicle-stats';
    for (const [label, value] of [['Speed', speed], ['Handling', handling], ['Mass', mass]]) {
      const stat = document.createElement('span');
      stat.textContent = label + ': ' + value;
      stats.append(stat);
    }
    card.append(title, stats);
    label.append(radio, card);
    vehicleChoices.append(label);
  }
  wireRaceSetup(setup, racerName, options);
  const countdownDisplay = document.querySelector('#start-countdown');
  if (!playerEnabled) {
    setupButton.title = 'Restart series (R)';
    document.querySelector('#reset-label').textContent = 'Reset';
  }
  const speedText = document.querySelector('#speed');
  const meter = document.querySelector('#meter-fill');
  let blur = true;
  let shownSpeed = -1;
  let accumulator = 0;
  let speedFactor = 1;
  let watchedIndex = 0;
  const watched = () => buggy ?? rivals[watchedIndex];
  let raceNumber = 1;
  let lapsPerRace = defaultLaps;
  let winner = null;
  let ready = false;
  let intermission = 0;
  let parkingTime = 0;
  let countdownRemaining = 0;
  let goRemaining = 0;
  let room;
  let onlineRound = null;
  let nextSend = 0;
  const pendingFootprints = [];
  const footprintStamps = [];
  const isHost = () => onlineRound && room.host === room.id;
  const owns = driver => !onlineRound || driver === buggy || (!driver.human && isHost());
  const playerHasFinished = () => entries.some(entry => entry.driver === buggy && entry.finished);
  const impactTimes = new Map(), pendingImpacts = new Map();
  for (const driver of garage) attachCarAudio(driver);
  const lobby = makeLobby(() => room?.connection.send({ type: 'start' }), () => leaveRoom(), trackId);

  function showCountdown() {
    const text = countdownRemaining > 0 ? String(Math.ceil(countdownRemaining)) : goRemaining > 0 ? 'GO!' : '';
    countdownDisplay.hidden = !text;
    countdownDisplay.toggleAttribute('data-go', text === 'GO!');
    if (countdownDisplay.textContent !== text) countdownDisplay.textContent = text;
  }

  function setGrid(model, opponentCount) {
    buggy = playerEnabled ? primaryCars.find(driver => driver.model === model) : null;
    rivals = [...primaryCars.filter(driver => driver !== buggy), ...garage.slice(primaryCars.length, seatCount)].slice(0, opponentCount);
    drivers.splice(0, drivers.length, ...(buggy ? [buggy, ...rivals] : rivals));
    for (const driver of drivers) driver.human = null;
    prepareGrid();
  }

  function prepareGrid() {
    watchedIndex = 0;
    for (const driver of garage) driver.root.visible = drivers.includes(driver);
    entries = drivers.map(driver => ({
      driver,
      racer: driver.human?.name || (driver === buggy ? racerName.value.trim() || 'Racer' : driver.racerName),
      progress: null
    }));
  }

  function showSetup() {
    results.clear();
    audio.reset();
    ready = true;
    countdownRemaining = goRemaining = 0;
    onlineRound = null;
    pendingFootprints.length = 0;
    footprintStamps.length = 0;
    buggy = null;
    rivals = [];
    shownSpeed = -1;
    showCountdown();
    keyboard.clear();
    pointers.clear();
    drivers.length = 0;
    entries = [];
    for (const driver of garage) driver.root.visible = false;
    checkpointBird.reset();
    showCheckpointTrail?.();
    showStartLines([0]);
    boulders.reset();
    spray.reset();
    impactDebris.reset();
    setup.hidden = false;
    hud.hide();
    main.classList.add('in-setup');
    follow.copy(wildlifeCameraTarget());
  }

  function resetRace() {
    audio.reset();
    impactTimes.clear();
    pendingImpacts.clear();
    impactDebris.reset();
    winner = null;
    parkingTime = 0;
    chaseYaw = undefined;
    birdViewYaw = undefined;
    pendingFootprints.length = 0;
    footprintStamps.length = 0;
    const colors = onlineRound ? raceColors : shuffledRaceColors();
    entries.forEach((entry, index) => {
      const { driver } = entry;
      entry.color = !onlineRound && primaryCars.includes(driver) ? canopyColors[driver.model] : colors[index];
      driver.racePaint.color.set(entry.color);
      driver.racePaint.emissive.copy(driver.racePaint.color);
    });
    const gridSlots = onlineRound ? onlineRound.gridSlots : buggy ? shuffledGridSlots(drivers.length) : null;
    const startingOrder = gridSlots ? gridSlots.map(slot => drivers[slot]) : drivers;
    showStartLines(stageRivals(startingOrder, raceNumber, buggy, Boolean(onlineRound)));
    raceLog.startRace(raceNumber, drivers);
    countdownRemaining = onlineRound
      ? Math.max(.001, (onlineRound.at - room.clockOffset - Date.now()) / 1000)
      : countdownSeconds;
    goRemaining = 0;
    showCountdown();
    for (const driver of drivers) {
      driver.remotePose = null;
      if (onlineRound || driver !== buggy) resetRival(driver);
      else resetDriver(driver);
      const { position, rotation } = driver.root;
      if (driver.autopilot) driver.offset.copy(position);
      rotation.y = placeAtStartGate(driver.startGate, driver.start, driver.lane, position);
      if (driver.autopilot) {
        // Carry the grid offset into the AI route so the car can pull away smoothly.
        driver.offset.subVectors(position, driver.offset);
        driver.heading = rotation.y;
      }
    }
    presentation.capture();
    for (const entry of entries) {
      const { root, startGate, start } = entry.driver;
      entry.driver.raceStats = makeRaceStats();
      entry.progress = makeLapTracker(root.position, startGate, start);
      entry.lapTiming = null;
      entry.finished = false;
      entry.finishedAt = null;
    }
    speedFactor = 1;
    tireTracks.reset();
    boulders.reset();
    spray.reset();
    parking.reset();
    foliage.reset();
    resetWildlife();
    hud.show(entries, lapsPerRace, buggy, dinosaurs);
    checkpointBird.reset(watched().startGate);
    showCheckpointTrail?.();
    follow.copy(watched().root.position);
    vines.reset();
    leafDebris.reset();
  }

  function restartSeries() {
    results.clear();
    raceNumber = 1;
    intermission = 0;
    raceLog.startSeries();
    resetRace();
  }

  function finishRace(entry, time = raceLog.time()) {
    entry.finished = true;
    entry.finishedAt = time;
    entry.driver.raceStats.finished = true;
    raceLog.write('car-finish', { car: entry.driver.number, seconds: +time.toFixed(3) });
    if (entry.driver === buggy) showCheckpointTrail();
    if (entries.some(racer => !racer.finished)) return;

    const standings = rankRacers(entries);
    const leader = standings[0];
    const average = averageLapTime(leader);
    const playerPlace = standings.findIndex(racer => racer.driver === buggy) + 1;
    winner = leader.driver;
    intermission = restartDelay;
    raceLog.write('race-finish', {
      winner: winner.number, seconds: +leader.finishedAt.toFixed(3),
      ...(Number.isFinite(average) && { averageLapSeconds: +average.toFixed(3) }),
      ...(playerPlace && { playerPlace, playerSeconds: +standings[playerPlace - 1].finishedAt.toFixed(3) }),
      orderAtFinish: standings.map(({ driver, progress }) => ({
        car: driver.number, laps: progress.laps, nextGate: progress.nextGate + 1,
        startGate: progress.startGate + 1, nextArc: lapArc(progress), checkpoints: passedArcs(progress)
      }))
    });
    results.show(standings, buggy);
    raceLog.flush();
  }

  function startPlayerRace(event) {
    event.preventDefault();
    const settings = new FormData(setup);
    const model = settings.get('vehicle');
    if (!ready || !Object.hasOwn(vehicleTypes, model)) return;
    const mode = event.submitter?.value;
    if (!['solo', 'host', 'join'].includes(mode)) return;
    if (mode === 'join') {
      joinRoom(mode, model, normalizeRoomCode(settings.get('room')), settings.get('racer'));
      return;
    }
    const opponents = Number(settings.get('opponents'));
    const laps = Number(settings.get('laps'));
    if (!Number.isInteger(opponents) || opponents < 1 || opponents >= seatCount || !validLapCount(laps)) return;
    if (mode === 'host') {
      joinRoom(mode, model, null, settings.get('racer'), opponents, laps);
      return;
    }
    lapsPerRace = laps;
    setGrid(model, opponents);
    sessionStorage.setItem('stone-age-racer-name', racerName.value);
    ready = false;
    setup.hidden = true;
    main.classList.remove('in-setup');
    restartSeries();
  }

  function leaveRoom(message = '') {
    room?.connection.close();
    room = null;
    lobby.hide();
    showSetup();
    roomError.hidden = !message;
    roomError.textContent = message;
  }

  function showLobby() {
    showSetup();
    setup.hidden = true;
    lobby.show();
  }

  function onlineDriver(slot, human) {
    const [number, name, defaultModel, colors] = roster[slot];
    const model = human?.model ?? defaultModel;
    const pool = onlineGarage[slot];
    if (!pool.has(model)) {
      const driver = makeDriver(scene, number, buggyScale, colors, vehicleTypes[model]);
      driver.racerName = name;
      driver.model = model;
      driver.report = (event, data) => raceLog.write(event, { car: number, ...data });
      garage.push(driver);
      pool.set(model, driver);
      presentation.add(driver);
      spray.add(driver);
      attachCarAudio(driver);
      updateDizzyMarkers.add(driver);
      updateAirborneClouds.add(driver);
    }
    const driver = pool.get(model);
    driver.human = human;
    driver.slot = slot;
    return driver;
  }

  function startOnlineRace(message) {
    results.clear();
    room.racing = true;
    onlineRound = message;
    lapsPerRace = validLapCount(message.laps) ? message.laps : defaultLaps;
    const grid = Array.from({ length: message.seats ?? seatCount }, (_, slot) =>
      onlineDriver(slot, message.players.find(player => player.slot === slot) ?? null));
    buggy = grid.find(driver => driver.human?.id === room.id);
    rivals = grid.filter(driver => driver !== buggy);
    drivers.splice(0, drivers.length, ...grid);
    prepareGrid();
    ready = false;
    nextSend = 0;
    lobby.hide();
    main.classList.remove('in-setup');
    restartSeries();
  }

  function joinRoom(type, model, code, name, opponents, laps) {
    if (type === 'join' && !code) return leaveRoom('Enter the 16-character room code from your host.');
    setup.hidden = true;
    lobby.connect();
    sessionStorage.setItem('stone-age-racer-name', name);
    room = { connection: connectRoom({ type, track: trackId, room: code, model, name, opponents, laps }, {
      welcome(message) {
        room.id = message.id;
        room.clockOffset = message.clockOffset;
        lobby.welcome(message);
      },
      track(message) {
        const next = new URL(location.href);
        next.searchParams.set('track', message.track);
        next.searchParams.set('vehicle', model);
        next.searchParams.set('join', message.code);
        location.replace(next);
      },
      room(message) {
        room.host = message.host;
        room.racing = message.racing;
        lobby.room(message, room.id);
      },
      start: startOnlineRace,
      state: receiveRaceState,
      footprints({ round, prints }) {
        if (onlineRound?.round !== round || isHost()) return;
        footprintStamps.push(...prints);
        for (const [x, z, , front] of prints) dinoStep({ x, y: roadHeightAt(x, z), z }, front);
      },
      vacated({ round, slot }) {
        if (onlineRound?.round !== round) return;
        const entry = entries[slot];
        entry.driver.human = null;
        entry.racer = entry.driver.racerName;
        if (isHost()) {
          takeOverRival(entry.driver, entry.progress.laps);
          entry.progress.previous.copy(entry.driver.root.position);
        }
      },
      aborted: showLobby,
      error: ({ message }) => leaveRoom(message),
      closed: () => leaveRoom('Connection to the race room was lost.')
    }) };
  }

  function receiveRaceState(message) {
    if (onlineRound?.round !== message.round) return;
    const driver = entries[message.slot].driver;
    updateReplica(entries[message.slot], message.car);
    if (message.dinosaurHits && isHost()) {
      const [x, , z] = message.car.pose;
      for (const index of message.dinosaurHits) {
        const dinosaur = dinosaurs[index];
        if (dinosaur?.visible && Math.hypot(x - dinosaur.position.x, z - dinosaur.position.z) < 4) {
          dinosaur.onImpact(driver);
        }
      }
    }
    message.bots?.forEach((state, slot) => {
      if (state) updateReplica(entries[slot], state);
    });
    if (message.dinosaurs) wildlife.receive(message.dinosaurs);
  }

  function updateReplica(entry, state) {
    receiveCar(entry.driver, state);
    for (const [kind, other, x, y, z, strength, nx, nz] of state.impacts ?? []) {
      if (kind === 2 && !entries[other]) continue;
      const normal = nx === undefined ? undefined : { x: nx, z: nz };
      playImpact(entry.driver, kind, other, { x, y, z }, strength, normal);
    }
    const [gate, laps, started] = state.progress;
    entry.progress.nextGate = Math.min(gateCount - 1, Math.max(0, Math.trunc(gate)));
    entry.progress.laps = Math.min(lapsPerRace, Math.max(0, Math.trunc(laps)));
    entry.progress.started = Boolean(started);
    entry.lapTiming = state.lapTiming ?? null;
    if (!entry.finished && state.stats) entry.driver.raceStats.totals = state.stats;
    if (!entry.finished && state.finish !== null) finishRace(entry, state.finish);
  }

  function sendRaceState(now) {
    if (!onlineRound || now < nextSend) return;
    nextSend = now + sendInterval;
    const state = {
      type: 'state', round: onlineRound.round, car: carState(entries[buggy.slot], pendingImpacts.get(buggy))
    };
    if (isHost()) {
      state.bots = entries.map(entry => entry.driver.human ? null : carState(entry, pendingImpacts.get(entry.driver)));
      state.dinosaurs = wildlife.snapshot();
    }
    const dinosaurHits = dinosaurs.flatMap((dinosaur, index) => dinosaur.takeHitReport() ? [index] : []);
    if (dinosaurHits.length) state.dinosaurHits = dinosaurHits;
    if (room.connection.send(state)) pendingImpacts.clear();
  }

  function attachCarAudio(driver) {
    driver.onLanding = ({ x, z, downwardSpeed }) => {
      const speed = Math.hypot(x, z);
      const gain = T.MathUtils.clamp(.10 + .037 * speed + .055 * downwardSpeed, .14, .86);
      audio.play('landing', driver.root.position, gain);
    };
    driver.onObstacleImpact = (obstacle, speed, contact, normal) => {
      const stats = driver.raceStats;
      if (stats && !stats.finished && !obstacle.sponsor) {
        if (obstacle.dinosaur) stats.impact('dinosaurCollisions', obstacle.onImpact, raceLog.time());
        else stats.impact('rockCollisions', obstacle, raceLog.time());
      }
      if (speed < .55) return;
      const strength = Math.min(1, speed / 10);
      const useDebris = !obstacle.dinosaur && !obstacle.sponsor;
      playImpact(driver, obstacle.dinosaur ? 1 : 0, -1, useDebris ? contact : driver.root.position,
        strength, useDebris ? normal : undefined, true);
    };
  }

  function playImpact(driver, kind, other, position, strength, normal, relay = false) {
    const key = driver.number + '/' + kind + '/' + other;
    const now = performance.now();
    if (now - (impactTimes.get(key) ?? -Infinity) < 165) return;
    impactTimes.set(key, now);
    audio.play(collisionSounds[kind], position, .11 + .73 * strength);
    if (normal) impactDebris.burst(position, strength, normal.x, normal.z, kind === 2);
    if (relay && onlineRound) {
      if (!pendingImpacts.has(driver)) pendingImpacts.set(driver, []);
      const impacts = pendingImpacts.get(driver);
      if (impacts.length < 4) {
        const event = [kind, other, position.x, position.y, position.z, strength];
        if (normal) event.push(normal.x, normal.z);
        impacts.push(event);
      }
    }
  }

  function dinoStep(position, front) {
    audio.play('footstep', position, front ? .48 : .65, front ? 1.09 : .92);
  }

  function recordDinoFootprint(position, yaw, front) {
    if (onlineRound && !isHost()) return;
    dinoStep(position, front);
    const print = [position.x, position.z, yaw, Number(front)];
    footprintStamps.push(print);
    if (isHost()) pendingFootprints.push(print);
  }

  function paintFootprints() {
    let painted = 0;
    for (const [x, z, yaw, front] of footprintStamps) {
      if (!tireTracks.recordFootprint({ x, z }, yaw, Boolean(front))) break;
      painted++;
    }
    if (painted) footprintStamps.splice(0, painted);
  }

  function sendFootprints() {
    while (pendingFootprints.length) {
      const prints = pendingFootprints.slice(0, footprintBatchSize);
      if (!room.connection.send({ type: 'footprints', round: onlineRound.round, prints })) break;
      pendingFootprints.splice(0, prints.length);
    }
  }

  function watchNext() {
    if (!rivals.length) return;
    watchedIndex = (watchedIndex + 1) % rivals.length;
    const { progress, finished } = entries[watchedIndex];
    checkpointBird.reset(finished ? progress.startGate : progress.nextGate);
    birdViewYaw = undefined;
    follow.copy(watched().root.position);
    shownSpeed = -1;
  }

  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyB') {
      if (!event.repeat) {
        birdCamera = !birdCamera;
        birdViewYaw = undefined;
      }
      return;
    }
    if (ready) return;
    if (event.code === 'Escape') {
      if (!event.repeat && results.close()) event.preventDefault();
      return;
    }
    if (results.open && (event.code.startsWith('Arrow') || event.code === 'Space')) {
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
    if (event.repeat) return;
    if (event.code === 'KeyR') resetOrLeave();
    if (event.code === 'KeyF') blur = !blur;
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
  setup.addEventListener('submit', startPlayerRace);
  joinCode.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    setup.requestSubmit(setup.querySelector('[value="join"]'));
  });
  document.querySelector('#race-log').addEventListener('click', () => raceLog.download());
  setupButton.addEventListener('click', event => {
    resetOrLeave();
    if (event.detail) event.currentTarget.blur();
  });

  function resetOrLeave() {
    if (onlineRound && !room.racing) showLobby();
    else if (room) leaveRoom();
    else if (playerEnabled) showSetup();
    else restartSeries();
  }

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
    for (const dinosaur of dinosaurs) {
      if (onlineRound && !isHost()) dinosaur.advanceRemote(dt);
      else dinosaur.step(drivers, dt);
    }
    checkpointBird.step(dt);
    if (ready || countdownRemaining > 0) {
      reptiles.step(dt);
      foliage.step([], dt, dinosaurs);
      return;
    }
    const contactFade = Math.exp(-22 * dt);
    for (const driver of drivers) driver.contactOffset.multiplyScalar(contactFade);
    if (winner && !buggy) {
      parkingTime += dt;
      for (const driver of drivers) parking.step(driver, dt, { allowPunts: false });
      reptiles.step(dt, drivers);
      if (raceNumber < racesPerSeries && (intermission -= dt) <= 0
        && (parking.isParked(winner) || parkingTime >= parkingGrace)) {
        raceNumber++;
        resetRace();
      }
    } else {
      raceStep(dt);
    }
    for (const driver of drivers) tireTracks.record(driver);
    boulders.step(dt);
    spray.step(dt);
    impactDebris.step(dt);
    foliage.step(drivers, dt, dinosaurs);
    vines.step(drivers, dt);
    leafDebris.step(dt);
  }

  function raceStep(dt) {
    raceLog.advance(dt);
    let handling;
    let throttle = 0;
    let drifting = false;
    const playerRacing = buggy && !playerHasFinished();
    const playerInAir = playerRacing && buggy.airborne;
    if (onlineRound) {
      for (const driver of drivers) if (!owns(driver)) advanceRemoteCar(driver, dt);
    }
    if (playerRacing) updateRockRecovery(buggy, dt);
    const turn = playerRacing ? Number(held('KeyA', 'ArrowLeft')) - Number(held('KeyD', 'ArrowRight')) : 0;
    if (playerInAir) {
      speedFactor = 1;
      coastAirborne(buggy, rocks, dt, turn);
    } else if (playerRacing && !coastDizzy(buggy, rocks, dt)) {
      throttle = Number(held('KeyW', 'ArrowUp')) - Number(held('KeyS', 'ArrowDown'));
      drifting = held('Space');
      handling = steerPlayer(buggy, throttle, turn, drifting, dt);
      speedFactor = groundSpeedFactor(buggy);
      buggy.root.position.addScaledVector(buggy.velocity, dt * speedFactor);
      hitLargeRocks(buggy, rocks);
    }
    for (const { driver, finished } of entries) {
      if (!owns(driver)) continue;
      if (finished) parking.step(driver, dt);
      else if (driver !== buggy) driveRival(driver, rocks, dt, drivers);
    }
    for (let i = 0; i < drivers.length; i++) {
      const moveA = owns(drivers[i]);
      for (let j = i + 1; j < drivers.length; j++) {
        const moveB = owns(drivers[j]);
        if (moveA || moveB) {
          bumpCars(drivers[i], drivers[j], moveA, moveB, (position, speed, punter, normal) => {
            if (speed >= 2 && punter && owns(punter) && !punter.raceStats.finished) {
              const target = punter === drivers[i] ? drivers[j] : drivers[i];
              punter.raceStats.impact('punts', target, raceLog.time());
            }
            // The first car's owner reports the pair's impact once.
            if (moveA) playImpact(drivers[i], 2, drivers[j].slot ?? j, position, Math.min(1, speed / 12), normal, true);
          });
        }
      }
    }
    if (playerRacing) containBuggy(buggy.root.position, buggy.velocity, 1.65 * buggyScale);
    if (handling && buggy.dizzy === 0) {
      const { longitudinal, turnResponse } = handling;
      rideOverRocks(buggy, rocks, dt, throttle * turnResponse * .025, buggy.steering * turnResponse * (drifting ? -.073 : -.045));
      if (buggy.airborne) {
        buggy.velocity.multiplyScalar(speedFactor);
        speedFactor = 1;
      }
      for (const wheel of buggy.wheels) {
        if (wheel.front) wheel.steer.rotation.y = buggy.steering * .52;
        wheel.spin.rotation.x -= longitudinal * dt * speedFactor / (wheel.radius * buggyScale);
      }
      spray.emit(buggy, speedFactor, drifting, dt);
    } else if (playerRacing && !playerInAir) {
      rideOverRocks(buggy, rocks, dt, 0, 0);
      spray.emit(buggy, 1, false, dt);
    }
    reptiles.step(dt, drivers, driver => {
      if (owns(driver) && !driver.raceStats.finished) driver.raceStats.totals.roadkills++;
    });
    const newFinishers = [];
    let raceTime;
    for (const entry of entries) {
      if (entry.finished || !owns(entry.driver)) continue;
      const { driver, progress } = entry;
      const gate = progress.nextGate;
      const laps = progress.laps;
      const crossing = recordCrossing(progress, driver.root.position);
      if (crossing !== null) {
        raceTime ??= onlineRound ? (Date.now() + room.clockOffset - onlineRound.at) / 1000 : raceLog.time();
        const time = Math.max(0, raceTime - (1 - crossing) * dt);
        if (driver === watched() && progress.laps < lapsPerRace) checkpointBird.follow(progress.nextGate);
        if (driver === buggy && progress.laps < lapsPerRace) showCheckpointTrail(progress.nextGate);
        raceLog.write('checkpoint', { car: driver.number, gate: gate + 1, arc: lapArc(progress, gate) });
        if (gate === progress.startGate) {
          const timing = entry.lapTiming ??= { startedAt: time, total: 0, laps: 0 };
          if (progress.laps > laps && time > timing.startedAt) {
            const seconds = time - timing.startedAt;
            timing.total += seconds;
            timing.laps++;
            raceLog.write('lap', { car: driver.number, lap: progress.laps, seconds: +seconds.toFixed(3) });
          }
          timing.startedAt = time;
        }
        if (progress.laps >= lapsPerRace) newFinishers.push({ entry, crossing, time });
      }
      const racingStep = progress.laps >= lapsPerRace ? crossing * dt : dt;
      const isDrifting = driver === buggy
        ? Boolean(handling && drifting && !driver.dizzy && driver.velocity.length() * speedFactor > 8 / 3.6)
        : !driver.dizzy && Math.abs(driver.drift) > .22;
      driver.raceStats.sample(racingStep, driver.airborne, isDrifting, driver.airborne ? 0 : offroadWheelCount(driver));
    }
    newFinishers.sort((a, b) => a.crossing - b.crossing);
    for (const { entry, time } of newFinishers) {
      finishRace(entry, time);
    }
    raceLog.sample(entries);
    for (const rival of rivals) {
      const sliding = Math.abs(rival.drift) > .22;
      spray.emit(rival, 1, sliding, dt);
    }
  }

  let previous = performance.now();
  function frame(now) {
    const elapsed = Math.max(0, (now - previous) / 1000);
    const dt = Math.min(elapsed, .05);
    previous = now;
    let advanceBy = dt;
    if (countdownRemaining > 0) {
      const timeToGo = countdownRemaining;
      countdownRemaining = Math.max(0, countdownRemaining - elapsed);
      if (countdownRemaining === 0) {
        advanceBy = Math.min(dt, elapsed - timeToGo);
        accumulator = 0;
        goRemaining = goDuration;
        raceLog.write('green-flag');
        audio.play('squawk', checkpointBird.root.position, .82);
      }
      showCountdown();
    } else if (goRemaining > 0) {
      goRemaining = Math.max(0, goRemaining - elapsed);
      if (goRemaining === 0) showCountdown();
    }
    accumulator += advanceBy;
    while (accumulator >= physicsStep) {
      step(physicsStep);
      accumulator -= physicsStep;
    }
    sendRaceState(now);
    for (const dinosaur of dinosaurs) dinosaur.render();
    reptiles.render();
    sendFootprints();
    paintFootprints();
    tireTracks.flush();
    spray.upload();
    raceLog.save(now);
    presentation.apply(accumulator / physicsStep);
    for (const { driver } of entries) {
      updateCrashWheels(driver, dt);
      const { x, z } = driver.velocity;
      driver.flutterCanopy(dt, Math.hypot(x, z) * (driver === buggy ? speedFactor : 1));
    }
    updateDizzyMarkers(now);
    updateAirborneClouds(dt);
    const cameraTarget = watched();
    const cameraSpeedFactor = buggy ? speedFactor : 1;
    const watchBird = birdCamera && checkpointBird.root.visible;
    if (watchBird || !buggy) chaseYaw = undefined;
    if (watchBird) {
      const { position, rotation } = checkpointBird.root;
      birdViewYaw ??= rotation.y;
      const turn = rotation.y - birdViewYaw;
      birdViewYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-7 * dt));
      birdViewOffset.copy(birdOffset).applyAxisAngle(up, birdViewYaw);
      aim.copy(position);
      aim.y += .44;
      camera.position.copy(aim).add(birdViewOffset);
    } else if (buggy) {
      const { position, rotation } = buggy.root;
      chaseYaw ??= rotation.y;
      chaseYaw += angleDelta(rotation.y, chaseYaw) * (1 - Math.exp(-chaseYawResponse * dt));
      follow.copy(position);
      camera.position.copy(chaseOffset).applyAxisAngle(up, chaseYaw).add(position);
      aim.copy(position);
      aim.y += cameraAimHeight;
    } else {
      if (cameraTarget) aim.copy(cameraTarget.root.position).addScaledVector(cameraTarget.velocity, .17);
      else aim.copy(wildlifeCameraTarget());
      follow.lerp(aim, 1 - Math.exp(-4.3 * dt));
      camera.position.copy(follow).add(cameraOffset);
      aim.copy(follow);
      aim.y = cameraAimHeight;
    }
    camera.lookAt(aim);
    const playerFinished = playerHasFinished();
    audio.update(drivers, checkpointBird, aim,
      Math.atan2(camera.position.x - aim.x, camera.position.z - aim.z),
      !playerFinished && held('Space'), buggy, speedFactor, false,
      !ready && countdownRemaining === 0 && !winner);
    const lightingTarget = watchBird ? checkpointBird.root.position : follow;
    sun.target.position.copy(lightingTarget);
    sun.position.copy(lightingTarget).add(sunOffset);

    const speed = cameraTarget ? Math.round(cameraTarget.velocity.length() * cameraSpeedFactor * 3.6) : 0;
    if (cameraTarget) hud.update(now, cameraTarget);
    if (cameraTarget && speed !== shownSpeed) {
      speedText.textContent = String(speed).padStart(2, '0');
      meter.style.strokeDashoffset = 1 - Math.min(1, speed / (cameraTarget.topSpeed * 3.6));
      shownSpeed = speed;
    }
    try {
      focus.draw(scene, blur && !watchBird);
    } finally {
      presentation.restore();
    }
  }

  if (playerEnabled) {
    resetWildlife();
    showSetup();
    racerName.value = sessionStorage.getItem('stone-age-racer-name') ?? '';
  } else {
    setGrid(null, 3);
    restartSeries();
  }
  await nextStage('textures', Boolean(texturesReady));
  await texturesReady;
  textureManager.onStart = undefined;
  textureManager.onLoad = undefined;

  await nextStage('firstFrame');
  const code = playerEnabled && normalizeRoomCode(options.get('join'));
  if (code) {
    const cleaned = new URL(location.href);
    cleaned.searchParams.delete('join');
    history.replaceState(null, '', cleaned);
    joinCode.value = code;
    joinRoom('join', new FormData(setup).get('vehicle'), code, racerName.value);
  }
  resize();
  previous = performance.now();
  frame(previous);
  renderer.setAnimationLoop(frame);
}

export async function initialize(nextStage) {
  await nextStage('graphics');
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    console.error(error);
    return 'The proving ground needs WebGL 2. Try a browser with hardware acceleration enabled.';
  }
  if (options.get('bird') === 'study') {
    await nextStage('birdCode');
    const { startBirdStudy } = await import('./bird-study.js');
    await nextStage('birdScene');
    document.querySelector('main').classList.add('bird-study');
    const viewport = document.querySelector('#viewport');
    viewport.setAttribute('aria-label', 'Checkpoint bird study with wings extended horizontally');
    startBirdStudy(renderer, viewport, options.get('view') === 'top');
  } else {
    await start(renderer, nextStage);
  }
}
