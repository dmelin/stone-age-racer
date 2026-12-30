import * as T from 'three';
import { trackLength, trackPosition } from './track.js';

const opening = 3.10;
const footingCenter = 3.69;

function makeGate(fraction) {
  const meter = fraction * trackLength;
  const center = trackPosition(meter, 0, new T.Vector3());
  const forward = trackPosition(meter + .25, 0, new T.Vector3())
    .sub(trackPosition(meter - .25, 0, new T.Vector3())).normalize();
  return { center, forward, right: new T.Vector3(-forward.z, 0, forward.x) };
}

const gates = [.075, .28, .49, .69, .88].map(makeGate);
const finish = makeGate(0);
export const gateCount = gates.length;

export function makeLapTracker(position) {
  return { previous: position.clone(), nextGate: 0, laps: 0 };
}

export function recordCrossing(progress, position) {
  const gate = gates[progress.nextGate] ?? finish;
  const { center, forward, right } = gate;
  const from = (progress.previous.x - center.x) * forward.x + (progress.previous.z - center.z) * forward.z;
  const to = (position.x - center.x) * forward.x + (position.z - center.z) * forward.z;
  if (from <= 0 && to > 0) {
    const t = -from / (to - from);
    const x = T.MathUtils.lerp(progress.previous.x, position.x, t) - center.x;
    const z = T.MathUtils.lerp(progress.previous.z, position.z, t) - center.z;
    if (Math.abs(x * right.x + z * right.z) < opening) {
      if (progress.nextGate === gateCount) {
        progress.laps++;
        progress.nextGate = 0;
      } else {
        progress.nextGate++;
      }
    }
  }
  progress.previous.copy(position);
}

function caveArch(seed) {
  const segments = 17;
  const profile = [[0, -.33], [.16, -.84], [.62, -1], [1, -.53], [.96, .55], [.53, 1], [.11, .83], [0, .35]];
  const rings = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = Math.PI * t + Math.sin(i * 2.8 + seed) * Math.sin(Math.PI * t) * .039;
    const height = Math.sin(theta);
    const lean = height * Math.sin(seed * 1.9 + theta) * .32;
    const thickness = .88 + .25 * Math.sin(theta * 3.5 + seed);
    const depth = .79 + .23 * Math.cos(theta * 4.1 + seed);
    const drift = .24 * Math.sin(theta * 2.8 + seed);
    rings.push(profile.map(([outer, edge], j) => {
      const relief = Math.sin(i * 2.4 + j * 3.2 + seed) * Math.min(1, height * 7) * .12;
      return [
        (opening + outer * (thickness + .39 * (1 - height))) * Math.cos(theta) + lean + relief,
        -0.25 + height * (3.85 + outer * 1.24) + relief,
        drift + edge * depth + relief * 1.4
      ];
    }));
  }
  const position = [], colors = [];
  const palette = [0x938271, 0x9b8c76, 0xa5957a, 0x837362, 0xb5a284];
  const tint = new T.Color();
  function face(a, b, c, strip, side, offset) {
    position.push(...a, ...b, ...c);
    const shade = Math.sin(strip * 1.37 + side * .82 + seed);
    tint.set(palette[Math.floor((shade * .49 + .50) * palette.length)])
      .multiplyScalar(.96 + Math.sin(strip * 4.3 + side * 2 + offset) * .08);
    for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < profile.length; j++) {
      const k = (j + 1) % profile.length;
      const a = rings[i][j], b = rings[i + 1][j], c = rings[i + 1][k], d = rings[i][k];
      face(a, b, c, i, j, 0);
      face(a, c, d, i, j, 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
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
    vertexColors: true, flatShading: true, roughness: .96, side: T.DoubleSide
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
        radius: .58, height: 1.75
      });
    }
    scene.add(arch);
  });
  return footings;
}
