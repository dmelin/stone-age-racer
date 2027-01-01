import * as T from 'three';
import { randomFrom } from './buggy.js';
import { halfWidth, isCrossroads, isEight, isStoneback, jumpMeters, makeDirtTexture, trackLength, trackPosition } from './track.js';

const bumps = (jumpMeters.length ? [] : [
  {
    meter: 20, radius: .12, crest: .27, bank: 1.65, runout: 1.58, name: 'thin'
  },
  {
    meter: 143, radius: .285, crest: .64, bank: 3.05, runout: .68, name: 'thick'
  }
]).map((spec, i) => {
  const center = trackPosition(spec.meter, 0, new T.Vector3());
  const forward = trackPosition(spec.meter + .5, 0, new T.Vector3())
    .sub(trackPosition(spec.meter - .5, 0, new T.Vector3())).normalize();
  return { ...spec, center, forward, right: new T.Vector3(-forward.z, 0, forward.x), seed: 1.9 + i * 4.7 };
});

const logReach = halfWidth + .61;
const ramps = jumpMeters.map((crossoverMeter, index) => {
  const center = trackPosition(crossoverMeter, 0, new T.Vector3());
  const forward = trackPosition(crossoverMeter + .5, 0, new T.Vector3())
    .sub(trackPosition(crossoverMeter - .5, 0, new T.Vector3())).normalize();
  const right = new T.Vector3(-forward.z, 0, forward.x);
  const log = {
    center: center.clone().addScaledVector(forward, -5.23).setY(1.15),
    forward, right, radius: .435, seed: 8.3 + index * 3,
    name: isStoneback && index < jumpMeters.length - 1 ? 'triple-jump-' + (index + 1)
      : index === 0 || isStoneback ? 'crossover' : 'crossover-2'
  };
  return { center, forward, right, log, meter: crossoverMeter };
});

// Each feature is confined to its own stretch and fades back to grade.
const elevation = (isCrossroads || isStoneback ? [] : isEight
  ? [[.245, 8.5, .47, false], [.35, 7, .08, true, .12], [.742, 8.5, .44, false], [.84, 7, .28, true]]
  : [[.235, 8, .43, false], [.41, 7, .27, true], [.62, 8, .40, false], [.80, 7, .28, true]]
).map(([fraction, length, height, rutted, rutDepth = .90]) => {
  const meter = fraction * trackLength;
  const center = trackPosition(meter, 0, new T.Vector3());
  const segments = [];
  const step = .35;
  let start = trackPosition(meter - length - 3, 0, new T.Vector3());
  for (let distance = meter - length - 3; distance < meter + length + 3; distance += step) {
    const end = trackPosition(distance + step, 0, new T.Vector3());
    const dx = end.x - start.x, dz = end.z - start.z;
    segments.push({ x: start.x, z: start.z, along: distance - meter, dx, dz, inverseLength: 1 / Math.hypot(dx, dz) });
    start = end;
  }
  return { meter, center, length, height, rutted, rutDepth, segments, step };
});

function elevationHeight(x, z) {
  let height = 0;
  for (const feature of elevation) {
    if ((x - feature.center.x) ** 2 + (z - feature.center.z) ** 2 > (feature.length + 3.2) ** 2) continue;
    let closest = halfWidth ** 2, along = 0, across = 0;
    for (const segment of feature.segments) {
      const { dx, dz, inverseLength } = segment;
      const ox = x - segment.x, oz = z - segment.z;
      const t = T.MathUtils.clamp((ox * dx + oz * dz) * inverseLength ** 2, 0, 1);
      const distance = (ox - dx * t) ** 2 + (oz - dz * t) ** 2;
      if (distance < closest) {
        closest = distance;
        along = segment.along + t * feature.step;
        across = (ox * dz - oz * dx) * inverseLength;
      }
    }
    if (closest >= halfWidth ** 2) continue;
    const feather = (1 - T.MathUtils.smoothstep(Math.abs(along), 1, feature.length))
      * (1 - T.MathUtils.smoothstep(Math.abs(across), 2.15, halfWidth - .05));
    if (feature.rutted) {
      const first = 1 - T.MathUtils.smoothstep(Math.hypot((along + 2.25) / 1.18, (across - .78) / .76), .14, 1);
      const second = 1 - T.MathUtils.smoothstep(Math.hypot((along - 1.4) / 1.04, (across + .61) / .63), .14, 1);
      height = Math.max(height, feature.height * feather * (1 - feature.rutDepth * Math.max(first, second)));
    } else {
      height = Math.max(height, feature.height * feather * (.5 + across * feature.bank / (2 * halfWidth)));
    }
  }
  return height;
}

