import * as T from 'three';
import { randomFrom } from './buggy.js';

const colors = [0xe76b3d, 0x376fac, 0xf1b84e, 0x65a478, 0x2d4376];
const up = new T.Vector3(0, 1, 0);

export function makeCheckpointFeathers(scene) {
  const capacity = 15;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    0, -.16, 0, -.048, -.056, 0, -.049, .041, 0, -.026, .126, 0,
    .017, .160, 0, .051, .069, 0, .041, -.045, 0, 0, .014, .022
  ], 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute([
    .70, .70, .70, .76, .76, .76, .84, .84, .84, .87, .87, .87,
    .75, .75, .75, .89, .89, .89, .84, .84, .84, 1, 1, 1
  ], 3));
  geometry.setIndex([0, 1, 7, 1, 2, 7, 2, 3, 7, 3, 4, 7, 4, 5, 7, 5, 6, 7, 6, 0, 7]);
  geometry.computeVertexNormals();
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .91, side: T.DoubleSide });
  const feathers = new T.InstancedMesh(geometry, material, capacity);
  feathers.name = 'Checkpoint launch feathers';
  feathers.instanceMatrix.setUsage(T.DynamicDrawUsage);
  feathers.frustumCulled = false;
  feathers.count = 0;
  scene.add(feathers);

  const random = randomFrom(922);
  const pose = new T.Object3D();
  const tint = new T.Color();
  const particles = Array.from({ length: capacity }, () => ({
    position: new T.Vector3(), velocity: new T.Vector3(), life: 0
  }));
  let cursor = 0;
  return {
    reset() {
      for (const particle of particles) particle.life = 0;
      feathers.count = cursor = 0;
    },
    burst(origin, yaw) {
      for (let i = 0; i < colors.length; i++) {
        const feather = particles[cursor];
        cursor = (cursor + 1) % capacity;
        const side = i % 2 ? -1 : 1;
        const lane = .17 + random() * .34;
        feather.position.set(side * lane, .37 + random() * .17, .14 + random() * .24)
          .applyAxisAngle(up, yaw).add(origin);
        feather.velocity.set(side * (1.3 + random() * 1.7), 1.2 + random() * 1.7, .4 + random() * 1.3)
          .applyAxisAngle(up, yaw);
        feather.duration = feather.life = .73 + random() * .48;
        feather.roll = random() * Math.PI * 2;
        feather.spin = side * (3 + random() * 4);
        feather.size = .83 + random() * .37;
        feather.color = colors[i];
      }
    },
    step(dt) {
      let drawn = 0;
      for (const feather of particles) {
        if (feather.life <= 0) continue;
        feather.life -= dt;
        if (feather.life <= 0) continue;
        const age = feather.duration - feather.life;
        feather.velocity.multiplyScalar(Math.exp(-1.45 * dt));
        feather.velocity.y -= (2.9 + .66 * Math.cos(age * 20 + feather.roll)) * dt;
        feather.position.addScaledVector(feather.velocity, dt);
        pose.position.copy(feather.position);
        pose.rotation.set(age * feather.spin, feather.roll + age * 2.4, Math.sin(age * 12 + feather.roll) * 1.1);
        pose.scale.setScalar(feather.size * T.MathUtils.smoothstep(feather.life, 0, .21));
        pose.updateMatrix();
        feathers.setMatrixAt(drawn, pose.matrix);
        feathers.setColorAt(drawn++, tint.set(feather.color));
      }
      feathers.count = drawn;
      if (drawn) {
        feathers.instanceMatrix.needsUpdate = true;
        feathers.instanceColor.needsUpdate = true;
      }
    }
  };
}
