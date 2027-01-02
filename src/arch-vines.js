import * as T from 'three';
import { randomFrom } from './buggy.js';
import { flowerHead, foldedLeaf, plantMesh, slenderStem } from './foliage.js';

const down = new T.Vector3(0, -1, 0);
const vector = (x, y, z) => new T.Vector3(x, y, z);

export function makeArchVines(scene, arches, debris) {
  const mesh = plantMesh();
  const vines = [];
  const random = randomFrom(418);
  const ray = new T.Raycaster();
  const greens = [0x47632e, 0x677e37, 0x8c9845, 0x536d35].map(value => new T.Color(value));
  const stemTint = new T.Color(0x5b5934);

  for (const { arch, center, forward, right } of arches) {
    arch.updateWorldMatrix(true, false);
    const sides = [-2.54, -2.02, -1.60, -.96, .72, 1.36, 1.92, 2.45];
    for (let i = 0; i < sides.length; i++) {
      const across = sides[i] + (random() - .5) * .24;
      const front = i % 3 === 1 ? 1 : -1;
      const origin = center.clone().addScaledVector(right, across).addScaledVector(forward, front * .20);
      origin.y = 7;
      ray.set(origin, down);
      const hit = ray.intersectObject(arch, false)[0];
      if (!hit) continue;

      const id = vines.length;
      const base = hit.point;
      const tailY = (i === 0 || i === 6 ? 1.14 : 1.35 + random() * 1.27);
      const curl = .30 + random() * .30;
      const segments = 17;
      const trace = [];
      const facing = forward.clone().multiplyScalar(-front);
      let depth = base.clone().sub(center).dot(forward);
      for (let j = 0; j <= segments; j++) {
        const t = j / segments;
        const x = across + (Math.sin(t * 7.1 + i) - Math.sin(i)) * curl * t;
        const y = T.MathUtils.lerp(base.y + .025, tailY, t);
        const point = center.clone().addScaledVector(right, x);
        point.y = y;
        const outside = point.clone().addScaledVector(forward, front * 3);
        if (j > 0) {
          ray.set(outside, facing);
          const surface = ray.intersectObject(arch, false)[0];
          if (surface && t < .67) {
            const edge = surface.point.clone().sub(center).dot(forward) + front * .075;
            depth = T.MathUtils.lerp(depth, edge, .67);
          } else {
            depth += front * .024 + Math.sin(t * 10 + i) * .018;
          }
        }
        point.addScaledVector(forward, depth);
        trace.push(point);
      }
      for (let j = 1; j <= segments; j++) {
        const t = j / segments, p = trace[j - 1], q = trace[j];
        slenderStem(mesh, p, q, .019 * (1.14 - t * .70), stemTint, id, (j - 1) / segments, t);
        if (j < 2 || (j % 4 === 1 && i % 2 === 0)) continue;
        const sign = (j + i) % 2 ? 1 : -1;
        const length = (.19 + random() * .20) * (1 - t * .40);
        const leaf = q.clone().addScaledVector(right, sign * length).addScaledVector(forward, front * length * .56);
        leaf.y -= length * (.30 + random() * .29);
        foldedLeaf(mesh, q, leaf, .061 + random() * .045, greens[(i + j) % greens.length], id, t, true);
        if (j % 3 === 0) {
          const second = q.clone().addScaledVector(right, -sign * length * .85).addScaledVector(forward, front * .13);
          second.y += .10;
          foldedLeaf(mesh, q, second, .070, greens[(i + j + 1) % greens.length], id, t, true);
        }
        if (j === 5 || j === 10 || j === 15) {
          const bloom = q.clone().lerp(leaf, .65);
          const outward = forward.clone().multiplyScalar(front);
          bloom.addScaledVector(outward, .045);
          slenderStem(mesh, q, bloom, .012, greens[i % greens.length], id, t, t);
          const normal = outward.addScaledVector(down, -.65).normalize();
          flowerHead(mesh, bloom, normal, .16, i % 3, j + i, id, t);
        }
      }
      const tail = trace.at(-1);
      vines.push({
        x: tail.x, y: tail.y, z: tail.z, phase: random() * 6.28, severed: false,
        bendX: 0, bendZ: 0, dx: 0, dz: 0
      });
    }
  }

  const motion = new Float32Array(vines.length * 3);
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .91, side: T.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.vineMotion = { value: motion };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 growth;
        uniform vec3 vineMotion[${vines.length}];
        varying vec2 vineLength;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 sway = vineMotion[int(growth.x)];
        float flex = growth.y * growth.y;
        transformed.xz += sway.xy * flex;
        transformed.y += length(sway.xy) * flex * .22;
        vineLength = vec2(growth.y, sway.z);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vineLength;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vineLength.x > vineLength.y) discard;');
  };
  material.customProgramCacheKey = () => 'arch-vines-' + vines.length;
  if (vines.length) {
    const trails = new T.Mesh(mesh.geometry(), material);
    trails.frustumCulled = false;
    trails.receiveShadow = true;
    scene.add(trails);
  }

  let time = 0;
  const system = {
    step(drivers, dt) {
      time += dt;
      for (const [i, vine] of vines.entries()) {
        let forceX = 0, forceZ = 0;
        for (const driver of drivers) {
          const { position } = driver.root;
          const dx = vine.x - position.x, dz = vine.z - position.z;
          const distanceSq = dx * dx + dz * dz;
          const speed = Math.hypot(driver.velocity.x, driver.velocity.z);
          if (distanceSq > 5.3 || speed < .7 || Math.abs(vine.y - position.y - .85) > 2.0) continue;
          const wake = 1 - distanceSq / 5.3;
          const size = .64 + speed * .09;
          forceX += wake * (driver.velocity.x * .27 + dx * size);
          forceZ += wake * (driver.velocity.z * .27 + dz * size);
          if (!vine.severed && speed > 9.5 && distanceSq < .85 && vine.y <= position.y + 1.49 && vine.y > position.y + .35) {
            vine.severed = true;
            debris.scatter(vine.x, vine.y + .14, vine.z, driver.velocity, 9);
          }
        }
        vine.dx += (forceX * 13 - vine.bendX * 24 - vine.dx * 4.7) * dt;
        vine.dz += (forceZ * 13 - vine.bendZ * 24 - vine.dz * 4.7) * dt;
        vine.bendX += vine.dx * dt;
        vine.bendZ += vine.dz * dt;
        motion[3 * i] = T.MathUtils.clamp(vine.bendX, -.73, .73) + Math.sin(time * 1.22 + vine.phase) * .061;
        motion[3 * i + 1] = T.MathUtils.clamp(vine.bendZ, -.73, .73) + Math.cos(time * 1.05 + vine.phase) * .045;
        motion[3 * i + 2] = vine.severed ? .63 : 1.01;
      }
    },
    reset() {
      time = 0;
      for (const vine of vines) {
        vine.severed = false;
        vine.bendX = vine.bendZ = vine.dx = vine.dz = 0;
      }
      system.step([], 0);
    }
  };
  system.reset();
  return system;
}
