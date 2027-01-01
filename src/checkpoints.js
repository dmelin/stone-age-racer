import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { randomFrom } from './buggy.js';
import { finishMeter, isCrossroads, isEight, isStoneback, stonebackGateMeters, trackForward, trackLength, trackPosition } from './track.js';

const opening = 3.10;

function makeGate(meter) {
  const center = trackPosition(meter, 0, new T.Vector3());
  const forward = trackForward(meter);
  return { meter, center, forward, right: new T.Vector3(-forward.z, 0, forward.x) };
}

const checkpointMeters = isStoneback ? stonebackGateMeters
  : (isCrossroads ? [.32, .45, .61, .84] : isEight ? [.23, .435, .565, .81] : [.28, .49, .69, .88])
    .map(fraction => fraction * trackLength);
const gates = [finishMeter, ...checkpointMeters].map(makeGate);
export const gateCount = gates.length;
const wrapGate = gate => T.MathUtils.euclideanModulo(gate, gateCount);
const forwardMeters = (start, end) => T.MathUtils.euclideanModulo(end - start, trackLength);

export function startGates(count) {
  const starts = [0];
  for (let group = 1; group < count; group++) {
    const target = trackLength * group / count;
    // Leave enough later arches for the remaining groups.
    let best = starts.at(-1) + 1;
    for (let gate = best + 1; gate <= gateCount - count + group; gate++) {
      if (Math.abs(forwardMeters(finishMeter, gates[gate].meter) - target)
        < Math.abs(forwardMeters(finishMeter, gates[best].meter) - target)) best = gate;
    }
    starts.push(best);
  }
  return starts;
}

export const gateMeter = gate => gates[gate].meter;
export const lapArc = (progress, gate = progress.nextGate) => wrapGate(gate - progress.startGate) + 1;
export const passedArcs = progress => progress.started ? (lapArc(progress) - 1 || gateCount) : 0;

function makeRoute(start, length) {
  const segments = Math.ceil(length / 2);
  const points = Array.from({ length: segments + 1 }, (_, index) =>
    trackPosition(start + length * index / segments, 0, new T.Vector3()));
  return { length, points };
}

const sectorRoutes = gates.map(({ meter }, nextGate) => {
  const start = gates[wrapGate(nextGate - 1)].meter;
  return makeRoute(start, forwardMeters(start, meter));
});