for (const feature of elevation) {
  const before = trackPosition(feature.meter - 4, 0, new T.Vector3());
  const after = trackPosition(feature.meter + 4, 0, new T.Vector3());
  const chord = after.sub(before);
  const inward = before.addScaledVector(chord, .5).sub(feature.center);
  feature.bank = Math.sign(inward.x * chord.z - inward.z * chord.x);
}

function crossingBank(along, signedAcross) {
  const across = Math.abs(signedAcross);
  const apron = 4.77 + .17 * Math.sin(along * .64 + signedAcross * .58);
  if (across >= apron) return 0;
  const width = 1 - T.MathUtils.smoothstep(across, 2.40, apron);
  const crest = -5.18 + .09 * Math.sin(signedAcross * 1.76) + .037 * Math.cos(signedAcross * 5.1);
  if (along < -3.64) {
    const rise = T.MathUtils.clamp((along + 13.82) / 8.63, 0, 1);
    const face = 1 - T.MathUtils.smoothstep(along, crest, -3.64);
    const rough = .046 * Math.sin(along * 2.9 + signedAcross * 2.5) * Math.sin(signedAcross * 3.4 - along * .53);
    return (2.035 + rough) * rise ** 1.52 * face * width;
  }
  if (along <= 4.7 || along > 12.5) return 0;
  const catchBank = T.MathUtils.smoothstep(along, 4.7, 6.7) * (1 - T.MathUtils.smoothstep(along, 7.2, 12.5));
  return .53 * catchBank * width;
}

function crossoverHeight(crossover, x, z) {
  const dx = x - crossover.center.x, dz = z - crossover.center.z;
  if (dx * dx + dz * dz > 16 ** 2) return 0;
  return crossingBank(dx * crossover.forward.x + dz * crossover.forward.z,
    dx * crossover.right.x + dz * crossover.right.z);
}

function bankHeight(bump, distance, across, detail = false) {
  const drift = bankCrest(bump, across);
  const local = distance - drift;
  const spread = local < 0 ? bump.bank : bump.runout;
  const taper = 1 - T.MathUtils.smoothstep(Math.abs(across), 2.26, halfWidth);
  const rise = 1 - T.MathUtils.smoothstep(Math.abs(local), .065, spread * (1 + .11 * Math.sin(across * 1.6)));
  const texture = detail ? .018 * Math.sin(across * 6.7 + distance * 10) * Math.cos(distance * 5.3 - across * 4.6) : 0;
  return taper * rise * (bump.crest + texture);
}

function bankCrest(bump, across) {
  return .10 * Math.sin(across * 1.14 + bump.seed);
}

function logRadius(bump, across) {
  return bump.radius * (1 + .16 * Math.sin(across * 2.1 + bump.seed) + .065 * Math.cos(across * 6));
}

function logHeight(bump, x, z) {
  const dx = x - bump.center.x, dz = z - bump.center.z;
  const across = dx * bump.right.x + dz * bump.right.z;
  if (Math.abs(across) >= logReach) return 0;
  const distance = dx * bump.forward.x + dz * bump.forward.z;
  const offset = distance - .062 * Math.sin(across * 1.91 + bump.seed);
  const radius = logRadius(bump, across);
  return Math.abs(offset) < radius
    ? bump.center.y + bump.radius * .82 + Math.sqrt(radius ** 2 - offset ** 2) : 0;
}

function groundHeight(x, z, includeLogs) {
  let height = elevationHeight(x, z);
  for (const crossing of ramps) {
    height = Math.max(height, crossoverHeight(crossing, x, z));
    if (includeLogs) height = Math.max(height, logHeight(crossing.log, x, z));
  }
  for (const bump of bumps) {
    const dx = x - bump.center.x, dz = z - bump.center.z;
    if (dx * dx + dz * dz > 25) continue;
    const distance = dx * bump.forward.x + dz * bump.forward.z;
    const across = dx * bump.right.x + dz * bump.right.z;
    if (Math.abs(across) >= logReach || Math.abs(distance) > 3.7) continue;
    height = Math.max(height, bankHeight(bump, distance, across, !includeLogs));
    if (!includeLogs) continue;
    height = Math.max(height, logHeight(bump, x, z));
  }
  return height;
}

