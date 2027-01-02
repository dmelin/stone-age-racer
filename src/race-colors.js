export const raceColors = [
  '#ff2424', '#008cff', '#ffed00', '#00f548', '#a64bff', '#ff7900',
  '#00eddf', '#ff48a8', '#95ff00', '#535cff', '#ff29ed', '#ffbd00'
];

export function shuffledRaceColors(random = Math.random) {
  const colors = [...raceColors];
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [colors[i], colors[j]] = [colors[j], colors[i]];
  }
  return colors;
}