function routeFraction({ points }, position) {
  let closest = Infinity;
  let fraction = 0;
  for (let index = 0; index < points.length - 1; index++) {
    const a = points[index], b = points[index + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const x = position.x - a.x, z = position.z - a.z;
    const t = T.MathUtils.clamp((x * dx + z * dz) / (dx * dx + dz * dz), 0, 1);
    const distance = (x - dx * t) ** 2 + (z - dz * t) ** 2;
    if (distance < closest) {
      closest = distance;
      fraction = (index + t) / (points.length - 1);
    }
  }
  return fraction;
}

export function raceProgress(progress, position) {
  if (!progress.started) {
    const { approach } = progress;
    return (routeFraction(approach, position) - 1) * approach.length / trackLength;
  }
  const route = sectorRoutes[progress.nextGate];
  const previous = gates[wrapGate(progress.nextGate - 1)].meter;
  const meters = forwardMeters(gateMeter(progress.startGate), previous) + routeFraction(route, position) * route.length;
  return progress.laps + Math.min(meters / trackLength, 1 - Number.EPSILON);
}

export function rankRacers(entries) {
  return entries.map(entry => ({
    entry,
    time: entry.finishedAt ?? Infinity,
    progress: entry.finishedAt == null ? raceProgress(entry.progress, entry.driver.root.position) : 0
  })).sort((a, b) => a.time - b.time || b.progress - a.progress)
    .map(({ entry }) => entry);
}

export function distanceToCheckpoint(distance) {
  let closest = trackLength;
  for (const { meter } of gates) closest = Math.min(closest, T.MathUtils.euclideanModulo(meter - distance, trackLength));
  return closest;
}

export function makeLapTracker(position, startGate, startMeter) {
  const approach = makeRoute(startMeter, forwardMeters(startMeter, gateMeter(startGate)));
  return { previous: position.clone(), startGate, approach, nextGate: startGate, started: false, laps: 0 };
}

export function recordCrossing(progress, position) {
  const gate = gates[progress.nextGate];
  const { center, forward, right } = gate;
  const from = (progress.previous.x - center.x) * forward.x + (progress.previous.z - center.z) * forward.z;
  const to = (position.x - center.x) * forward.x + (position.z - center.z) * forward.z;
  let crossing = null;
  if (from <= 0 && to > 0) {
    const t = -from / (to - from);
    const x = T.MathUtils.lerp(progress.previous.x, position.x, t) - center.x;
    const z = T.MathUtils.lerp(progress.previous.z, position.z, t) - center.z;
    if (Math.abs(x * right.x + z * right.z) < opening) {
      if (progress.nextGate === progress.startGate) {
        if (progress.started) progress.laps++;
        progress.started = true;
      }
      progress.nextGate = wrapGate(progress.nextGate + 1);
      crossing = t;
    }
  }
  progress.previous.copy(position);
  return crossing;
}

function makeBoulder(spec, random) {
  const { position, size, tilt, detail } = spec;
  const geometry = new T.IcosahedronGeometry(1, detail);
  const points = geometry.attributes.position;
  const smoothNormals = geometry.attributes.normal.clone();
  const colors = new Float32Array(points.count * 3);
  const tint = new T.Color();
  const base = .82 + random() * .28;
  const phase = random() * Math.PI * 2;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const bulge = 1 + .13 * Math.sin(x * 3.7 + z * 2.8 + phase) * Math.cos(y * 3.8 - z * 2.1)
      + .055 * Math.cos(x * 7.3 + y * 5.4 - z * 5.2 + phase);
    points.setXYZ(i, x * bulge, y * bulge + x * z * .12, z * bulge);
    const seam = Math.sin(y * 8.5 + x * 1.9 + phase);
    tint.set(0x9b947e).multiplyScalar(base + seam * .055 + (bulge - 1) * .32);
    tint.toArray(colors, i * 3);
  }
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const softened = new T.Vector3(), radial = new T.Vector3();
  for (let i = 0; i < normals.count; i++) {
    softened.fromBufferAttribute(normals, i).lerp(radial.fromBufferAttribute(smoothNormals, i), .57).normalize();
    normals.setXYZ(i, softened.x, softened.y, softened.z);
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.scale(...size);
  geometry.rotateX((random() - .5) * .48);
  geometry.rotateY((random() - .5) * .38);
  geometry.rotateZ(tilt);
  geometry.translate(...position);
  return geometry;
}

function caveArch(seed) {
  const random = randomFrom(87 + seed * 31);
  const mirror = seed % 2 ? 1 : -1;
  const sway = () => (random() - .5) * .30;
  const blocks = [];
  const contacts = [];
  function place(x, y, z, width, height, depth, tilt, contactRadius = 0, detail = 2) {
    const position = [mirror * x, y, z];
    blocks.push(makeBoulder({ position, size: [width, height, depth], tilt: mirror * tilt, detail }, random));
    if (contactRadius) contacts.push({ x: position[0], z, radius: contactRadius, height: y + height });
  }

  // Squat buried bases support a few large interlocking boulders.
  place(-4.18, .64, -.12 + sway(), 1.15, 1.31, 1.33, -.30, .98);
  place(4.10, .50, .26 + sway(), 1.06, 1.28, 1.28, .13, .94);
  place(-3.78, 1.96, -.31 + sway(), 1.02, 1.58, 1.18, -.35);
  place(3.75, 2.05, .18 + sway(), 1.00, 1.59, 1.04, .30);
  place(-1.83, 3.49 + sway(), -.29, 2.34, .94, 1.24, .28);
  place(1.51, 3.76 + sway(), .22, 2.26, 1.02, 1.15, -.31);
  place(.22 + sway() * 2, 4.15, -.32, 1.42, .78, 1.07, .15);

  // Loose rubble fans out from the two main masses.
  place(-5.09, .41, -.75, .91, .78, .76, .35, .63);
  place(4.83, .55, -.61, .83, .98, .87, -.22, .62);
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const size = .16 + random() * .29;
      const x = sign * (4.42 + random() * 1.28);
      const z = (random() - .5) * 3.55;
      place(x, size * .29, z, size, size * .78, size * .89, sway(), size * .75, 1);
    }
  }

  const geometry = mergeGeometries(blocks);
  for (const block of blocks) block.dispose();
  return { geometry, contacts };
}