export const roadMounds = {
  meters: [...ramps.flatMap(({ meter }) => [-13, -9, -5.3, 4.7, 8, 11].map(offset => meter + offset)),
    ...bumps.map(bump => bump.meter),
    ...elevation.filter(feature => feature.rutted).map(feature => feature.meter)],
  heightAt: (x, z) => groundHeight(x, z, false)
};
export const roadHeightAt = (x, z) => groundHeight(x, z, true);

export function roadBumpAt(x, z) {
  for (const crossing of ramps) {
    if (Math.max(crossoverHeight(crossing, x, z), logHeight(crossing.log, x, z)) > .035) return crossing.log.name;
  }
  for (const bump of bumps) {
    const dx = x - bump.center.x, dz = z - bump.center.z;
    const distance = dx * bump.forward.x + dz * bump.forward.z;
    const across = dx * bump.right.x + dz * bump.right.z;
    if (distance > -bump.bank - 1.0 && distance < bump.runout + 1.0 && Math.abs(across) < logReach) {
      return bump.name;
    }
  }
  return null;
}

function barkTexture(rugged = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = rugged ? '#65513d' : '#937357';
  ctx.fillRect(0, 0, 256, 128);
  const random = randomFrom(72);
  for (let i = 0; i < 1450; i++) {
    const x = random() * 256, y = random() * 128;
    const length = 2 + random() ** 2 * 37;
    ctx.fillStyle = i % 3 === 0 ? '#d495604f' : i % 3 === 1 ? '#39281b52' : '#65402a46';
    ctx.fillRect(x, y, length, .40 + random() * 2.0);
    if (x + length > 256) ctx.fillRect(x - 256, y, length, .7);
  }
  if (rugged) {
    ctx.lineJoin = 'round';
    for (let i = 0; i < 180; i++) {
      const x = random() * 256, y = random() * 128;
      const reach = 6 + random() * 29;
      const shift = (random() - .5) * 7;
      ctx.strokeStyle = i % 4 === 0 ? '#b495676c' : '#30251db0';
      ctx.lineWidth = .4 + random() ** 2 * 1.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + reach * .29, y + shift * .14);
      ctx.lineTo(x + reach * .57, y + shift);
      ctx.lineTo(x + reach, y + shift * .68);
      ctx.stroke();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

function makeCrossingEarth(scene, crossover, dirt) {
  const columns = 48, rows = 132, stride = columns + 1;
  const vertices = [], colors = [], uv = [], indices = [];
  for (let row = 0; row <= rows; row++) {
    const along = -14.9 + row / rows * 27.8;
    for (let column = 0; column <= columns; column++) {
      const across = -5.07 + column / columns * 10.14;
      const height = crossingBank(along, across);
      vertices.push(across, height - .024, -along);
      const feather = T.MathUtils.smoothstep(height, .024, .20);
      const noise = Math.sin(across * 5.2 + along * 3.1) * Math.sin(along * 5.8 - across * 4.7);
      const alpha = feather * (1 - .22 * (1 - feather) * (noise + 1));
      colors.push(1, 1, 1, alpha);
      uv.push(across / 6.1, along / 4.5);
      if (row === rows || column === columns) continue;
      const a = row * stride + column;
      indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const earth = new T.Mesh(geometry, new T.MeshStandardMaterial({
    map: dirt, roughness: 1, vertexColors: true, transparent: true, depthWrite: false
  }));
  earth.renderOrder = -2;
  earth.name = 'Crossover earth bank';
  earth.position.copy(crossover.center);
  earth.rotation.y = Math.atan2(-crossover.forward.x, -crossover.forward.z);
  earth.castShadow = earth.receiveShadow = true;
  scene.add(earth);
}

function logMeshes(bump, bark, endgrain) {
  const logs = [];
  const rings = 23, slices = 14;
  const positions = [], uv = [], indices = [];
  const rims = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const x = T.MathUtils.lerp(-logReach, logReach - .09, t);
    const radius = logRadius(bump, x);
    const bend = -.062 * Math.sin(x * 1.91 + bump.seed);
    const rim = [];
    for (let j = 0; j <= slices; j++) {
      const a = Math.PI + (j % slices) * Math.PI * 2 / slices;
      const rough = 1 + .11 * Math.sin(a * 3 + x * 1.7 + bump.seed) + .065 * Math.cos(a * 5 - x * 3.2);
      const split = (i === 0 ? -1 : i === rings ? 1 : 0) * radius * (.26 * Math.sin(a * 3 + bump.seed) + .20 * Math.cos(a * 5));
      const y = bump.radius * .82 + Math.cos(a) * radius * rough;
      const z = bend - Math.sin(a) * radius * rough;
      rim.push([x + split, y, z]);
      positions.push(x + split, y, z);
      uv.push(t * 3.5, j / slices);
      if (i < rings && j < slices) {
        const a = i * (slices + 1) + j, b = a + slices + 1;
        indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
    if (i === 0 || i === rings) rims.push({ x, y: bump.radius * .82, z: bend, points: rim });
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  logs.push(new T.Mesh(geometry, bark));

  rims.forEach(({ x, y, z, points }, end) => {
    const vertices = [], colors = [];
    const passes = [0, .30, .34, .57, .61, .78, .82, .93, 1];
    const wood = [0xb78957, 0x8e613b, 0xbd905b, 0x986944, 0xb58a5d, 0x946844, 0xa57951, 0x694b35];
    const color = new T.Color();
    const detail = (ratio, point) => [
      T.MathUtils.lerp(x, point[0], ratio) + (end === 0 ? -.01 : .01),
      T.MathUtils.lerp(y, point[1], ratio),
      T.MathUtils.lerp(z, point[2], ratio)
    ];
    for (let ring = 0; ring < passes.length - 1; ring++) {
      for (let i = 0; i < slices; i++) {
        const a = detail(passes[ring], points[i]), b = detail(passes[ring + 1], points[i]);
        const c = detail(passes[ring + 1], points[i + 1]), d = detail(passes[ring], points[i + 1]);
        if (end === 0) vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
        else vertices.push(...a, ...c, ...b, ...a, ...d, ...c);
        color.set(wood[ring]).multiplyScalar(.92 + .16 * Math.sin(i * 3.3 + end));
        for (let j = 0; j < 6; j++) colors.push(color.r, color.g, color.b);
      }
    }
    const cap = new T.BufferGeometry();
    cap.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    cap.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    cap.computeVertexNormals();
    logs.push(new T.Mesh(cap, endgrain));
  });

  for (const log of logs) log.castShadow = log.receiveShadow = true;
  return logs;
}

export function makeRoadBumps(scene) {
  const bark = new T.MeshStandardMaterial({ roughness: .97, color: 0xc3ac91, map: barkTexture(ramps.length > 0) });
  const endgrain = new T.MeshStandardMaterial({ roughness: .93, vertexColors: true });
  const clod = new T.MeshStandardMaterial({ roughness: 1, flatShading: true });
  const chip = new T.IcosahedronGeometry(1, 0);
  const pose = new T.Object3D();
  const color = new T.Color();
  if (ramps.length) {
    const dirt = makeDirtTexture(false);
    for (const ramp of ramps) makeCrossingEarth(scene, ramp, dirt);
  }
  for (const bump of [...bumps, ...ramps.map(ramp => ramp.log)]) {
    const group = new T.Group();
    group.position.copy(bump.center);
    group.rotation.y = Math.atan2(-bump.forward.x, -bump.forward.z);
    group.add(...logMeshes(bump, bark, endgrain));

    const crossingLog = ramps.find(ramp => ramp.log === bump);
    const debris = new T.InstancedMesh(chip, clod, crossingLog ? 143 : 31);
    const random = randomFrom(Math.floor(bump.seed * 100));
    for (let i = 0; i < debris.count; i++) {
      const sign = i % 2 ? 1 : -1;
      const across = sign * (crossingLog ? 2.0 + random() ** .80 * 2.60 : 1.85 + random() ** .65 * 1.63);
      const distance = crossingLog ? .80 - random() ** 1.42 * 9.2 : (random() - .56) * 2.75;
      const scale = .031 + random() ** 2 * (crossingLog ? .15 : .082);
      const sweep = crossingLog ? crossoverHeight(crossingLog,
        bump.center.x + bump.right.x * across + bump.forward.x * distance,
        bump.center.z + bump.right.z * across + bump.forward.z * distance
      ) - bump.center.y : bankHeight(bump, distance, across, true);
      pose.position.set(across, sweep + scale * .09, -distance);
      pose.rotation.set(random(), random() * 6.28, random());
      pose.scale.set(scale * (1 + random() * .65), scale * .48, scale);
      pose.updateMatrix();
      debris.setMatrixAt(i, pose.matrix);
      debris.setColorAt(i, color.set(i % 4 === 0 ? 0x9b947e : 0x94613d).multiplyScalar(.85 + random() * .27));
    }
    debris.receiveShadow = true;
    group.add(debris);
    scene.add(group);
  }
}
