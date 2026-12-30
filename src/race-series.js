export const lapsPerRace = 5;
export const racesPerSeries = 4;
export const restartDelay = 1.65;

const grids = [
  [-1.85, 0, 1.85],
  [0, 1.85, -1.85],
  [1.85, -1.85, 0],
  [0, -1.85, 1.85]
];

export function stageRivals(rivals, raceNumber) {
  const lanes = grids[raceNumber - 1];
  rivals.forEach((driver, i) => {
    driver.lane = lanes[i];
    driver.start = -2;
    driver.routeSeed = (raceNumber - 1) * 1.83 + i * .30;
    driver.autopilot = true;
  });
}
