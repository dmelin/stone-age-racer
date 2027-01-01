import { Vector3 } from 'three';
import { rankRacers } from './checkpoints.js';
import { mapTrackPosition, trackOutline } from './track-map.js';

const get = id => document.getElementById(id);
const ordinal = place => ({ 1: 'st', 2: 'nd', 3: 'rd' })[place] ?? 'th';

export function makeRaceHud() {
  const overlay = document.querySelector('.race-hud');
  const number = get('place-number');
  const suffix = get('place-suffix');
  const laps = get('hud-lap');
  const arc = get('hud-arc');
  const size = get('field-size');
  const order = get('race-order');
  const markers = get('race-minimap-cars');
  get('race-minimap-track').setAttribute('d', trackOutline);
  const drift = get('drift-indicator');
  const driftPoint = new Vector3();
  let nextUpdate = 0;
  let rows = new Map();
  let lapsPerRace;

  return {
    show(entries, lapCount, player) {
      lapsPerRace = lapCount;
      overlay.hidden = false;
      size.textContent = entries.length;
      nextUpdate = 0;
      let playerMarker;
      rows = new Map(entries.map(entry => {
        const isPlayer = entry.driver === player;
        const row = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = entry.racer;
        const time = document.createElement('span');
        const position = document.createElement('span');
        row.append(time, position, label);
        row.style.setProperty('--race-color', entry.color);
        row.classList.toggle('local-player', isPlayer);
        const marker = document.createElementNS(markers.namespaceURI, 'circle');
        marker.setAttribute('r', isPlayer ? 2.8 : 1.7);
        marker.setAttribute('fill', entry.color);
        if (isPlayer) playerMarker = marker;
        return [entry, { row, marker, time, position, isPlayer }];
      }));
      order.replaceChildren();
      markers.replaceChildren(...Array.from(rows.values(), ({ marker }) => marker));
      if (playerMarker) markers.append(playerMarker);
    },
    hide() {
      overlay.hidden = true;
      drift.hidden = true;
    },
    update(now, watched) {
      for (const [entry, { marker }] of rows) {
        const [x, y] = mapTrackPosition(entry.driver.root.position);
        marker.setAttribute('cx', x.toFixed(2));
        marker.setAttribute('cy', y.toFixed(2));
      }
      if (now < nextUpdate) return;
      nextUpdate = now + 100;
      rankRacers([...rows.keys()]).forEach((entry, index) => {
        const { row, time, position, isPlayer } = rows.get(entry);
        const { driver, racer, progress, finished } = entry;
        const place = index + 1;
        const rank = place + ordinal(place);
        if (finished) {
          const seconds = entry.finishedAt.toFixed(1) + ' s';
          if (time.textContent !== seconds) time.textContent = seconds;
          if (position.textContent !== rank) position.textContent = rank;
        }
        const active = driver === watched;
        row.classList.toggle('watched', active);
        const role = isPlayer ? ', you' : active ? ', followed racer' : '';
        row.setAttribute('aria-label', rank + (finished ? ', ' + time.textContent : '') + ', ' + racer + role);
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
