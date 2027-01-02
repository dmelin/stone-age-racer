import * as T from 'three';
import { randomFrom } from './buggy.js';
import { distanceToCheckpoint } from './checkpoints.js';
import { isOnTrack, trackLength, trackPosition } from './track.js';

const up = new T.Vector3(0, 1, 0);
const vector = (x, y, z) => new T.Vector3(x, y, z);
const color = value => new T.Color(value);
const petals = [0xf04c87, 0x688aff, 0xe875f2, 0xff694e, 0xfff0d7].map(color);
const pollen = color(0xffcc52);
const flowerGreen = color(0x567d40);

export function plantMesh() {
  const positions = [], colors = [], details = [];
  return {
    triangle(a, b, c, tint, id = 0, ages = [0, 0, 0]) {
      positions.push(...a, ...b, ...c);
      for (let i = 0; i < 3; i++) {
        colors.push(tint.r, tint.g, tint.b);
        details.push(id, ages[i]);
      }
    },
    geometry() {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      geometry.setAttribute('growth', new T.Float32BufferAttribute(details, 2));
      geometry.computeVertexNormals();
      return geometry;
    }
  };
}

export function foldedLeaf(mesh, root, tip, breadth, tint, id, progress, tall = false) {
  const ray = tip.clone().sub(root);
  const side = vector(-ray.z, 0, ray.x).normalize().multiplyScalar(breadth);
  if (tall) side.y = breadth * .44;
  const mid = root.clone().lerp(tip, .48);
  const left = mid.clone().add(side);
  const right = mid.clone().sub(side);
  mid.y += breadth * .42;
  const lit = tint.clone().multiplyScalar(1.13);
  const shaded = tint.clone().multiplyScalar(.83);
  const bind = [progress, progress, progress];
  mesh.triangle(root, left, mid, shaded, id, bind);
  mesh.triangle(left, tip, mid, shaded, id, bind);
  mesh.triangle(root, mid, right, lit, id, bind);
  mesh.triangle(mid, tip, right, lit, id, bind);
}

export function slenderStem(mesh, a, b, width, tint, id = 2, start = 0, end = 0) {
  const side = vector(b.z - a.z, 0, a.x - b.x);
  if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
  side.normalize().multiplyScalar(width);
  const cross = b.clone().sub(a).normalize().cross(side);
  for (const axis of [side, cross]) {
    const l = a.clone().sub(axis), r = a.clone().add(axis);
    const p = b.clone().sub(axis), q = b.clone().add(axis);
    mesh.triangle(l, r, p, tint, id, [start, start, end]);
    mesh.triangle(r, q, p, tint, id, [start, end, end]);
  }
}

export function flowerHead(mesh, center, normal, radius, paletteIndex, rotation, id = 0, progress = 0) {
  const across = vector(normal.y, -normal.x, 0).normalize();
  const along = normal.clone().cross(across);
  const point = (angle, distance, height) => center.clone()
    .addScaledVector(across, Math.cos(angle) * radius * distance)
    .addScaledVector(along, Math.sin(angle) * radius * distance)
    .addScaledVector(normal, radius * height);
  const tint = petals[paletteIndex];
  const shade = tint.clone().multiplyScalar(.76);
  const growth = [progress, progress, progress];
  for (let i = 0; i < 5; i++) {
    const angle = rotation + i * Math.PI * 2 / 5;
    const base = point(angle, .16, 0);
    const left = point(angle - .42, .77, .12);
    const tip = point(angle, 1, .30);
    const right = point(angle + .42, .77, .12);
    mesh.triangle(base, left, tip, shade, id, growth);
    mesh.triangle(base, tip, right, tint, id, growth);
    mesh.triangle(point(angle, 0, .18), point(angle - Math.PI / 5, .26, .06),
      point(angle + Math.PI / 5, .26, .06), pollen, id, growth);
  }
}

