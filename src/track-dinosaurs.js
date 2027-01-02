import { MathUtils, Vector3 } from 'three';
import { randomFrom } from './buggy.js';
import { makeSauropod } from './sauropod.js';
import { makeStegosaurus } from './stegosaurus.js';
import { trackLength, trackPosition } from './track.js';

const dinosaurFactories = [makeSauropod, makeStegosaurus];
const dinosaurCount = Math.floor(trackLength / 150);
const passingClearance = 3.1;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function makeTrackDinosaurs(scene, habitat, forage, rocks, footprint, textureLoader) {
  const slots = Array.from({ length: dinosaurCount }, (_, index) => {
    const anchor = trackPosition(index * trackLength / dinosaurCount, 0, new Vector3());
    const candidates = [...habitat.nodes].sort((a, b) => distance(a, anchor) - distance(b, anchor));
    return { candidates, factory: null, dinosaur: null };
  });
  const dinosaurs = [];
  let receivedFoodMask = 0;

  function reset(seed) {
    const random = randomFrom(seed);
    let previousFactory;
    const occupied = [];
    receivedFoodMask = 0;
    for (const [index, slot] of slots.entries()) {
      let factory = previousFactory;
      if (!previousFactory || random() < .9) {
        const alternatives = dinosaurFactories.filter(candidate => candidate !== previousFactory);
        factory = alternatives[Math.floor(random() * alternatives.length)] ?? previousFactory;
      }
      previousFactory = factory;
      if (slot.factory !== factory) {
        if (slot.dinosaur) {
          for (const collider of slot.dinosaur.colliders) rocks.splice(rocks.indexOf(collider), 1);
          slot.dinosaur.dispose();
        }
        slot.factory = factory;
        slot.dinosaur = factory(scene, habitat, forage, footprint, (from, to) => dinosaurs.every(peer => {
          if (peer === slot.dinosaur || !peer.visible) return true;
          const dx = to.x - from.x, dz = to.z - from.z;
          const x = peer.position.x - from.x, z = peer.position.z - from.z;
          if (Math.abs(x) > Math.abs(dx) + passingClearance
            || Math.abs(z) > Math.abs(dz) + passingClearance) return true;
          const along = x * dx + z * dz;
          if (along <= 0) return true;
          const t = MathUtils.clamp(along / (dx * dx + dz * dz), 0, 1);
          return (x - dx * t) ** 2 + (z - dz * t) ** 2 >= passingClearance ** 2;
        }), textureLoader);
        dinosaurs[index] = slot.dinosaur;
        rocks.push(...slot.dinosaur.colliders);
      }
      const free = candidate => habitat.clearRollingRocks(candidate, candidate);
      const spawn = slot.candidates.find(candidate => free(candidate)
        && occupied.every(other => distance(other, candidate) >= 7))
        ?? slot.candidates.find(candidate => free(candidate)
          && occupied.every(other => distance(other, candidate) >= passingClearance));
      slot.dinosaur.reset(spawn, index);
      if (spawn) occupied.push(spawn);
    }
  }

  return {
    dinosaurs,
    reset,
    snapshot() {
      const foodMask = forage.reduce((mask, plant, i) => mask | (Number(!plant.available()) << i), 0);
      return { poses: dinosaurs.map(dinosaur => dinosaur.snapshot()), foodMask };
    },
    receive({ poses, foodMask }) {
      if (poses.length !== dinosaurs.length) return;
      dinosaurs.forEach((dinosaur, index) => dinosaur.receive(poses[index]));
      forage.forEach((plant, index) => {
        const bit = 1 << index;
        if (!(foodMask & bit) || (receivedFoodMask & bit)) return;
        let closest, nearest = Infinity;
        for (const [x, z] of poses) {
          const reach = Math.hypot(x - plant.x, z - plant.z);
          if (reach >= nearest) continue;
          closest = { x, z };
          nearest = reach;
        }
        plant.eat(closest);
      });
      receivedFoodMask = foodMask;
    }
  };
}
