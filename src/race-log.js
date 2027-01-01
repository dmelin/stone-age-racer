import { lapArc } from './checkpoints.js';

const storageKey = 'stone-age-racer-race-log-v1';
const maxEvents = 4000;

function readStoredEvents() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(saved) ? saved.slice(-maxEvents) : [];
  } catch {
    return [];
  }
}

export function makeRaceLog(track = 'dirt') {
  const events = readStoredEvents();
  const session = new Date().toISOString();
  let time = 0;
  let series = 0;
  let race = 0;
  let dirty = false;
  let lastFlush = 0;
  let nextSample = 1;
  const stopped = new Map();

  function write(event, data = {}) {
    events.push({ session, series, race, track, time: +time.toFixed(3), event, ...data });
    if (events.length > maxEvents) events.splice(0, events.length - maxEvents);
    dirty = true;
  }

  function flush() {
    if (!dirty) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(events));
    } catch {
      // The in-memory log remains downloadable when local storage is unavailable.
    }
    dirty = false;
  }

  return {
    write,
    startSeries() {
      series++;
    },
    startRace(number, drivers) {
      time = 0;
      race = number;
      nextSample = 1;
      stopped.clear();
      write('race-start', { grid: drivers.map(driver => ({
        car: driver.number, lane: driver.lane, startGate: driver.startGate + 1,
        control: driver.autopilot ? 'AI' : 'player', ...driver.type
      })) });
    },
    time: () => time,
    advance(dt) {
      time += dt;
    },
    sample(entries) {
      if (time < nextSample) return;
      nextSample += 1;
      for (const { driver, progress } of entries) {
        const { x, z } = driver.root.position;
        const speed = +((driver.velocity.length()) * 3.6).toFixed(1);
        const yaw = driver.root.rotation.y;
        const { x: vx, z: vz } = driver.velocity;
        write('car-state', {
          car: driver.number, x: +x.toFixed(2), z: +z.toFixed(2), speed,
          heading: +(((yaw * 180 / Math.PI % 360 + 540) % 360) - 180).toFixed(1),
          forwardSpeed: +((-vx * Math.sin(yaw) - vz * Math.cos(yaw)) * 3.6).toFixed(1),
          sideSpeed: +((vx * Math.cos(yaw) - vz * Math.sin(yaw)) * 3.6).toFixed(1),
          lap: progress.laps, nextGate: progress.nextGate + 1, nextArc: lapArc(progress),
          line: +(driver.line ?? 0).toFixed(2), targetLine: +(driver.targetLine ?? 0).toFixed(2),
          dizzy: +driver.dizzy.toFixed(2), drift: +(driver.drift ?? 0).toFixed(2)
        });
        if (time < 3 || speed > 4 || driver.dizzy > 0) {
          stopped.delete(driver);
          continue;
        }
        const samples = (stopped.get(driver) ?? 0) + 1;
        stopped.set(driver, samples);
        if (samples === 3) write('slow-or-stuck', { car: driver.number, x: +x.toFixed(2), z: +z.toFixed(2) });
      }
    },
    save(now) {
      if (now - lastFlush < 2000) return;
      lastFlush = now;
      flush();
    },
    flush,
    download() {
      flush();
      const file = new Blob([JSON.stringify({ version: 1, events }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'stone-age-race-log.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };
}