export function addWildflowerPatches(scene, patches, seed, canGrow = () => true) {
  const random = randomFrom(seed);
  const flowers = plantMesh();
  for (const { x, z, spread } of patches) {
    const paletteIndex = Math.floor(random() * petals.length);
    const count = 3 + Math.floor(random() * 3);
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const distance = spread * (.45 + random() * .75);
      const radius = .16 + random() * .10;
      const height = .43 + random() * .36;
      const rotation = random() * Math.PI * 2;
      const root = vector(x + Math.cos(angle) * distance, .015, z + Math.sin(angle) * distance);
      if (isOnTrack(root.x, root.z, radius + .16) || !canGrow(root, radius)) continue;
      const tip = root.clone().add(vector(Math.cos(angle) * .12, height, Math.sin(angle) * .12));
      const leaf = root.clone().lerp(tip, .48);
      slenderStem(flowers, root, tip, .018, flowerGreen);
      foldedLeaf(flowers, leaf, leaf.clone().add(vector(-Math.sin(angle) * .22, .10, Math.cos(angle) * .22)),
        .046, flowerGreen, 0, 0);
      flowerHead(flowers, tip, vector(Math.cos(angle) * .28, 1, Math.sin(angle) * .28).normalize(),
        radius, i === count - 1 ? (paletteIndex + 1) % petals.length : paletteIndex, rotation);
    }
  }
  const mesh = new T.Mesh(flowers.geometry(),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: T.DoubleSide }));
  mesh.name = 'Wildflowers';
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function fronds(mesh, base, spread, tall, count, random) {
  const greens = tall ? [0x547536, 0x668746, 0x406132, 0x8d9f4e] : [0x7b963e, 0x597c36, 0x496e34, 0x8da34d];
  for (let i = 0; i < count; i++) {
    const angle = (i + random() * .30) / count * Math.PI * 2;
    const length = spread * (.77 + random() * .38);
    const rise = (tall ? .62 : .87) * (.8 + random() * .42);
    const droop = tall ? .70 : .44;
    const east = Math.cos(angle), north = Math.sin(angle);
    const side = vector(-north, 0, east);
    const root = base.clone().add(vector(east * .06, 0, north * .06));
    const point = t => vector(root.x + east * length * t, root.y + Math.sin(t * Math.PI * .76) * rise - droop * t ** 3, root.z + north * length * t);
    const tint = color(greens[i % greens.length]);
    const stemTint = tint.clone().lerp(color(0xc0ad67), .33);
    let p = root;
    for (let j = 1; j <= 9; j++) {
      const t = j / 9;
      const q = point(t);
      slenderStem(mesh, p, q, .019 * (1.1 - t), stemTint);
      const leafLength = (tall ? .44 : .32) * Math.sin(Math.PI * (.12 + t * .88)) ** .73 * length;
      if (j < 9) for (const sign of [-1, 1]) {
        const start = point(t - (sign === 1 ? .022 : 0));
        const tip = start.clone().addScaledVector(side, sign * leafLength)
          .add(vector(east * leafLength * .57, -.052 - .04 * t, north * leafLength * .57));
        foldedLeaf(mesh, start, tip, leafLength * (tall ? .20 : .32),
          tint.clone().multiplyScalar(.85 + random() * .24), random(), 0);
      }
      p = q;
    }
  }
}

function cycad(mesh, random) {
  const segments = 8, slices = 8;
  const dark = color(0x5d5036), tan = color(0x917047);
  const point = (angle, row) => {
    const h = row / segments;
    const radius = .32 - .11 * h + .033 * Math.sin(angle * 4 + row);
    return vector(Math.cos(angle) * radius + h * .09, h * 1.64, Math.sin(angle) * radius + h * .14);
  };
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < slices; j++) {
      const a = j * Math.PI * 2 / slices, b = (j + 1) * Math.PI * 2 / slices;
      const p = point(a, i), q = point(b, i), r = point(a, i + 1), s = point(b, i + 1);
      const mid = p.clone().add(s).multiplyScalar(.5);
      mid.x += Math.cos((a + b) * .5) * .083;
      mid.z += Math.sin((a + b) * .5) * .083;
      mesh.triangle(p, q, mid, dark, 2);
      mesh.triangle(q, s, mid, tan, 2);
      mesh.triangle(s, r, mid, dark, 2);
      mesh.triangle(r, p, mid, tan, 2);
    }
  }
  fronds(mesh, vector(.09, 1.62, .14), 1.38, true, 10, random);
}

