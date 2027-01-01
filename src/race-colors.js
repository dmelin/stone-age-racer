export const raceColors = [
  '#ea5144', '#4596eb', '#fae168', '#3dc478', '#b979e3', '#f59336',
  '#43d6d4', '#fc85b2', '#a5d850', '#a4a8ff', '#f4e7d5', '#c88d68'
];

export function shuffledRaceColors(random = Math.random) {
  const colors = [...raceColors];
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [colors[i], colors[j]] = [colors[j], colors[i]];
  }
  return colors;
}
