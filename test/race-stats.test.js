import assert from 'node:assert/strict';
import test from 'node:test';
import { validCar } from '../src/race-protocol.js';
import { makeRaceStats } from '../src/race-stats.js';

test('race stats keep the longest uninterrupted air and drift runs and weight sand time by tire', () => {
  const stats = makeRaceStats();
  const { totals } = stats;
  stats.sample(.5, true, true, 4);
  stats.sample(1, false, true, 1);
  stats.sample(.5, false, true, 3);
  stats.sample(.75, true, false, 4);
  stats.sample(1, false, false, 4);
  stats.sample(.25, false, true, 0);

  assert.equal(totals.longestAirTime, .75);
  assert.equal(totals.longestDrift, 1.5);
  assert.equal(totals.offroadTime, 1.625);
});

test('repeated contact with the same obstacle only counts once until the car breaks contact', () => {
  const stats = makeRaceStats();
  const dinosaur = {};
  stats.impact('dinosaurCollisions', dinosaur, 1);
  stats.impact('dinosaurCollisions', dinosaur, 1.25);
  stats.impact('dinosaurCollisions', dinosaur, 1.4);
  stats.impact('dinosaurCollisions', {}, 1.41);
  stats.impact('dinosaurCollisions', dinosaur, 2);
  assert.equal(stats.totals.dinosaurCollisions, 3);
});

test('car snapshots accept race totals and older payloads and reject invalid counts or durations', () => {
  const state = { pose: Array(18).fill(0), progress: [0, 0, 0], finish: null };
  const stats = makeRaceStats().totals;
  assert.equal(validCar(state), true);
  assert.equal(validCar({ ...state, stats: { ...stats, punts: 2, offroadTime: 1.25 } }), true);
  assert.equal(validCar({ ...state, stats: { ...stats, punts: .5 } }), false);
  assert.equal(validCar({ ...state, stats: { ...stats, offroadTime: -1 } }), false);
});
