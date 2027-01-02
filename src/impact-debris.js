import * as T from 'three';
import { roadHeightAt } from './road-bumps.js';

const pebbleColors = [0x80766b, 0xada091, 0xc3b29a];
const woodColors = [0x784924, 0xa86831, 0xd49b59];

export function makeImpactDebris(scene) {
  const material = new T.MeshStandardMaterial({ roughness: 1 });
  const pebbles = makePool('Impact pebbles', new T.IcosahedronGeometry(1, 0).scale(1, .77, .87), 256);
  const wood = makePool('Impact wood splinters', new T.CylinderGeometry(.22, 1, 2, 4).scale(.32, 1, .52), 160);
  const pose = new T.Object3D();
  const tint = new T.Color();
  const random = Math.random;

  function makePool(name, geometry, capacity) {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0, new T.Color());
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    const particles = Array.from({ length: capacity }, () => ({
      position: new T.Vector3(), velocity: new T.Vector3(), life: 0
    }));
    return { mesh, particles, cursor: 0 };
  }

  function emit(pool, colors, count, position, strength, heading, carHit) {
    for (let i = 0; i < count; i++) {
      const particle = pool.particles[pool.cursor];
      pool.cursor = (pool.cursor + 1) % pool.particles.length;
      // Car debris escapes along both sides of the contact seam.
      const side = carHit ? (i % 2 ? Math.PI / 2 : -Math.PI / 2) : 0;
      const angle = heading + side + (random() - .5) * 2.25;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const speed = (.65 + strength * 5.3) * (.4 + random() * .95);
      particle.position.set(position.x + dx * .06, position.y, position.z + dz * .06);
      particle.velocity.set(dx * speed, (.85 + strength * 3.3) * (.58 + random() * .85), dz * speed);
      particle.size = (.035 + random() * .047) * (1 + strength * .43);
      particle.life = .39 + strength * .42 + random() * .3;
      particle.roll = random() * Math.PI * 2;
      particle.spin = (random() - .5) * (12 + strength * 23);
      particle.color = colors[Math.floor(random() * colors.length)];
    }
  }

  function stepPool({ mesh, particles }, dt) {
    let drawn = 0;
    for (const particle of particles) {
      if (particle.life <= 0) continue;
      particle.life -= dt;
      if (particle.life <= 0) continue;
      particle.velocity.y -= 12 * dt;
      particle.position.addScaledVector(particle.velocity, dt);
      const floor = roadHeightAt(particle.position.x, particle.position.z) + particle.size * .52;
      if (particle.position.y < floor) {
        particle.position.y = floor;
        if (particle.velocity.y < 0) particle.velocity.y *= -.26;
        particle.velocity.x *= .72;
        particle.velocity.z *= .72;
        particle.spin *= .8;
      }
      particle.roll += particle.spin * dt;
      pose.position.copy(particle.position);
      pose.rotation.set(particle.roll, particle.roll * .65, particle.roll * .84);
      pose.scale.setScalar(particle.size * Math.min(1, particle.life * 7));
      pose.updateMatrix();
      mesh.setMatrixAt(drawn, pose.matrix);
      mesh.setColorAt(drawn++, tint.set(particle.color));
    }
    mesh.count = drawn;
    if (drawn) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  return {
    burst(position, strength, normalX, normalZ, carHit) {
      const origin = {
        x: position.x,
        y: Math.max(position.y + .31, roadHeightAt(position.x, position.z) + .21),
        z: position.z
      };
      const heading = Math.atan2(normalZ, normalX);
      emit(pebbles, pebbleColors, 3 + Math.round(19 * strength), origin, strength, heading, carHit);
      if (carHit) emit(wood, woodColors, 2 + Math.round(13 * strength), origin, strength, heading, true);
    },
    step(dt) {
      stepPool(pebbles, dt);
      stepPool(wood, dt);
    },
    reset() {
      for (const pool of [pebbles, wood]) {
        for (const particle of pool.particles) particle.life = 0;
        pool.mesh.count = pool.cursor = 0;
      }
    }
  };
}
