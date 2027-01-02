import { makeSauropodModel } from './sauropod-model.js';
import { makeTrackGrazer } from './track-grazer.js';

export function makeSauropod(scene, habitat, forage, footprint, clearHerd, textureLoader) {
  return makeTrackGrazer(makeSauropodModel(scene, footprint, textureLoader), habitat, forage, clearHerd, {
    colliderOffsets: [-.78, 0, .74], colliderRadius: .75, colliderHeight: 2.15,
    forageReach: [2.77, 3.24, 3.08]
  });
}
