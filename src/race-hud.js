import { Vector3 } from 'three';
import { averageLapTime, rankRacers } from './checkpoints.js';
import { mapTrackPosition, trackOutline } from './track-map.js';

const get = id => document.getElementById(id);
const ordinal = place => ({ 1: 'st', 2: 'nd', 3: 'rd' })[place] ?? 'th';
const svg = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);

function makeCarMarker(model, color, radius) {
  let marker;
  if (model === 'speedster') {
    marker = svg('polygon');
    marker.setAttribute('points', `0,${-radius * 1.2} ${radius},${radius * .8} ${-radius},${radius * .8}`);
  } else if (model === 'heavy') {
    marker = svg('rect');
    marker.setAttribute('x', -radius);
    marker.setAttribute('y', -radius);
    marker.setAttribute('width', 2 * radius);
    marker.setAttribute('height', 2 * radius);
  } else {
    marker = svg('circle');
    marker.setAttribute('r', radius);
  }
  marker.setAttribute('fill', color);
  return marker;
}

function moveMarker(marker, position) {
  const [x, y] = mapTrackPosition(position);
  marker.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
}

export function makeRaceHud() {
  const overlay = document.querySelector('.race-hud');
  const number = get('place-number');
  const suffix = get('place-suffix');
  const laps = get('hud-lap');
  const arc = get('hud-arc');
  const size = get('field-size');
  const order = get('race-order');
  const cars = get('race-minimap-cars');
  const wildlife = get('race-minimap-dinosaurs');
  get('race-minimap-track').setAttribute('d', trackOutline);
  const drift = get('drift-indicator');
  const driftPoint = new Vector3();
  let nextUpdate = 0;
  let rows = new Map();
  let dinosaurMarkers = [];
  let lapsPerRace;

  return {
    show(entries, lapCount, player, dinosaurs) {
      lapsPerRace = lapCount;
      overlay.hidden = false;
      size.textContent = entries.length;
      nextUpdate = 0;
      let playerMarker;
      rows = new Map(entries.map(entry => {
        const isPlayer = entry.driver === player;
        const row = document.createElement('li');
        const label = document.createElement('span');
        label.className = 'racer-name';
        const time = document.createElement('span');
        const position = document.createElement('span');
        const average = document.createElement('span');
        average.className = 'average-lap';
        row.append(time, position, label, average);
        row.style.setProperty('--race-color', entry.color);
        row.classList.toggle('local-player', isPlayer);
        const marker = makeCarMarker(entry.driver.model, entry.color, isPlayer ? 2.8 : 1.7);
        if (isPlayer) playerMarker = marker;
        return [entry, { row, marker, time, position, label, average, isPlayer }];
      }));
      order.replaceChildren();
      cars.replaceChildren(...Array.from(rows.values(), ({ marker }) => marker));
      if (playerMarker) cars.append(playerMarker);
      dinosaurMarkers = dinosaurs.map(dinosaur => {
        const marker = svg('path');
        marker.setAttribute('d', 'M-1.6 -1.6 L1.6 1.6 M1.6 -1.6 L-1.6 1.6');
        return { dinosaur, marker };
      });
      wildlife.replaceChildren(...dinosaurMarkers.map(({ marker }) => marker));
    },
    hide() {
      overlay.hidden = true;
      drift.hidden = true;
    },
    update(now, watched) {
      for (const [entry, { marker }] of rows) {
        moveMarker(marker, entry.driver.root.position);
      }
      for (const { dinosaur, marker } of dinosaurMarkers) {
        marker.style.display = dinosaur.visible ? '' : 'none';
        if (dinosaur.visible) moveMarker(marker, dinosaur.position);
      }
      if (now < nextUpdate) return;
      nextUpdate = now + 100;
      rankRacers([...rows.keys()]).forEach((entry, index) => {
        const { row, time, position, label, average, isPlayer } = rows.get(entry);
        const { driver, racer, progress, finished } = entry;
        if (label.textContent !== racer) label.textContent = racer;
        const place = index + 1;
        const rank = place + ordinal(place);
        if (finished) {
          const seconds = entry.finishedAt.toFixed(1) + ' s';
          if (time.textContent !== seconds) time.textContent = seconds;
        }
        if (position.textContent !== rank) position.textContent = rank;
        const averageTime = averageLapTime(entry);
        const hasAverage = Number.isFinite(averageTime);
        const averageText = hasAverage ? averageTime.toFixed(1) + ' s' : '—';
        if (average.textContent !== averageText) average.textContent = averageText;
        const active = driver === watched;
        row.classList.toggle('watched', active);
        const role = isPlayer ? ', you' : active ? ', followed racer' : '';
        const averageLabel = hasAverage ? ', average lap ' + averageText : ', no completed lap time';
        row.setAttribute('aria-label', rank + (finished ? ', ' + time.textContent : '') + ', ' + racer + role + averageLabel);
        if (order.children[index] !== row) order.insertBefore(row, order.children[index] ?? null);
        if (active) {
          number.textContent = place;
          suffix.textContent = ordinal(place);
          laps.textContent = 'Lap ' + Math.min(progress.laps + 1, lapsPerRace) + '/' + lapsPerRace;
          const arch = progress.nextGate + 1;
          arc.textContent = finished ? 'Finished' : !progress.started ? 'Start at arch ' + arch
            : progress.nextGate === progress.startGate && progress.laps + 1 === lapsPerRace ? 'Finish at arch ' + arch
            : 'Next arch ' + arch;
        }
      });
    },
    showDrift(driver, camera, active) {
      drift.hidden = !active;
      if (!active) return;
      camera.updateMatrixWorld();
      driftPoint.copy(driver.root.position);
      driftPoint.y += 1.45;
      driftPoint.project(camera);
      if (Math.abs(driftPoint.x) > 1 || Math.abs(driftPoint.y) > 1 || Math.abs(driftPoint.z) > 1) {
        drift.hidden = true;
        return;
      }
      const x = (driftPoint.x + 1) * innerWidth / 2;
      const y = (1 - driftPoint.y) * innerHeight / 2;
      drift.style.transform = 'translate(' + x + 'px, ' + y + 'px) translate(-50%, -100%)';
    }
  };
}
