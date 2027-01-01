import * as T from 'three';
import { makeArchVines } from './arch-vines.js';
import { gateCount, lapArc, makeArches, makeLapTracker, makeStartLines, passedArcs, rankRacers, recordCrossing } from './checkpoints.js';
import { makeCheckpointBird } from './checkpoint-bird.js';
import { makeDizzyMarkers } from './dizzy-markers.js';
import { bumpCars, coastAirborne, coastDizzy, driveRival, groundSpeedFactor, hitLargeRocks, makeDriver, resetDriver, resetRival, rideOverRocks, steerPlayer, takeOverRival, updateCrashWheels, updateRockRecovery } from './driving.js';
import { makeGround } from './ground.js';
import { makeFoliage, makeLeafDebris } from './foliage.js';
import { makeDinosaurHabitat } from './dinosaur-habitat.js';
import { makeParking } from './parking.js';
import { collisionSounds, makeRaceAudio } from './race-audio.js';
import { makeRaceLog } from './race-log.js';
import { raceColors, shuffledRaceColors } from './race-colors.js';
import { makeLobby } from './race-lobby.js';
import { makeRaceHud } from './race-hud.js';
import { wireRaceSetup } from './race-setup.js';
import { advanceRemoteCar, carState, connectRoom, receiveCar } from './race-network.js';
import { countdownSeconds, defaultLaps, footprintBatchSize, formatLapCount, seatCount, sendInterval, validLapCount } from './race-protocol.js';
import { normalizeRoomCode } from './room-code.js';
import { angleDelta, makeRacePresentation } from './race-presentation.js';
import { makeRoadBumps, roadHeightAt, roadMounds } from './road-bumps.js';
import { racesPerSeries, restartDelay, stageRivals } from './race-series.js';
import { containBuggy, finishMeter, makeTrack, trackForward, trackId, trackPosition } from './track.js';
import { makeTrackDinosaurs } from './track-dinosaurs.js';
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
const vehicleNames = { standard: 'Standard', speedster: 'Speedster', heavy: 'Heavy' };
const roster = [
  ['18', 'Flint', 'standard', ['#826744', '#ddc28a', '#796449']],
  ['99', 'Ember', 'speedster'],
  ['88', 'Boulder', 'heavy'],
  ['27', 'Fern', 'standard', ['#56584e', '#e3b354', '#4f7058']],
  ['54', 'Sparky', 'speedster'],
  ['63', 'Granite', 'heavy'],
  ['34', 'Reed', 'standard'],
  ['72', 'Ash', 'speedster'],
  ['46', 'Slate', 'heavy'],
  ['21', 'Moss', 'standard'],
  ['57', 'Cinder', 'speedster'],
  ['81', 'Shale', 'heavy']
];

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
  const audio = makeRaceAudio();
  const { rocks, boulders } = makeGround(scene, tireTracks);
  makeTrack(scene, tireTracks, roadMounds);
  makeRoadBumps(scene);
  const archSurfaces = [];
  rocks.push(...makeArches(scene, surface => archSurfaces.push(surface)));
  rocks.push(...makeSponsorSigns(scene, rocks));
  const showStartLines = makeStartLines(scene);
  const leafDebris = makeLeafDebris(scene);
  const habitat = makeDinosaurHabitat(rocks, archSurfaces);
  const foliage = makeFoliage(scene, leafDebris, habitat.foodPositions);
  const wildlife = makeTrackDinosaurs(scene, habitat, foliage.forage, rocks, recordDinoFootprint);
  const { dinosaurs } = wildlife;
  const setupCameraPosition = trackPosition(finishMeter, 0, new T.Vector3());
  const wildlifeCameraTarget = () => dinosaurs.find(dinosaur => dinosaur.visible)?.position ?? setupCameraPosition;
  const vines = makeArchVines(scene, archSurfaces, leafDebris);
  const garage = roster.slice(0, playerEnabled ? roster.length : 3).map(([number, name, model, colors]) => {
    const driver = makeDriver(scene, number, buggyScale, colors, vehicleTypes[model]);
    driver.racerName = name;
    driver.model = model;
    driver.root.visible = false;
    return driver;
  });
  let buggy = null;
  const drivers = [];
  let rivals = [], entries = [];
  const parking = makeParking(rocks, drivers);
  const raceLog = makeRaceLog(trackId);
  for (const driver of garage) driver.report = (event, data) => raceLog.write(event, { car: driver.number, ...data });
  const presentation = makeRacePresentation(garage);
  const main = document.querySelector('main');
  main.classList.toggle('spectating', !playerEnabled);
  const standings = document.querySelector('.standings tbody');
  const hud = makeRaceHud();
  const spray = makeWheelSpray(scene, garage);
  const checkpointBird = makeCheckpointBird(scene, archSurfaces, spray.launchDust,
    position => audio.play('takeoff', position, .67));
  const updateDizzyMarkers = makeDizzyMarkers(scene, garage);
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
  const focusButton = document.querySelector('#focus');
  const birdCameraButton = document.querySelector('#bird-camera');
  birdCameraButton.hidden = false;
  birdCameraButton.setAttribute('aria-pressed', String(birdCamera));
  const setup = document.querySelector('#race-setup');
  const requestedVehicle = options.get('vehicle');
  const vehicleChoices = document.querySelector('#vehicle-choices');
  const racePanel = document.querySelector('#race-panel');
  const raceMenu = document.querySelector('#race-menu');
  const raceMenuLabel = document.querySelector('#race-menu-label');
  const resumeButton = document.querySelector('#resume-race');
  const returnButton = document.querySelector('#return-to-lobby');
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
  const spectateButton = document.querySelector('#spectate');
  const raceStatus = document.querySelector('#race-status');
  const countdownDisplay = document.querySelector('#start-countdown');
  const resetButton = document.querySelector('#reset');
  const resetLabel = document.querySelector('#reset-label');
  if (!playerEnabled) {
    resetButton.title = 'Restart series (R)';
    document.querySelector('#reset-label').textContent = 'Reset';
  }
  spectateButton.hidden = playerEnabled;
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
  let lapsPerRace = defaultLaps;
  let winner = null;
  let ready = false;
  let paused = false;
  const finishers = [];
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
  const impactTimes = new Map(), pendingImpacts = new Map();
  for (const driver of garage) attachCarAudio(driver);
  const lobby = makeLobby(() => room?.connection.send({ type: 'start' }), () => leaveRoom(), trackId);

  const runningStatus = () => buggy ? 'Race underway · ' + formatLapCount(lapsPerRace)
    : 'Race ' + raceNumber + ' of ' + racesPerSeries + ' · ' + formatLapCount(lapsPerRace);

  function showCountdown() {
    const text = countdownRemaining > 0 ? String(Math.ceil(countdownRemaining)) : goRemaining > 0 ? 'GO!' : '';
    countdownDisplay.hidden = paused || !text;
    countdownDisplay.toggleAttribute('data-go', text === 'GO!');
    if (countdownDisplay.textContent !== text) countdownDisplay.textContent = text;
  }

  function setGrid(model, opponentCount) {
    const primary = garage.slice(0, 3);
    buggy = playerEnabled ? primary.find(driver => driver.model === model) : null;
    rivals = [...primary.filter(driver => driver !== buggy), ...garage.slice(3, seatCount)].slice(0, opponentCount);
    drivers.splice(0, drivers.length, ...(buggy ? [buggy, ...rivals] : rivals));
    for (const driver of drivers) driver.human = null;
    showGrid();
  }

  function showGrid() {
    watchedIndex = 0;
    for (const driver of garage) driver.root.visible = drivers.includes(driver);
    standings.replaceChildren();
    entries = drivers.map(driver => {
      const row = standings.insertRow();
      row.dataset.racer = driver.number;
      const racer = driver.human?.name || (driver === buggy ? racerName.value.trim() || 'Racer' : driver.racerName);
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = racer + ' · ' + vehicleNames[driver.model]
        + (driver === buggy ? ' (you)' : '');
      row.append(name);
      row.insertCell();
      row.insertCell();
      row.insertCell();
      return { driver, racer, cells: row.cells, progress: null };
    });
  }

  function showSetup() {
    audio.reset();
    ready = true;
    paused = false;
    countdownRemaining = goRemaining = 0;
    onlineRound = null;
    pendingFootprints.length = 0;
    footprintStamps.length = 0;
    buggy = null;
    rivals = [];
    shownSpeed = -1;
    resumeButton.hidden = returnButton.hidden = true;
    showCountdown();
    keyboard.clear();
    pointers.clear();
    drivers.length = 0;
    entries = [];
    for (const driver of garage) driver.root.visible = false;
    checkpointBird.reset();
    showStartLines([0]);
    boulders.reset();
    spray.reset();
    setup.hidden = false;
    hud.hide();
    showRaceMenu(false);
    resetLabel.textContent = 'Race setup';
    resetButton.title = 'Return to race setup (R)';
    main.classList.remove('online-race');
    main.classList.add('in-setup');
    follow.copy(wildlifeCameraTarget());
  }

  function resetRace() {
    audio.reset();
    impactTimes.clear();
    pendingImpacts.clear();
    winner = null;
    parkingTime = 0;
    paused = false;
    chaseYaw = undefined;
    birdViewYaw = undefined;
    finishers.length = 0;
    pendingFootprints.length = 0;
    footprintStamps.length = 0;
    resumeButton.hidden = true;
    showRaceMenu(false);
    const colors = onlineRound ? raceColors : shuffledRaceColors();
    entries.forEach((entry, index) => {
      entry.color = colors[index];
      entry.driver.racePaint.color.set(entry.color);
      entry.driver.racePaint.emissive.copy(entry.driver.racePaint.color);
      entry.cells[0].style.setProperty('--race-color', entry.color);
    });
    showStartLines(stageRivals(drivers, raceNumber, buggy, Boolean(onlineRound)));
    raceLog.startRace(raceNumber, drivers);
    countdownRemaining = onlineRound
      ? Math.max(.001, (onlineRound.at - room.clockOffset - Date.now()) / 1000)
      : countdownSeconds;
    goRemaining = 0;
    raceStatus.textContent = 'Get ready · ' + formatLapCount(lapsPerRace);
    showCountdown();
    for (const driver of drivers) {
      driver.remotePose = null;
      if (onlineRound || driver !== buggy) resetRival(driver);
      else resetDriver(driver);
      if (driver === buggy || driver.human) {
        trackPosition(driver.start, driver.lane, driver.root.position);
        const forward = trackForward(driver.start);
        driver.root.rotation.y = Math.atan2(-forward.x, -forward.z);
      }
    }
    presentation.capture();
    for (const entry of entries) {
      const { root, startGate, start } = entry.driver;
      entry.progress = makeLapTracker(root.position, startGate, start);
      entry.cells[1].textContent = startGate + 1;
      entry.lapStarted = null;
      entry.finished = false;
      entry.finishedAt = null;
    }
    speedFactor = 1;
    tireTracks.reset();
    boulders.reset();
    spray.reset();
    parking.reset();
    foliage.reset();
    wildlife.reset(onlineRound?.dinosaurSeed ?? Math.floor(Math.random() * 2 ** 32));
    hud.show(entries, lapsPerRace, buggy, dinosaurs);
    checkpointBird.reset(watched().startGate);
    follow.copy(watched().root.position);
    vines.reset();
    leafDebris.reset();
  }

  function restartSeries() {
    raceNumber = 1;
    intermission = 0;
    raceLog.startSeries();
    resetRace();
  }

  function finishRace(entry, time = raceLog.time()) {
    entry.finished = true;
    finishers.push(entry);
    entry.finishedAt = time;
    if (onlineRound) {
      finishers.sort((a, b) => a.finishedAt - b.finishedAt || a.driver.slot - b.driver.slot);
      const place = finishers.findIndex(finisher => finisher.driver === buggy) + 1;
      if (place) {
        winner = finishers[0].driver;
        raceStatus.textContent = 'Finished · Place ' + place;
        showRaceMenu(!racePanel.hidden);
      }
      raceLog.write('car-finish', { car: entry.driver.number, seconds: +time.toFixed(3) });
      raceLog.flush();
      return;
    }
    if (buggy) {
      raceLog.write('car-finish', { car: entry.driver.number, place: finishers.length, seconds: +time.toFixed(3) });
      if (entry.driver !== buggy) {
        if (!winner) raceStatus.textContent = 'Keep racing · ' + formatLapCount(lapsPerRace);
        return;
      }
    }
    winner = finishers[0].driver;
    showRaceMenu(!racePanel.hidden);
    intermission = restartDelay;
    raceLog.write('race-finish', {
      winner: winner.number, seconds: +finishers[0].finishedAt.toFixed(3),
      ...(buggy ? { playerPlace: finishers.length, playerSeconds: +time.toFixed(3) } : {}),
      orderAtFinish: rankRacers(entries).map(({ driver, progress }) => ({
        car: driver.number, laps: progress.laps, nextGate: progress.nextGate + 1,
        startGate: progress.startGate + 1, nextArc: lapArc(progress), checkpoints: passedArcs(progress)
      }))
    });
    raceStatus.textContent = buggy ? 'Finished · Place ' + finishers.length : raceNumber === racesPerSeries
      ? 'Series complete · ' + racesPerSeries + ' races' : 'Race ' + raceNumber + ' complete';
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
    }
    const driver = pool.get(model);
    driver.human = human;
    driver.slot = slot;
    return driver;
  }

  function startOnlineRace(message) {
    onlineRound = message;
    lapsPerRace = validLapCount(message.laps) ? message.laps : defaultLaps;
    const grid = Array.from({ length: message.seats ?? seatCount }, (_, slot) =>
      onlineDriver(slot, message.players.find(player => player.slot === slot) ?? null));
    buggy = grid.find(driver => driver.human?.id === room.id);
    rivals = grid.filter(driver => driver !== buggy);
    drivers.splice(0, drivers.length, ...grid);
    showGrid();
    ready = false;
    nextSend = 0;
    returnButton.hidden = true;
    lobby.hide();
    resetLabel.textContent = 'Leave room';
    resetButton.title = 'Leave room (R)';
    main.classList.add('online-race');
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
        returnButton.hidden = !onlineRound || message.racing;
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
        entry.cells[0].textContent = entry.driver.number + ' · ' + vehicleNames[entry.driver.model] + ' (AI)';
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
    for (const [kind, other, x, y, z, strength] of state.impacts ?? []) {
      if (kind === 2 && (!entries[other] || owns(entries[other].driver))) continue;
      playImpact(entry.driver, kind, other, { x, y, z }, strength);
    }
    const [gate, laps, started] = state.progress;
    entry.progress.nextGate = Math.min(gateCount - 1, Math.max(0, Math.trunc(gate)));
    entry.progress.laps = Math.min(lapsPerRace, Math.max(0, Math.trunc(laps)));
    entry.progress.started = Boolean(started);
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
    driver.onObstacleImpact = (obstacle, speed) => {
      if (speed < .55) return;
      const strength = T.MathUtils.clamp(speed / 10, .12, 1);
      playImpact(driver, obstacle.dinosaur ? 1 : 0, -1, driver.root.position, strength, true);
    };
  }

  function playImpact(driver, kind, other, position, strength, relay = false) {
    const key = driver.number + '/' + kind + '/' + other;
    const now = performance.now();
    if (now - (impactTimes.get(key) ?? -Infinity) < 165) return;
    impactTimes.set(key, now);
    audio.play(collisionSounds[kind], position, .11 + .73 * strength);
    if (relay && onlineRound) {
      if (!pendingImpacts.has(driver)) pendingImpacts.set(driver, []);
      const impacts = pendingImpacts.get(driver);
      if (impacts.length < 4) impacts.push([kind, other, position.x, position.y, position.z, strength]);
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

  function setPaused(value) {
    if (onlineRound) return;
    paused = value;
    keyboard.clear();
    pointers.clear();
    resumeButton.hidden = !paused;
    showRaceMenu(paused);
    raceStatus.textContent = paused ? 'Paused' : countdownRemaining > 0 ? 'Get ready · ' + formatLapCount(lapsPerRace)
      : winner ? 'Finished · Place ' + finishers.length : runningStatus();
    showCountdown();
  }

  function showRaceMenu(open) {
    racePanel.hidden = !open;
    raceMenu.setAttribute('aria-expanded', String(open));
    raceMenuLabel.textContent = buggy && !onlineRound && !winner
      ? open ? 'Resume' : 'Pause'
      : open ? 'Close' : 'Menu';
  }

  function toggleRaceMenu() {
    if (buggy && !onlineRound && !winner) setPaused(!paused);
    else showRaceMenu(racePanel.hidden);
  }

  function toggleFocus() {
    blur = !blur;
    focusButton.setAttribute('aria-pressed', String(blur));
    focusText.textContent = blur ? 'Tilt-shift on' : 'Tilt-shift off';
  }

  function watchNext() {
    if (!rivals.length) return;
    watchedIndex = (watchedIndex + 1) % rivals.length;
    const { cells, progress, finished } = entries[watchedIndex];
    spectateButton.textContent = 'Watching ' + cells[0].textContent;
    checkpointBird.reset(finished ? progress.startGate : progress.nextGate);
    birdViewYaw = undefined;
    follow.copy(watched().root.position);
    shownSpeed = -1;
  }

  window.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyB') {
      if (!event.repeat) toggleBirdCamera();
      return;
    }
    if (ready) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) toggleRaceMenu();
      return;
    }
    if (!buggy && event.code === 'KeyC') {
      if (!event.repeat) watchNext();
      return;
    }
    if (!controlKeys.has(event.code) || (!buggy && event.code !== 'KeyR' && event.code !== 'KeyF')) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (paused && (event.code === 'KeyW' || event.code === 'ArrowUp')) setPaused(false);
    keyboard.add(event.code);
    if (event.repeat) return;
    if (event.code === 'KeyR') resetOrLeave();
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
      if (paused && button.dataset.drive === 'KeyW') setPaused(false);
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
  function toggleBirdCamera() {
    birdCamera = !birdCamera;
    birdViewYaw = undefined;
    birdCameraButton.setAttribute('aria-pressed', String(birdCamera));
  }
  birdCameraButton.addEventListener('click', toggleBirdCamera);
  spectateButton.addEventListener('click', watchNext);
  setup.addEventListener('submit', startPlayerRace);
  joinCode.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    setup.requestSubmit(setup.querySelector('[value="join"]'));
  });
  raceMenu.addEventListener('click', event => {
    toggleRaceMenu();
    if (event.detail) raceMenu.blur();
  });
  resumeButton.addEventListener('click', () => setPaused(false));
  returnButton.addEventListener('click', () => showLobby());
  document.querySelector('#race-log').addEventListener('click', () => raceLog.download());
  resetButton.addEventListener('click', event => {
    resetOrLeave();
    if (event.detail) event.currentTarget.blur();
  });

  function resetOrLeave() {
    if (room) leaveRoom();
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
    if (!paused) checkpointBird.step(dt);
    if (ready || paused || countdownRemaining > 0) {
      foliage.step([], dt, dinosaurs);
      return;
    }
    const contactFade = Math.exp(-22 * dt);
    for (const driver of drivers) driver.contactOffset.multiplyScalar(contactFade);
    if (winner && !buggy) {
      parkingTime += dt;
      parking.step(winner, dt, { allowPunts: false });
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
    foliage.step(drivers, dt, dinosaurs);
    vines.step(drivers, dt);
    leafDebris.step(dt);
  }

  function raceStep(dt) {
    raceLog.advance(dt);
    let handling;
    let throttle = 0;
    let drifting = false;
    const playerRacing = buggy && !winner;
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
          bumpCars(drivers[i], drivers[j], moveA, moveB, (position, speed) => {
            playImpact(drivers[i], 2, drivers[j].slot ?? j, position, Math.min(1, speed / 12), moveA);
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
    const newFinishers = [];
    for (const entry of entries) {
      if (entry.finished || !owns(entry.driver)) continue;
      const { driver, progress } = entry;
      const gate = progress.nextGate;
      const laps = progress.laps;
      const crossing = recordCrossing(progress, driver.root.position);
      if (crossing !== null) {
        const time = raceLog.time() - (1 - crossing) * dt;
        if (driver === watched() && progress.laps < lapsPerRace) checkpointBird.follow(progress.nextGate);
        raceLog.write('checkpoint', { car: driver.number, gate: gate + 1, arc: lapArc(progress, gate) });
        if (gate === progress.startGate) {
          if (progress.laps > laps) {
            raceLog.write('lap', { car: driver.number, lap: progress.laps, seconds: +(time - entry.lapStarted).toFixed(3) });
          }
          entry.lapStarted = time;
        }
        if (progress.laps >= lapsPerRace) newFinishers.push({ entry, crossing, time });
      }
    }
    newFinishers.sort((a, b) => a.crossing - b.crossing);
    const onlineTime = onlineRound && newFinishers.length ? (Date.now() + room.clockOffset - onlineRound.at) / 1000 : 0;
    for (const { entry, crossing, time } of newFinishers) {
      finishRace(entry, onlineRound ? Math.max(0, onlineTime - (1 - crossing) * dt) : time);
      if (!buggy) break;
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
    if (!paused && countdownRemaining > 0) {
      const timeToGo = countdownRemaining;
      countdownRemaining = Math.max(0, countdownRemaining - elapsed);
      if (countdownRemaining === 0) {
        advanceBy = Math.min(dt, elapsed - timeToGo);
        accumulator = 0;
        goRemaining = goDuration;
        raceStatus.textContent = runningStatus();
        raceLog.write('green-flag');
        audio.play('squawk', checkpointBird.root.position, .82);
      }
      showCountdown();
    } else if (!paused && goRemaining > 0) {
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
    sendFootprints();
    paintFootprints();
    tireTracks.flush();
    spray.upload();
    raceLog.save(now);
    presentation.apply(accumulator / physicsStep);
    for (const { driver } of entries) updateCrashWheels(driver, paused ? 0 : dt);
    updateDizzyMarkers(now);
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
    audio.update(drivers, checkpointBird, aim,
      Math.atan2(camera.position.x - aim.x, camera.position.z - aim.z),
      !winner && held('Space'), buggy, speedFactor, paused,
      !ready && countdownRemaining === 0 && !winner);
    const lightingTarget = watchBird ? checkpointBird.root.position : follow;
    sun.target.position.copy(lightingTarget);
    sun.position.copy(lightingTarget).add(sunOffset);

    const speed = cameraTarget ? Math.round(cameraTarget.velocity.length() * cameraSpeedFactor * 3.6) : 0;
    if (cameraTarget) hud.update(now, cameraTarget);
    hud.showDrift(buggy, camera, Boolean(buggy && !paused && !winner && !watchBird &&
      countdownRemaining === 0 && !buggy.airborne && !buggy.dizzy && speed > 8 && held('Space')));
    if (cameraTarget && speed !== shownSpeed) {
      speedText.textContent = String(speed).padStart(2, '0');
      meter.style.strokeDashoffset = 1 - Math.min(1, speed / (cameraTarget.topSpeed * 3.6));
      shownSpeed = speed;
    }
    for (const { cells, progress, finished } of entries) {
      const toFinish = progress.started && progress.nextGate === progress.startGate && progress.laps + 1 === lapsPerRace;
      const next = finished ? 'DONE' : toFinish ? 'FIN' : String(lapArc(progress));
      if (cells[2].textContent !== next) cells[2].textContent = next;
      const laps = String(progress.laps);
      if (cells[3].textContent !== laps) cells[3].textContent = laps;
    }
    try {
      focus.draw(scene, blur && !watchBird);
    } finally {
      presentation.restore();
    }
  }

  if (playerEnabled) {
    wildlife.reset(Math.floor(Math.random() * 2 ** 32));
    showSetup();
    racerName.value = sessionStorage.getItem('stone-age-racer-name') ?? '';
    const code = normalizeRoomCode(options.get('join'));
    if (code) {
      const cleaned = new URL(location.href);
      cleaned.searchParams.delete('join');
      history.replaceState(null, '', cleaned);
      joinCode.value = code;
      joinRoom('join', new FormData(setup).get('vehicle'), code, racerName.value);
    }
  }
  else {
    setGrid(null, 3);
    restartSeries();
  }
  resize();
  frame(previous);
  renderer.setAnimationLoop(frame);
}

export async function initialize() {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    console.error(error);
    return 'The proving ground needs WebGL 2. Try a browser with hardware acceleration enabled.';
  }
  if (options.get('bird') === 'study') {
    document.querySelector('main').classList.add('bird-study');
    const { startBirdStudy } = await import('./bird-study.js');
    const viewport = document.querySelector('#viewport');
    viewport.setAttribute('aria-label', 'Checkpoint bird study with wings extended horizontally');
    startBirdStudy(renderer, viewport, options.get('view') === 'top');
  } else {
    start(renderer);
  }
}
