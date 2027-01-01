import { Vector3 } from 'three';
import { trackLength, trackPosition } from './track.js';

// Both track maps use a 64 by 48 viewBox.
const point = new Vector3();
const route = Array.from({ length: 96 }, (_, index) =>
  trackPosition(index / 96 * trackLength, 0, point).clone());
const xs = route.map(({ x }) => x);
const zs = route.map(({ z }) => z);
const minX = Math.min(...xs), maxX = Math.max(...xs);
const minZ = Math.min(...zs), maxZ = Math.max(...zs);
const midX = (minX + maxX) / 2;
const midZ = (minZ + maxZ) / 2;
const scale = Math.min(56 / (maxX - minX), 40 / (maxZ - minZ));

export function mapTrackPosition({ x, z }) {
  return [32 + (x - midX) * scale, 24 + (z - midZ) * scale];
}

export const trackOutline = 'M' + route.map(position =>
  mapTrackPosition(position).map(value => value.toFixed(1)).join(' ')
).join(' L') + ' Z';
