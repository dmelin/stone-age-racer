export const seatCount = 12;
export const defaultLaps = 5;
export const maxLaps = 9;
export const validLapCount = laps => Number.isInteger(laps) && laps >= 1 && laps <= maxLaps;
export const formatLapCount = laps => laps + (laps === 1 ? ' lap' : ' laps');
export const countdownSeconds = 3;
export const sendInterval = 50;
export const footprintBatchSize = 16;

const isNumber = value => Number.isFinite(value) && Math.abs(value) < 1e7;
const isTuple = (value, length) =>
  Array.isArray(value) && value.length === length && [...value].every(isNumber);

export function validCar(state) {
  return isTuple(state?.pose, 18)
    && isTuple(state?.progress, 3)
    && (state.finish === null || (isNumber(state.finish) && state.finish >= 0))
    && (state.lapTiming === undefined || validLapTiming(state.lapTiming, state.progress[1]))
    && (state.stats === undefined || validRaceStats(state.stats))
    && (state.impacts === undefined || validImpacts(state.impacts));
}

function validRaceStats(stats) {
  return stats != null && typeof stats === 'object' && Object.keys(stats).length === 7
    && ['roadkills', 'dinosaurCollisions', 'punts', 'rockCollisions'].every(key =>
      Number.isInteger(stats[key]) && isNumber(stats[key]) && stats[key] >= 0)
    && ['longestAirTime', 'longestDrift', 'offroadTime'].every(key => isNumber(stats[key]) && stats[key] >= 0);
}

function validLapTiming(timing, completedLaps) {
  return timing != null && typeof timing === 'object' && Object.keys(timing).length === 3
    && isNumber(timing.startedAt) && timing.startedAt >= 0
    && isNumber(timing.total) && timing.total >= 0
    && Number.isInteger(timing.laps) && timing.laps >= 0 && timing.laps <= Math.min(completedLaps, maxLaps);
}

function validImpacts(impacts) {
  return Array.isArray(impacts) && impacts.length <= 4 && impacts.every(impact => {
    if (!isTuple(impact, 6) && !isTuple(impact, 8)) return false;
    const [kind, other, , , , strength] = impact;
    if (impact.length === 8) {
      const normalLength = Math.hypot(impact[6], impact[7]);
      if (kind === 1 || normalLength < .99 || normalLength > 1.01) return false;
    }
    return (kind === 0 || kind === 1 ? other === -1
      : kind === 2 && Number.isInteger(other) && other >= 0 && other < seatCount)
      && strength >= 0 && strength <= 1;
  });
}

export function validDinosaurState(state) {
  return Array.isArray(state?.poses) && state.poses.every(pose => isTuple(pose, 11))
    && Number.isInteger(state.foodMask) && state.foodMask >= 0 && state.foodMask <= 0xffff;
}

export const validDinosaurSlot = index => Number.isInteger(index) && index >= 0;

export function validFootprints(prints) {
  return Array.isArray(prints) && prints.length > 0 && prints.length <= footprintBatchSize
    && prints.every(print => isTuple(print, 4) && (print[3] === 0 || print[3] === 1));
}
