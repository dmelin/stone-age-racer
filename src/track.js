import * as T from 'three';
import { stonebackGates, stonebackJunctions, stonebackJumps, stonebackPoints } from './stoneback-layout.js';
import { trackId } from './track-selection.js';
export { trackId, trackName } from './track-selection.js';

export const halfWidth = 3.05;
const fenceOffset = halfWidth + 5;
const loopScale = 1.8;
export const isEight = trackId === 'eight';
export const isCrossroads = trackId === 'crossroads';
export const isStoneback = trackId === 'stoneback';
const dirtPoints = [
  [0, 0], [-1, 8], [-7, 13], [-16, 11], [-19, 4], [-13, -1],
  [-16, -8], [-12, -15], [-3, -16], [3, -11], [1, -6]
].map(([x, z]) => new T.Vector3(x * loopScale, 0, z * loopScale));
const crossroadsPoints = [
  [-32, 0], [0, 0], [33, 0], [45, 0], [49, -6], [48, -22],
  [40, -30], [24, -30], [16, -24], [16, -14], [16, 0], [16, 16],
  [13, 24], [7, 27], [-7, 27], [-14, 23], [-16, 16], [-16, 0],
  [-16, -17], [-20, -25], [-34, -28], [-46, -23], [-50, -12], [-47, -4], [-42, 0]
].map(([x, z]) => new T.Vector3(x, 0, z));
const points = isEight ? Array.from({ length: 64 }, (_, i) => {
  const angle = 2 * Math.PI * i / 64;
  return new T.Vector3(34 * Math.sin(angle), 0, 21 * Math.sin(2 * angle));
}) : isCrossroads ? crossroadsPoints : isStoneback
  ? stonebackPoints.map(([x, z]) => new T.Vector3(x, 0, z)) : dirtPoints;
const loop = new T.CatmullRomCurve3(points, true, 'centripetal');

const sections = isStoneback ? 2000 : isCrossroads ? 760 : isEight ? 480 : 320;
if (trackId !== 'dirt') loop.arcLengthDivisions = sections * 4;
export const trackLength = loop.getLength();
// Flat sections within each track's first bend.
export const finishMeter = { dirt: 14.5, eight: 35, crossroads: 82, stoneback: 20 }[trackId];
export const gridMeter = finishMeter - (isEight ? 7.8 : 5.2);
export const crossoverMeter = isEight ? trackLength / 2 : null;
function meterAtPoint(index) {
  const lengths = loop.getLengths();
  const sample = index * loop.arcLengthDivisions / points.length;
  return T.MathUtils.lerp(lengths[Math.floor(sample)], lengths[Math.ceil(sample)], sample % 1);
}
export const crossoverMeters = isStoneback ? stonebackJunctions.map(meterAtPoint) : isCrossroads
  ? [10, 17].map(index => loop.getLengths()[Math.round(index * loop.arcLengthDivisions / points.length)])
  : crossoverMeter === null ? [] : [crossoverMeter];
export const jumpMeters = isStoneback ? stonebackJumps.map(meterAtPoint) : crossoverMeters;
export const stonebackGateMeters = isStoneback ? stonebackGates.map(meterAtPoint) : [];
const dirtRepeats = Math.round(trackLength / 4.5);
const samples = Array.from({ length: sections + 1 }, (_, i) => {
  const t = i / sections;
  const point = loop.getPointAt(t);
  const tangent = loop.getTangentAt(t);
  const outward = new T.Vector3(tangent.z, 0, -tangent.x).normalize();
  return { point, outward, fence: point.clone().addScaledVector(outward, fenceOffset) };
});
export function trackPosition(distance, lane, target) {
  const index = T.MathUtils.euclideanModulo(distance, trackLength) / trackLength * sections;
  const section = Math.floor(index);
  const blend = index - section;
  const a = samples[section], b = samples[section + 1];
  return target.copy(a.point).addScaledVector(a.outward, lane)
    .lerp(b.point, blend).addScaledVector(b.outward, lane * blend);
}

export function trackForward(meter) {
  return trackPosition(meter + .25, 0, new T.Vector3())
    .sub(trackPosition(meter - .25, 0, new T.Vector3())).normalize();
}

