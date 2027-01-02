import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';

globalThis.location = { search: '' };
const { makeLapTracker, rankRacers } = await import('../src/checkpoints.js');

test('average lap time determines position ahead of finish order and untimed racers', () => {
  const position = new Vector3();
  const racer = (number, laps, total, finishedAt = null) => ({
    driver: { number, root: { position } },
    progress: makeLapTracker(position, 0, 0),
    lapTiming: { total, laps },
    finishedAt
  });
  const earlyFinisher = racer(1, 2, 48, 50);
  const fasterFinisher = racer(2, 2, 44, 53);
  const stillRacing = racer(3, 1, 23);
  const untimed = racer(4, 0, 0);

  assert.deepEqual(rankRacers([untimed, earlyFinisher, stillRacing, fasterFinisher]), [
    fasterFinisher, stillRacing, earlyFinisher, untimed
  ]);
});