function horsetail(mesh, random) {
  const pale = color(0x8b9b52), green = color(0x536d35), leaf = color(0x74884a);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4;
    const radius = .08 + random() * .30;
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    const h = .79 + random() * .78;
    let base = vector(x, 0, z);
    for (let j = 1; j <= 6; j++) {
      const t = j / 6, point = vector(x * (1 + t * .37), h * t, z * (1 + t * .37));
      slenderStem(mesh, base, point, .036 * (1.05 - t * .50), j % 2 ? green : pale);
      if (j < 6) for (let k = 0; k < 5; k++) {
        const bearing = angle + k * 1.257;
        const length = .28 * (1 - t * .52);
        foldedLeaf(mesh, point, point.clone().add(vector(Math.cos(bearing) * length, -.11, Math.sin(bearing) * length)),
          .024, leaf, random(), 0);
      }
      base = point;
    }
  }
}

function foliageMaterial() {
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: T.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 growth; attribute float stemDamage; varying vec2 leafWear;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nleafWear = vec2(growth.x, stemDamage);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 leafWear;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (leafWear.x < leafWear.y) discard;');
  };
  return material;
}

function groveLayout(index, random) {
  const groves = [];
  const point = new T.Vector3();
  const spacing = [5.0, 10.1, 11.6][index];
  const clearance = [1.01, 1.61, .8][index];
  for (let d = 2 + index * 3; d < trackLength; d += spacing) {
    for (const side of [-1, 1]) {
      const meter = d + (random() - .5) * spacing * .72;
      if (index === 1 && distanceToCheckpoint(meter - 4.5) < 9) continue;
      const lane = side * ([4.45, 6.35, 4.5][index] + random() * [2.4, 3.1, 2.7][index]);
      trackPosition(meter, lane, point);
      const { x, z } = point;
      if (isOnTrack(x, z) || isOnTrack(x - clearance, z) || isOnTrack(x + clearance, z)
        || isOnTrack(x, z - clearance) || isOnTrack(x, z + clearance)) continue;
      if (Math.abs(meter - 20) < 3.9 || Math.abs(meter - 143) < 4.0) continue;
      groves.push({
        x, z, scale: .66 + random() * .64, yaw: random() * Math.PI * 2, reach: [1.20, 1.31, .75][index],
        y: [0.6, 1.5, 0.8][index], damage: 0, bendX: 0, bendZ: 0, dx: 0, dz: 0, touched: false
      });
    }
  }
  return groves;
}

