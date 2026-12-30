export const lapsPerRace = 5;
export const racesPerSeries = 3;
export const restartDelay = 1.65;

const grids = [
  [-1.85, 0, 1.85],
  [0, 1.85, -1.85],
  [1.85, -1.85, 0]
];

export function stageRivals(rivals, raceNumber, player = null) {
  const lanes = player ? grids[1] : grids[raceNumber - 1];
  rivals.forEach((driver, i) => {
    driver.lane = lanes[i % lanes.length];
    driver.start = (player ? -5.2 : -2) - Math.floor(i / lanes.length) * 3.2;
    driver.routeSeed = (raceNumber - 1) * 1.83 + i * .30;
    driver.autopilot = driver !== player;
  });
}
