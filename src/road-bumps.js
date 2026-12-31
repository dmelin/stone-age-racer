import * as T from 'three';
import { randomFrom } from './buggy.js';
import { crossoverMeter, halfWidth, isEight, trackPosition } from './track.js';

const bumps = (isEight ? [] : [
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
const crossover = crossoverMeter === null ? null : (() => {
  const center = trackPosition(crossoverMeter, 0, new T.Vector3());
  const forward = trackPosition(crossoverMeter + .5, 0, new T.Vector3())
    .sub(trackPosition(crossoverMeter - .5, 0, new T.Vector3())).normalize();
  const right = new T.Vector3(-forward.z, 0, forward.x);
  const log = {
    center: center.clone().addScaledVector(forward, -4.90).setY(1.34),
    forward, right, radius: .38, seed: 8.3, name: 'crossover'
  };
  return { center, forward, right, log };
})();

function crossoverHeight(x, z) {
  if (!crossover) return 0;
  const dx = x - crossover.center.x, dz = z - crossover.center.z;
  if (dx * dx + dz * dz > 15 ** 2) return 0;
  const along = dx * crossover.forward.x + dz * crossover.forward.z;
  const signedAcross = dx * crossover.right.x + dz * crossover.right.z;
  const across = Math.abs(signedAcross);
  if (across > 3.46) return 0;
  const width = 1 - T.MathUtils.smoothstep(across, 2.64, 3.46);
  const crest = -4.70 + .074 * Math.sin(signedAcross * 2.45) + .043 * Math.cos(signedAcross * 5.1);
  if (along < crest) {
    const rise = T.MathUtils.clamp((along + 13.55) / 8.82, 0, 1);
    const lip = 1 - T.MathUtils.smoothstep(along, crest - .055, crest);
    return 1.98 * rise ** 1.47 * lip * width;
  }
  if (along <= 4.7 || along > 12.5) return 0;
  const catchBank = T.MathUtils.smoothstep(along, 4.7, 6.7) * (1 - T.MathUtils.smoothstep(along, 7.2, 12.5));
  return .53 * catchBank * width;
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
  let height = crossoverHeight(x, z);
  if (includeLogs && crossover) height = Math.max(height, logHeight(crossover.log, x, z));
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
  meters: crossover
    ? [-11, -7, -4.7, 4.7, 8, 11].map(offset => crossoverMeter + offset)
    : bumps.map(bump => bump.meter),
  heightAt: (x, z) => groundHeight(x, z, false)
};
export const roadHeightAt = (x, z) => groundHeight(x, z, true);

export function roadBumpAt(x, z) {
  if (crossover && Math.max(crossoverHeight(x, z), logHeight(crossover.log, x, z)) > .035) return 'crossover';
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

function barkTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#937357';
  ctx.fillRect(0, 0, 256, 128);
  const random = randomFrom(72);
  for (let i = 0; i < 1450; i++) {
    const x = random() * 256, y = random() * 128;
    const length = 2 + random() ** 2 * 37;
    ctx.fillStyle = i % 3 === 0 ? '#d495604f' : i % 3 === 1 ? '#39281b52' : '#65402a46';
    ctx.fillRect(x, y, length, .40 + random() * 2.0);
    if (x + length > 256) ctx.fillRect(x - 256, y, length, .7);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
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
  const bark = new T.MeshStandardMaterial({ roughness: .97, color: 0xc3ac91, map: barkTexture() });
  const endgrain = new T.MeshStandardMaterial({ roughness: .93, vertexColors: true });
  const clod = new T.MeshStandardMaterial({ roughness: 1, flatShading: true });
  const chip = new T.IcosahedronGeometry(1, 0);
  const pose = new T.Object3D();
  const color = new T.Color();
  for (const bump of crossover ? [crossover.log] : bumps) {
    const group = new T.Group();
    group.position.copy(bump.center);
    group.rotation.y = Math.atan2(-bump.forward.x, -bump.forward.z);
    group.add(...logMeshes(bump, bark, endgrain));

    const crossingLog = bump === crossover?.log;
    const debris = new T.InstancedMesh(chip, clod, crossingLog ? 67 : 31);
    const random = randomFrom(Math.floor(bump.seed * 100));
    for (let i = 0; i < debris.count; i++) {
      const sign = i % 2 ? 1 : -1;
      const across = sign * (1.85 + random() ** .65 * 1.63);
      const distance = crossingLog ? .18 - random() ** 1.26 * 8.5 : (random() - .56) * 2.75;
      const scale = .031 + random() ** 2 * .082;
      const sweep = crossingLog ? crossoverHeight(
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