export function makeFoliage(scene, debris, foodPositions = []) {
  const random = randomFrom(374);
  const material = foliageMaterial();
  const pose = new T.Object3D();
  const axis = new T.Vector3();
  const heading = new T.Quaternion();
  const tint = new T.Color();
  const batches = [mesh => fronds(mesh, vector(0,.09,0), 1.29, false, 8, random),
    mesh => cycad(mesh, random), mesh => horsetail(mesh, random)].map((build, index) => {
    const source = plantMesh();
    build(source);
    const plants = groveLayout(index, random);
    if (index === 0) for (const { x, z } of foodPositions) {
      plants.push({ x, z, scale: .58 + random() * .23, yaw: random() * Math.PI * 2, reach: 1.05,
        y: .49, damage: 0, bendX: 0, bendZ: 0, dx: 0, dz: 0, touched: false, food: true });
    }
    const geometry = source.geometry();
    const wear = new T.InstancedBufferAttribute(new Float32Array(plants.length), 1).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('stemDamage', wear);
    const mesh = new T.InstancedMesh(geometry, material, plants.length);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    for (const [i, plant] of plants.entries()) {
      mesh.setColorAt(i, tint.setScalar(.79 + random() * .32));
      posePlant(plant, mesh, i);
    }
    scene.add(mesh);
    return { mesh, plants, wear };
  });
  addWildflowerPatches(scene, batches.flatMap(({ plants }) => plants.map(({ x, z, scale, reach }) =>
    ({ x, z, spread: scale * reach + .35 }))), 1283);
  const forage = batches[0].plants.flatMap((plant, i) => plant.food ? [{
    x: plant.x, z: plant.z, available: () => !plant.regrow,
    eat(grazer) {
      if (plant.regrow) return false;
      plant.regrow = 30;
      const dx = (grazer?.x ?? plant.x) - plant.x;
      const dz = (grazer?.z ?? plant.z) - plant.z;
      const distance = Math.max(.1, Math.hypot(dx, dz));
      plant.pullX = dx / distance;
      plant.pullZ = dz / distance;
      plant.damage = 0;
      batches[0].wear.setX(i, 0);
      batches[0].wear.needsUpdate = true;
      return true;
    }
  }] : []);

  function posePlant(plant, mesh, i) {
    const eatenFor = plant.regrow ? 30 - plant.regrow : 0;
    const folding = T.MathUtils.smoothstep(eatenFor, 0, .56);
    const pulling = plant.regrow ? Math.sin(Math.PI * folding) : 0;
    const bendX = plant.bendX + (plant.pullX ?? 0) * pulling * .90;
    const bendZ = plant.bendZ + (plant.pullZ ?? 0) * pulling * .90;
    const bend = Math.hypot(bendX, bendZ);
    heading.setFromAxisAngle(up, plant.yaw);
    pose.quaternion.copy(heading);
    if (bend > .001) {
      axis.set(bendZ / bend, 0, -bendX / bend);
      pose.quaternion.setFromAxisAngle(axis, Math.min(.95, bend)).multiply(heading);
    }
    pose.position.set(plant.x + (plant.pullX ?? 0) * .25 * pulling,
      .014 + .16 * pulling, plant.z + (plant.pullZ ?? 0) * .25 * pulling);
    const growth = plant.regrow ? 1 - folding + T.MathUtils.smoothstep(eatenFor, 25, 30) : 1;
    pose.scale.set(plant.scale * Math.max(.001, growth),
      plant.scale * Math.max(.001, growth ** .74), plant.scale * Math.max(.001, growth));
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
  }

  return {
    forage,
    step(drivers, dt, dinosaurs) {
      const bodies = dinosaurs.flatMap(dinosaur => {
        const front = dinosaur.colliders[0], rear = dinosaur.colliders.at(-1);
        if (!dinosaur.visible || !front) return [];
        const bodyX = front.x - rear.x, bodyZ = front.z - rear.z;
        const bodyLength = Math.hypot(bodyX, bodyZ);
        return bodyLength ? [{ front, rear, bodyX, bodyZ, bodyLength, y: dinosaur.position.y }] : [];
      });
      for (const { mesh, plants, wear } of batches) {
        for (const [i, plant] of plants.entries()) {
          if (plant.regrow) {
            plant.regrow = Math.max(0, plant.regrow - dt);
            posePlant(plant, mesh, i);
            mesh.instanceMatrix.needsUpdate = true;
            continue;
          }
          let forceX = 0, forceZ = 0, touched = false;
          for (const { front, rear, bodyX, bodyZ, bodyLength, y } of bodies) {
            if (y > plant.y * plant.scale + .25) continue;
            // Press away from the closest point on the moving body, from chest to hips.
            const x = plant.x - rear.x, z = plant.z - rear.z;
            const range = front.radius + plant.reach * plant.scale * .82;
            if (Math.abs(x) > Math.abs(bodyX) + range || Math.abs(z) > Math.abs(bodyZ) + range) continue;
            const along = T.MathUtils.clamp((x * bodyX + z * bodyZ) / bodyLength ** 2, 0, 1);
            const offsetX = x - along * bodyX, offsetZ = z - along * bodyZ;
            const distance = Math.hypot(offsetX, offsetZ);
            if (distance < range) {
              const pressure = 1 - T.MathUtils.smoothstep(distance, .28, range);
              forceX += (offsetX * 2.65 / Math.max(distance, .38) + bodyX / bodyLength * 1.1) * pressure;
              forceZ += (offsetZ * 2.65 / Math.max(distance, .38) + bodyZ / bodyLength * 1.1) * pressure;
            }
          }
          for (const driver of drivers) {
            const position = driver.root.position;
            const x = plant.x - position.x, z = plant.z - position.z;
            const range = plant.reach * plant.scale + driver.bumperRadius * .85;
            const distanceSq = x * x + z * z;
            if (distanceSq >= range * range || position.y > plant.y * plant.scale + .25) continue;
            const speed = Math.hypot(driver.velocity.x, driver.velocity.z);
            const reach = 1 - distanceSq / (range * range);
            const distance = Math.sqrt(distanceSq);
            const inCore = distance < range * .65;
            touched ||= inCore;
            if (speed > .25) {
              forceX += (x / Math.max(distance, .28) * 1.35 + driver.velocity.x * .19) * reach;
              forceZ += (z / Math.max(distance, .28) * 1.35 + driver.velocity.z * .19) * reach;
            }
            if (!plant.touched && inCore && speed > 8.8 && plant.damage < .88) {
              const amount = Math.min(.58, .21 + (speed - 8.8) * .078);
              plant.damage = Math.min(.90, plant.damage + amount);
              wear.setX(i, plant.damage);
              wear.needsUpdate = true;
              debris.scatter(plant.x, plant.y * plant.scale, plant.z, driver.velocity, Math.round(3 + amount * 12));
            }
          }
          // Keep the entry latch off on a graze so a fast car can tear the core a moment later.
          plant.touched = touched;
          if (Math.abs(forceX) + Math.abs(forceZ) + Math.abs(plant.bendX) + Math.abs(plant.bendZ)
            + Math.abs(plant.dx) + Math.abs(plant.dz) < .001) continue;
          plant.dx += (forceX * 24 - plant.bendX * 38 - plant.dx * 8) * dt;
          plant.dz += (forceZ * 24 - plant.bendZ * 38 - plant.dz * 8) * dt;
          plant.bendX += plant.dx * dt;
          plant.bendZ += plant.dz * dt;
          posePlant(plant, mesh, i);
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    },
    reset() {
      for (const { mesh, plants, wear } of batches) {
        for (const [i, plant] of plants.entries()) {
          plant.damage = plant.bendX = plant.bendZ = plant.dx = plant.dz = 0;
          plant.touched = false;
          plant.regrow = 0;
          wear.setX(i, 0);
          posePlant(plant, mesh, i);
        }
        wear.needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };
}

export function makeLeafDebris(scene) {
  const random = randomFrom(771);
  const blade = plantMesh();
  foldedLeaf(blade, vector(0,0,-.07), vector(0,0,.13), .047, color(0x7b9942), 1, 0);
  const particles = Array.from({ length: 112 }, () => ({ life: 0 }));
  const mesh = new T.InstancedMesh(blade.geometry(), new T.MeshStandardMaterial({
    vertexColors: true, roughness: .92, side: T.DoubleSide
  }), particles.length);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  const pose = new T.Object3D();
  let cursor = 0;
  return {
    scatter(x, y, z, velocity, count) {
      for (let i = 0; i < count; i++) {
        const leaf = particles[cursor];
        cursor = (cursor + 1) % particles.length;
        leaf.x = x + (random() - .5) * .35;
        leaf.y = y + random() * .25;
        leaf.z = z + (random() - .5) * .35;
        leaf.dx = velocity.x * .22 + (random() - .5) * 2.8;
        leaf.dz = velocity.z * .22 + (random() - .5) * 2.8;
        leaf.dy = .24 + random() * 1.8;
        leaf.roll = random() * Math.PI * 2;
        leaf.spin = 4 + random() * 10;
        leaf.size = .48 + random() * 1.15;
        leaf.life = .8 + random() * .62;
      }
    },
    step(dt) {
      mesh.count = 0;
      for (const leaf of particles) {
        if (leaf.life <= 0) continue;
        leaf.life -= dt;
        leaf.x += leaf.dx * dt;
        leaf.z += leaf.dz * dt;
        leaf.y += leaf.dy * dt;
        leaf.roll += leaf.spin * dt;
        leaf.dy -= 4.9 * dt;
        if (leaf.y < .025) {
          leaf.y = .025;
          leaf.dy = 0;
          leaf.dx *= .83;
          leaf.dz *= .83;
        }
        pose.position.set(leaf.x, leaf.y, leaf.z);
        pose.rotation.set(leaf.roll, leaf.roll * .37, leaf.roll * .67);
        pose.scale.setScalar(leaf.size * Math.min(1, leaf.life * 5));
        pose.updateMatrix();
        mesh.setMatrixAt(mesh.count++, pose.matrix);
      }
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    },
    reset() {
      for (const leaf of particles) leaf.life = 0;
      mesh.count = 0;
    }
  };
}
