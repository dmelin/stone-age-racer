import * as T from 'three';
import { randomFrom } from './buggy.js';
import { trackLength, trackPosition } from './track.js';

const opening = 3.10;
const footingCenter = 3.84;

function makeGate(fraction) {
  const meter = fraction * trackLength;
  const center = trackPosition(meter, 0, new T.Vector3());
  const forward = trackPosition(meter + .25, 0, new T.Vector3())
    .sub(trackPosition(meter - .25, 0, new T.Vector3())).normalize();
  return { center, forward, right: new T.Vector3(-forward.z, 0, forward.x) };
}

const gates = [0, .28, .49, .69, .88].map(makeGate);
export const gateCount = gates.length;

export function makeLapTracker(position) {
  return { previous: position.clone(), nextGate: 0, started: false, laps: 0 };
}

export function recordCrossing(progress, position) {
  const gate = gates[progress.nextGate];
  const { center, forward, right } = gate;
  const from = (progress.previous.x - center.x) * forward.x + (progress.previous.z - center.z) * forward.z;
  const to = (position.x - center.x) * forward.x + (position.z - center.z) * forward.z;
  if (from <= 0 && to > 0) {
    const t = -from / (to - from);
    const x = T.MathUtils.lerp(progress.previous.x, position.x, t) - center.x;
    const z = T.MathUtils.lerp(progress.previous.z, position.z, t) - center.z;
    if (Math.abs(x * right.x + z * right.z) < opening) {
      if (progress.nextGate === 0) {
        if (progress.started) progress.laps++;
        progress.started = true;
      }
      progress.nextGate = (progress.nextGate + 1) % gateCount;
    }
  }
  progress.previous.copy(position);
}

function caveArch(seed) {
  const segments = 44;
  const profile = [
    [0, -.60], [.04, -.83], [.19, -.99], [.53, -1.02], [.87, -.97], [.98, -.78],
    [1, -.53], [1, .53], [.96, .77], [.83, .96], [.49, 1], [.16, .95],
    [.04, .79], [0, .56]
  ];
  const positions = [], colors = [], uv = [], indices = [];
  const tint = new T.Color();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = Math.PI * t;
    const across = Math.cos(theta);
    const slope = Math.sin(theta);
    const innerX = Math.sign(across) * Math.abs(across) ** .83 * opening;
    const innerY = -.24 + slope ** .88 * 3.78;
    const shoulder = Math.sin(theta * 2 + seed) * .20;
    const outerX = Math.sign(across) * Math.abs(across) ** .62 * (4.56 + shoulder);
    const outerY = -.24 + slope ** .52 * (5.36 + shoulder);
    const depth = .98 + .30 * (1 - slope);
    for (let j = 0; j < profile.length; j++) {
      const [outer, edge] = profile[j];
      const x = T.MathUtils.lerp(innerX, outerX, outer);
      const y = T.MathUtils.lerp(innerY, outerY, outer);
      const grain = Math.sin(x * 3.8 + y * 4.4 + seed) * Math.cos(x * 7.1 - y * 2.8);
      const strata = Math.sin(y * 6.8 + x * .58 + seed);
      const relief = grain * .036 + strata * .027;
      positions.push(x + outer * relief, y + outer * relief, edge * (depth + relief * 1.7) + x * .022);
      const band = .93 + strata * .065 + grain * .032;
      tint.set(0x9b947e).multiplyScalar(band);
      colors.push(tint.r, tint.g, tint.b);
      uv.push(t * 5, j / profile.length);
      if (i < segments) {
        const a = i * profile.length + j;
        const b = i * profile.length + (j + 1) % profile.length;
        indices.push(a, a + profile.length, b + profile.length, a, b + profile.length, b);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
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
  ctx.font = '900 110px system-ui';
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

export function makeArches(scene) {
  const stone = new T.MeshStandardMaterial({
    vertexColors: true, roughness: .96, map: stoneGrain(true), bumpMap: stoneGrain(), bumpScale: .16
  });
  const signGeometry = new T.PlaneGeometry(1.35, 1.35);
  const footings = [];
  gates.forEach(({ center, forward, right }, i) => {
    const arch = new T.Mesh(caveArch(i + 1), stone);
    arch.position.copy(center);
    arch.rotation.y = Math.atan2(-forward.x, -forward.z);
    arch.castShadow = arch.receiveShadow = true;
    const mark = new T.Mesh(signGeometry, groundNumber(i + 1));
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(0, .012, 2.1);
    arch.add(mark);
    for (const sign of [-1, 1]) {
      footings.push({
        x: center.x + right.x * footingCenter * sign,
        z: center.z + right.z * footingCenter * sign,
        radius: .70, height: 1.75
      });
    }
    scene.add(arch);
  });
  return footings;
}