export function isOnTrack(x, z, clearance = 0) {
  const radius = halfWidth + clearance;
  for (let i = 0; i < sections; i++) {
    const a = samples[i].point, b = samples[i + 1].point;
    const dx = b.x - a.x, dz = b.z - a.z;
    const offsetX = x - a.x, offsetZ = z - a.z;
    if (Math.abs(offsetX) > radius + 1 || Math.abs(offsetZ) > radius + 1) continue;
    const t = T.MathUtils.clamp((offsetX * dx + offsetZ * dz) / (dx * dx + dz * dz), 0, 1);
    if ((offsetX - t * dx) ** 2 + (offsetZ - t * dz) ** 2 <= radius ** 2) return true;
  }
  return false;
}

export function isInfield(x, z, clearance = 0) {
  const radius = halfWidth + clearance;
  let inside = false;
  for (let i = 0; i < sections; i++) {
    const a = samples[i].point, b = samples[i + 1].point;
    const dx = b.x - a.x, dz = b.z - a.z;
    if ((a.z > z) !== (b.z > z) && x < a.x + dx * (z - a.z) / dz) inside = !inside;
    const ax = x - a.x, az = z - a.z;
    if (Math.abs(ax) > radius + 1 || Math.abs(az) > radius + 1) continue;
    const t = T.MathUtils.clamp((ax * dx + az * dz) / (dx * dx + dz * dz), 0, 1);
    if ((ax - t * dx) ** 2 + (az - t * dz) ** 2 <= radius ** 2) return false;
  }
  return inside;
}

// Bridge the outside of recessed bends so the fence never crosses itself.
const ordered = samples.slice(0, -1).flatMap(sample => trackId !== 'dirt'
  ? [sample.fence, sample.point.clone().addScaledVector(sample.outward, -fenceOffset)] : [sample.fence])
  .sort((a, b) => a.x - b.x || a.z - b.z);
function hullSide(points) {
  const side = [];
  for (const point of points) {
    while (side.length > 1) {
      const a = side.at(-2), b = side.at(-1);
      if ((b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x) > 0) break;
      side.pop();
    }
    side.push(point);
  }
  return side.slice(0, -1);
}
const hull = hullSide(ordered).concat(hullSide(ordered.toReversed()));
const perimeter = [0];
for (let i = 0; i < hull.length; i++) {
  perimeter.push(perimeter[i] + hull[i].distanceTo(hull[(i + 1) % hull.length]));
}
const fenceLength = perimeter.at(-1);
const postCount = Math.ceil(fenceLength / 2.45);
const posts = Array.from({ length: postCount }, (_, i) => {
  const distance = i * fenceLength / postCount;
  const edge = perimeter.findIndex(end => end > distance) - 1;
  const t = (distance - perimeter[edge]) / (perimeter[edge + 1] - perimeter[edge]);
  return hull[edge].clone().lerp(hull[(edge + 1) % hull.length], t);
});

function trackRandom() {
  let seed = 63;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return random;
}

export function makeDirtTexture(featherEdges = true, random = trackRandom()) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const profile = ctx.createLinearGradient(0, 0, 256, 0);
  for (const [stop, tint] of [
    [0, '#9c5e3600'], [.055, '#a86941b2'], [.12, '#a86d46'],
    [.26, '#b27a53'], [.35, '#975e3c'], [.49, '#b98155'],
    [.65, '#98623e'], [.77, '#b07950'], [.91, '#aa7048'], [1, '#9c5e3600']
  ]) profile.addColorStop(stop, tint);
  ctx.fillStyle = featherEdges ? profile : '#ae764d';
  ctx.fillRect(0, 0, 256, 256);

  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 10500; i++) {
    ctx.fillStyle = i % 2 ? '#f5cb983f' : '#633b2a46';
    ctx.fillRect(random() * 256, random() * 256, 1 + random() * 2, 1 + random() * 4);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = featherEdges ? T.ClampToEdgeWrapping : T.RepeatWrapping;
  texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 8;

  return texture;
}

