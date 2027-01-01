import * as T from 'three';
import { randomFrom } from './buggy.js';
import { roadHeightAt } from './road-bumps.js';
import { isOnTrack } from './track.js';

const capacity = 520;
const gravity = 11.5;

export function makeWheelSpray(scene, drivers) {
  const random = randomFrom(74);
  const position = new Float32Array(capacity * 3);
  const tint = new Float32Array(capacity * 3);
  const appearance = new Float32Array(capacity * 4);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('tint', new T.BufferAttribute(tint, 3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('appearance', new T.BufferAttribute(appearance, 4).setUsage(T.DynamicDrawUsage));
  geometry.setDrawRange(0, 0);

  const shader = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { viewportHeight: { value: 1 } },
    vertexShader: `
      uniform float viewportHeight;
      attribute vec3 tint;
      attribute vec4 appearance;
      varying vec3 sprayTint;
      varying vec3 shape;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(0.5 * viewportHeight * projectionMatrix[1][1] * appearance.x / -view.z, 1.0, 72.0);
        sprayTint = tint;
        shape = appearance.yzw;
      }
    `,
    fragmentShader: `
      varying vec3 sprayTint;
      varying vec3 shape;
      void main() {
        vec2 point = gl_PointCoord * 2.0 - 1.0;
        float opacity;
        vec3 color = sprayTint;
        if (shape.y > 0.5) {
          float c = cos(shape.z), s = sin(shape.z);
          vec2 chip = mat2(c, -s, s, c) * point;
          float edge = max(abs(chip.x) + 0.35 * abs(chip.y), abs(chip.y) + 0.23 * chip.x);
          opacity = 1.0 - smoothstep(0.47, 0.84, edge);
          color *= 0.72 + 0.38 * smoothstep(-0.4, 0.55, chip.y + chip.x * 0.3);
        } else {
          float radius = length(point + 0.13 * vec2(sin(shape.z), cos(shape.z)));
          opacity = 1.0 - smoothstep(0.06, 0.84, radius);
          opacity *= opacity;
        }
        if (opacity * shape.x < 0.012) discard;
        gl_FragColor = vec4(color, opacity * shape.x);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const points = new T.Points(geometry, shader);
  points.frustumCulled = false;
  points.renderOrder = 2;
  scene.add(points);

  const makeEmitters = driver => driver.wheels.map(wheel => ({ wheel, dust: 0, gravel: 0 }));
  const emitters = new Map();
  const pool = Array.from({ length: capacity }, () => ({ life: 0 }));
  const contact = new T.Vector3();
  const color = new T.Color();
  const viewport = new T.Vector2();
  let cursor = 0;
  let changed = false;

  function spawn(radius, speed, backX, backZ, onDirt, gravel, surfaceY) {
    const particle = pool[cursor];
    cursor = (cursor + 1) % capacity;
    const spread = (random() - .5) * (gravel ? 4.2 : 2.3);
    const kick = speed * (gravel ? .23 + random() * .28 : .09 + random() * .13);
    particle.x = contact.x + backX * radius * .62 - backZ * spread * radius * .19;
    particle.z = contact.z + backZ * radius * .62 + backX * spread * radius * .19;
    particle.y = (surfaceY ?? roadHeightAt(contact.x, contact.z)) + (gravel ? .065 : .105);
    particle.dx = backX * kick - backZ * spread;
    particle.dz = backZ * kick + backX * spread;
    particle.dy = gravel ? 1.15 + random() * 2.35 + radius * speed * .24 : .22 + random() * .35;
    particle.size = radius * (gravel ? .27 + random() * .26 : 1.42 + random() * .65);
    particle.duration = gravel ? .37 + random() * .23 : (onDirt ? .40 : .67) + random() * .38;
    particle.life = particle.duration;
    particle.gravel = gravel;
    particle.spin = random() * Math.PI * 2;
    particle.alpha = gravel ? .94 : onDirt ? .24 : .47;

    const shade = .76 + random() * .43;
    color.set(gravel ? (onDirt ? 0x745038 : 0xb3986e) : (onDirt ? 0xc29165 : 0xe7c695)).multiplyScalar(shade);
    particle.r = color.r;
    particle.g = color.g;
    particle.b = color.b;
    changed = true;
    return particle;
  }

  function add(driver) {
    emitters.set(driver, makeEmitters(driver));
    driver.onWheelTouchdown = (wheel, { x, z, downwardSpeed }) => {
      const speed = Math.hypot(x, z);
      const strength = T.MathUtils.clamp((speed * .6 + downwardSpeed * 1.65) / 14, .12, 1);
      wheel.steer.getWorldPosition(contact);
      const surfaceY = roadHeightAt(contact.x, contact.z);
      const dirt = isOnTrack(contact.x, contact.z);
      const radius = wheel.radius * driver.scale;
      const side = Math.sign(wheel.steer.position.x);
      const yaw = driver.root.rotation.y;
      const angle = Math.atan2(-z + side * -Math.sin(yaw) * 3, -x + side * Math.cos(yaw) * 3);
      const dustCount = Math.round(2 + 5 * strength);
      const gravelCount = Math.round(3 * strength);
      for (let i = 0; i < dustCount + gravelCount; i++) {
        const heading = angle + (random() - .5) * 2.4;
        const gravel = i >= dustCount;
        const particle = spawn(radius, 3 + strength * 9, Math.cos(heading), Math.sin(heading), dirt, gravel, surfaceY);
        if (!gravel) {
          particle.alpha = .33 + .32 * strength;
          particle.size *= 1 + .6 * strength;
          particle.dy += .2 + .55 * strength;
        }
      }
    };
  }

  for (const driver of drivers) add(driver);

  return {
    add,
    launchDust(origin, yaw) {
      for (let i = 0; i < 13; i++) {
        const angle = yaw + i * Math.PI * 2 / 13 + (random() - .5) * .28;
        const x = Math.sin(angle), z = Math.cos(angle);
        contact.copy(origin);
        contact.x += x * random() * .28;
        contact.z += z * random() * .28;
        const puff = spawn(.18 + random() * .15, 5 + random() * 5, x, z, false, false, origin.y);
        puff.alpha = .67;
        puff.size *= 1.18;
        puff.dy += .35;
      }
    },

    resize(renderer) {
      renderer.getDrawingBufferSize(viewport);
      shader.uniforms.viewportHeight.value = viewport.y;
    },

    emit(driver, factor, drifting, dt) {
      const { x, z } = driver.velocity;
      const rawSpeed = Math.hypot(x, z);
      const speed = rawSpeed * factor;
      if (speed < 1.3 || driver.airborne) return;
      const backX = -x / rawSpeed, backZ = -z / rawSpeed;
      const yaw = driver.root.rotation.y;
      const slip = Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw));
      const activity = Math.min(1.7, speed / 9) * (1 + Math.min(.95, slip / 6) + (drifting ? .42 : 0));

      for (const emitter of emitters.get(driver)) {
        const { wheel } = emitter;
        const radius = wheel.radius * driver.scale;
        wheel.steer.getWorldPosition(contact);
        if (contact.y - radius - roadHeightAt(contact.x, contact.z) > .12) continue;
        const dirt = isOnTrack(contact.x, contact.z);
        const amount = activity * (radius / .25) ** 1.45 * dt;
        emitter.dust += amount * (dirt ? 5 : 17);
        emitter.gravel += amount * (dirt ? 23 : 5);
        while (emitter.dust >= 1) {
          emitter.dust--;
          spawn(radius, speed, backX, backZ, dirt, false);
        }
        while (emitter.gravel >= 1) {
          emitter.gravel--;
          spawn(radius, speed, backX, backZ, dirt, true);
        }
      }
    },

    step(dt) {
      for (const particle of pool) {
        if (particle.life <= 0) continue;
        changed = true;
        particle.life -= dt;
        particle.x += particle.dx * dt;
        particle.y += particle.dy * dt;
        particle.z += particle.dz * dt;
        if (particle.gravel) {
          particle.dy -= gravity * dt;
          if (particle.y < .025) {
            particle.y = .025;
            particle.dy = Math.max(0, -particle.dy * .27);
            particle.dx *= .64;
            particle.dz *= .64;
          }
        }
      }
    },

    upload() {
      if (!changed) return;
      let count = 0;
      for (const particle of pool) {
        if (particle.life <= 0) continue;
        const elapsed = particle.duration - particle.life;
        const px = count * 3, fx = count * 4;
        position[px] = particle.x;
        position[px + 1] = particle.y;
        position[px + 2] = particle.z;
        tint[px] = particle.r;
        tint[px + 1] = particle.g;
        tint[px + 2] = particle.b;
        appearance[fx] = particle.size * (particle.gravel ? 1 : 1 + elapsed * 2.45);
        appearance[fx + 1] = particle.alpha * Math.min(1, particle.life * (particle.gravel ? 7 : 2.4));
        appearance[fx + 2] = Number(particle.gravel);
        appearance[fx + 3] = particle.spin + elapsed * (particle.gravel ? 7 : .6);
        count++;
      }
      geometry.setDrawRange(0, count);
      for (const attribute of Object.values(geometry.attributes)) {
        attribute.clearUpdateRanges();
        if (count) {
          attribute.addUpdateRange(0, count * attribute.itemSize);
          attribute.needsUpdate = true;
        }
      }
      changed = false;
    },

    reset() {
      for (const particle of pool) particle.life = 0;
      for (const wheels of emitters.values()) {
        for (const emitter of wheels) emitter.dust = emitter.gravel = 0;
      }
      cursor = 0;
      changed = false;
      geometry.setDrawRange(0, 0);
    }
  };
}