function stoneGrain(albedo = false) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const random = randomFrom(72);
  ctx.fillStyle = albedo ? '#f5f2e9' : '#777';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 250; i++) {
    const x = random() * 128, y = random() * 128, radius = 2 + random() * 7;
    const tint = albedo ? (i % 2 ? '#fff9' : '#736a5555') : (i % 2 ? '#eee5' : '#2225');
    for (const dx of [-128, 0, 128]) {
      for (const dy of [-128, 0, 128]) {
        const u = x + dx, v = y + dy;
        if (u + radius < 0 || u - radius > 128 || v + radius < 0 || v - radius > 128) continue;
        const spot = ctx.createRadialGradient(u, v, 0, u, v, radius);
        spot.addColorStop(0, tint);
        spot.addColorStop(1, albedo ? '#f5f2e900' : '#7770');
        ctx.fillStyle = spot;
        ctx.fillRect(u - radius, v - radius, radius * 2, radius * 2);
      }
    }
  }
  if (albedo) {
    for (let i = 0; i < 1450; i++) {
      ctx.fillStyle = i % 3 ? '#514c3c39' : '#fff8';
      const size = .30 + random() ** 2 * 1.15;
      ctx.fillRect(random() * 128, random() * 128, size, size);
    }
  }
  const texture = new T.CanvasTexture(canvas);
  if (albedo) texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function groundNumber(number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.font = number < 10 ? '900 110px system-ui' : '900 86px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#674532b9';
  ctx.fillStyle = '#f4dbae';
  ctx.strokeText(number, 64, 69);
  ctx.fillText(number, 64, 69);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return new T.MeshStandardMaterial({ map: texture, transparent: true, depthWrite: false, roughness: 1 });
}

export function makeArches(scene, onArch) {
  const stone = new T.MeshStandardMaterial({
    vertexColors: true, roughness: .96, map: stoneGrain(true), bumpMap: stoneGrain(), bumpScale: .085
  });
  const signGeometry = new T.PlaneGeometry(1.35, 1.35);
  const footings = [];
  gates.forEach(({ center, forward, right }, i) => {
    const { geometry, contacts } = caveArch(i + 1);
    const arch = new T.Mesh(geometry, stone);
    arch.position.copy(center);
    arch.rotation.y = Math.atan2(-forward.x, -forward.z);
    arch.castShadow = arch.receiveShadow = true;
    const mark = new T.Mesh(signGeometry, groundNumber(i + 1));
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(0, .012, 2.1);
    arch.add(mark);
    for (const { x, z, radius, height } of contacts) {
      footings.push({
        x: center.x + right.x * x - forward.x * z,
        z: center.z + right.z * x - forward.z * z,
        radius, height
      });
    }
    scene.add(arch);
    onArch?.({ arch, center, forward, right });
  });
  return footings;
}

export function makeStartLines(scene) {
  const chalk = new T.MeshStandardMaterial({ color: 0xe9ce9d, transparent: true, opacity: .76, depthWrite: false });
  const dashGeometry = new T.PlaneGeometry(.31, .29);
  dashGeometry.rotateX(-Math.PI / 2);
  const lines = gates.map(({ center, forward }) => {
    const line = new T.Group();
    line.position.copy(center);
    line.position.y = .009;
    line.rotation.y = Math.atan2(-forward.x, -forward.z);
    for (let row = 0; row < 2; row++) {
      for (let col = row; col < 14; col += 2) {
        const dash = new T.Mesh(dashGeometry, chalk);
        dash.position.set((col - 6.5) * .40, 0, (row - .5) * .33);
        line.add(dash);
      }
    }
    scene.add(line);
    return line;
  });
  return starts => lines.forEach((line, gate) => { line.visible = starts.includes(gate); });
}