export function makeTrack(scene, tireTracks, mounds) {
  const random = trackRandom();
  const texture = makeDirtTexture(true, random);
  const positions = [], uv = [], indices = [];
  const distances = new Set(samples.map((_, i) => i * trackLength / sections));
  for (const meter of mounds?.meters ?? []) {
    for (let i = -48; i <= 48; i++) distances.add(meter + i * .075);
  }
  const rows = [...distances].sort((a, b) => a - b);
  const columns = mounds ? 24 : 1;
  const stride = columns + 1;
  const point = new T.Vector3();
  let textureDistance = 0;
  let previousCenterHeight = 0;
  rows.forEach((distance, row) => {
    if (trackId !== 'dirt') {
      trackPosition(distance, 0, point);
      const centerHeight = mounds?.heightAt(point.x, point.z) ?? 0;
      if (row > 0) textureDistance += Math.hypot(distance - rows[row - 1], centerHeight - previousCenterHeight);
      previousCenterHeight = centerHeight;
    }
    for (let column = 0; column <= columns; column++) {
      const ratio = column / columns;
      trackPosition(distance, (ratio * 2 - 1) * halfWidth, point);
      const y = .005 + (mounds?.heightAt(point.x, point.z) ?? 0);
      positions.push(point.x, y, point.z);
      uv.push(ratio, (trackId !== 'dirt' ? textureDistance : distance) / trackLength * dirtRepeats);
      if (row + 1 < rows.length && column < columns) {
        const a = row * stride + column;
        indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
      }
    }
  });
  const ribbon = new T.BufferGeometry();
  ribbon.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  ribbon.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  ribbon.setIndex(indices);
  ribbon.computeVertexNormals();
  const surface = new T.Mesh(ribbon, new T.MeshStandardMaterial({ map: texture, transparent: true, depthWrite: false, roughness: 1 }));
  surface.receiveShadow = true;
  tireTracks?.apply(surface.material, false);
  surface.renderOrder = -1;
  scene.add(surface);

  const pose = new T.Object3D();
  const wood = new T.MeshStandardMaterial({ roughness: 1, color: 0xffffff });
  const stakes = new T.InstancedMesh(new T.CylinderGeometry(.13, .17, 1.2, 6), wood, posts.length);
  const rails = new T.InstancedMesh(new T.BoxGeometry(1, .14, .12), wood, posts.length * 2);
  const color = new T.Color();
  posts.forEach((point, i) => {
    const next = posts[(i + 1) % posts.length];
    const dx = next.x - point.x, dz = next.z - point.z;
    pose.position.set(point.x, .60, point.z);
    pose.rotation.set((random() - .5) * .15, random() * 3, (random() - .5) * .15);
    pose.scale.set(1, 1, 1);
    pose.updateMatrix();
    stakes.setMatrixAt(i, pose.matrix);
    stakes.setColorAt(i, color.set(0x775135).multiplyScalar(.85 + random() * .28));
    for (let j = 0; j < 2; j++) {
      pose.position.set((point.x + next.x) / 2, .40 + j * .43, (point.z + next.z) / 2);
      pose.rotation.set(0, -Math.atan2(dz, dx), (random() - .5) * .035);
      pose.scale.set(Math.hypot(dx, dz) + .13, 1, 1);
      pose.updateMatrix();
      rails.setMatrixAt(i * 2 + j, pose.matrix);
      rails.setColorAt(i * 2 + j, color.set(0x8b6241).multiplyScalar(.82 + random() * .30));
    }
  });
  stakes.castShadow = stakes.receiveShadow = rails.castShadow = rails.receiveShadow = true;
  scene.add(stakes, rails);
}

export function containBuggy(position, velocity, clearance) {
  let nearest = Infinity, nx = 0, nz = 0, signed = 0;
  for (let i = 0; i < posts.length; i++) {
    const a = posts[i], b = posts[(i + 1) % posts.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq < .00001) continue;
    const t = T.MathUtils.clamp(((position.x - a.x) * dx + (position.z - a.z) * dz) / lengthSq, 0, 1);
    const x = position.x - a.x - t * dx, z = position.z - a.z - t * dz;
    const distance = x * x + z * z;
    if (distance >= nearest) continue;
    nearest = distance;
    const length = Math.sqrt(lengthSq);
    nx = dz / length;
    nz = -dx / length;
    signed = x * nx + z * nz;
  }
  if (signed <= -clearance) return;
  position.x -= nx * (clearance + signed);
  position.z -= nz * (clearance + signed);
  const push = velocity.x * nx + velocity.z * nz;
  if (push > 0) {
    velocity.x -= nx * push * 1.14;
    velocity.z -= nz * push * 1.14;
  }
}
