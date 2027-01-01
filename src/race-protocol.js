export const seatCount = 6;
export const countdownSeconds = 3;
export const sendInterval = 50;
export const footprintBatchSize = 16;

const isNumber = value => Number.isFinite(value) && Math.abs(value) < 1e7;
const isTuple = (value, length) =>
  Array.isArray(value) && value.length === length && [...value].every(isNumber);

export function validCar(state) {
  return isTuple(state?.pose, 18)
    && isTuple(state?.progress, 3)
    && (state.finish === null || (isNumber(state.finish) && state.finish >= 0));
}

export const validDinosaur = state => isTuple(state, 10);

export function validFootprints(prints) {
  return Array.isArray(prints) && prints.length > 0 && prints.length <= footprintBatchSize
    && prints.every(print => isTuple(print, 4) && (print[3] === 0 || print[3] === 1));
}
