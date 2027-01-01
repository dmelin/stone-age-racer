import { gateMeter, startGates } from './checkpoints.js';
import { finishMeter, gridMeter, isEight } from './track.js';

export const racesPerSeries = 3;
export const restartDelay = 1.65;

const grids = [
  [-1.85, 0, 1.85],
  [0, 1.85, -1.85],
  [1.85, -1.85, 0]
];

export function stageRivals(rivals, raceNumber, player = null, online = false) {
  const lanes = player ? grids[1] : grids[raceNumber - 1];
  const starts = startGates(Math.ceil(rivals.length / lanes.length));
  const groupSize = Math.floor(rivals.length / starts.length);
  const extra = rivals.length % starts.length;
  const setback = player || isEight ? finishMeter - gridMeter : 2;
  let slot = 0;
  starts.forEach((gate, index) => {
    const count = groupSize + Number(index < extra);
    for (let lane = 0; lane < count; lane++, slot++) {
      const driver = rivals[slot];
      driver.lane = count === 1 ? 0 : lanes[lane];
      driver.startGate = gate;
      driver.finishMeter = gateMeter(gate);
      driver.start = driver.finishMeter - setback;
      driver.routeSeed = (raceNumber - 1) * 1.83 + slot * .30;
      driver.autopilot = online ? !driver.human : driver !== player;
    }
  });
  return starts;
}
