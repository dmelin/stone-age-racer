import * as T from 'three';
import { randomFrom } from './buggy.js';
import { makeRollingBoulders } from './rolling-boulders.js';
import { stonebackWorldSize } from './stoneback-layout.js';
import { halfWidth, isEight, isCrossroads, isOnTrack, isStoneback, trackForward, trackLength, trackPosition } from './track.js';

const random = randomFrom(1729);

function sandTexture() {
  const size = 768;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#bf9a63';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 430; i++) {
    const x = random() * size, y = random() * size, r = 9 + random() * 65;
    const light = random() > .47;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        const patch = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        patch.addColorStop(0, light ? '#ead5a05c' : '#73533636');
        patch.addColorStop(1, light ? '#ead5a000' : '#73533600');
        ctx.fillStyle = patch;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  for (let i = 0; i < 20000; i++) {
    const r = .3 + random() ** 3 * 2.8;
    ctx.fillStyle = i % 2 ? '#f5e1b06b' : '#78523648';
    ctx.fillRect(random() * size, random() * size, r * 1.5, r);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  const repeats = isStoneback ? 18 * stonebackWorldSize / 126 : 18;
  tex.repeat.set(repeats, repeats);
  tex.anisotropy = 8;
  return tex;
}

function makeBoulderRows(scene) {
  const random = randomFrom(391);
  const pose = new T.Object3D();
  const color = new T.Color();
  const spacing = 3.2;
  const stones = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1),
    new T.MeshStandardMaterial({ roughness: 1, flatShading: true }), Math.ceil(trackLength / spacing));
  const rocks = [];
  for (let meter = spacing; meter < trackLength; meter += spacing) {
    const incoming = trackForward(meter - 2);
    const outgoing = trackForward(meter + 2);
    const turn = incoming.x * outgoing.z - incoming.z * outgoing.x;
    if (Math.abs(turn) < .16) continue;

    const radius = .72 + random() * .52;
    const height = radius * (.86 + random() * .45);
    const lane = Math.sign(turn) * (halfWidth + radius + .46 + random() * .22);
    trackPosition(meter, lane, pose.position);
    const { x, z } = pose.position;
    if (isOnTrack(x, z, radius + .14)) continue;
    pose.position.y = height * .32;
    pose.rotation.set(random() * .25, random() * Math.PI * 2, random() * .27);
    pose.scale.set(radius, height * .76, radius * .9);
    pose.updateMatrix();
    stones.setMatrixAt(rocks.length, pose.matrix);
    stones.setColorAt(rocks.length, color.set(0x9b947e).multiplyScalar(.73 + random() * .43));
    rocks.push({ x, z, radius, height });
  }
  stones.count = rocks.length;
  stones.castShadow = stones.receiveShadow = true;
  scene.add(stones);
  return rocks;
}

export function makeGround(scene, tireTracks) {
  const worldSize = isStoneback ? stonebackWorldSize : 126;
  const sand = new T.Mesh(new T.PlaneGeometry(worldSize, worldSize), new T.MeshStandardMaterial({ map: sandTexture(), roughness: 1 }));
  sand.rotation.x = -Math.PI / 2;
  sand.receiveShadow = true;
  tireTracks?.apply(sand.material, true);
  scene.add(sand);

  const pose = new T.Object3D();
  const pebbles = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshStandardMaterial({ roughness: 1, flatShading: true }), 490);
  const color = new T.Color();
  for (let i = 0; i < pebbles.count; i++) {
    const x = (random() - .5) * (i < 90 ? 25 : 90);
    const z = (random() - .5) * (i < 90 ? 25 : 90);
    const size = .025 + random() ** 3 * .15;
    pose.position.set(x, size * .15, z);
    pose.scale.set(size, size * .42, size * (.65 + random() * .75));
    pose.rotation.set(0, random() * Math.PI, 0);
    pose.updateMatrix();
    pebbles.setMatrixAt(i, pose.matrix);
    pebbles.setColorAt(i, color.set(i % 3 ? 0xb9a382 : 0x8c7c62).multiplyScalar(.82 + random() * .32));
  }
  pebbles.receiveShadow = true;
  scene.add(pebbles);

  // The plants are concentrated along the edges of the initial view and field.
  const clusters = [[-7, 0], [3, -6.8], [-7.5, -4.5], [8, 3.2], [3.8, 8], [-1, 9.7], [-8, 6]];
  for (let i = 0; i < 82; i++) {
    const a = i * Math.PI * 2 / 82 + random() * .10;
    const d = 14 + random() ** .66 * 31;
    clusters.push([Math.cos(a) * d, Math.sin(a) * d]);
  }

  const blade = new T.BufferGeometry();
  blade.setAttribute('position', new T.Float32BufferAttribute([
    -.06, 0, 0, .06, 0, 0, .025, .24, .04,
    -.06, 0, 0, .025, .24, .04, -.03, .24, .04,
    -.03, .24, .04, .025, .24, .04, .03, .53, .24
  ], 3));
  blade.computeVertexNormals();
  const grass = new T.InstancedMesh(blade, new T.MeshStandardMaterial({ roughness: .95, side: T.DoubleSide }), clusters.length * 38);
  const stones = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ roughness: 1, flatShading: true }), clusters.length * 3);
  const palette = [0x788047, 0x878b53, 0xa2a35f, 0x676441, 0xc3aa65];
  const rocks = [];
  clusters.forEach(([x, z], group) => {
    for (let i = 0; i < 38; i++) {
      const a = random() * 6.28, d = random() ** 2 * 1.24;
      const scale = .31 + random() ** 1.8 * 1.1;
      pose.position.set(x + Math.cos(a) * d, 0, z + Math.sin(a) * d);
      pose.rotation.set(0, a, (random() - .5) * .28);
      pose.scale.set(scale, scale, scale);
      pose.updateMatrix();
      grass.setMatrixAt(group * 38 + i, pose.matrix);
      grass.setColorAt(group * 38 + i, color.set(palette[i % palette.length]));
    }
    for (let i = 0; i < 3; i++) {
      const r = .11 + random() ** 2 * .42;
      pose.position.set(x + (random() - .5) * 2.1, r * .34, z + (random() - .5) * 2.1);
      pose.rotation.set(random(), random() * 6.28, random());
      pose.scale.set(r * 1.33, r * .74, r);
      pose.updateMatrix();
      const shade = .78 + random() * .35;
      if ((isEight && Math.hypot(pose.position.x, pose.position.z) < 14)
        || ((isEight || isCrossroads || isStoneback) && isOnTrack(pose.position.x, pose.position.z))) continue;
      stones.setMatrixAt(rocks.length, pose.matrix);
      stones.setColorAt(rocks.length, color.set(0x9b947e).multiplyScalar(shade));
      rocks.push({ x: pose.position.x, z: pose.position.z, radius: r * 1.16, height: r * 1.08 });
    }
  });
  stones.count = rocks.length;
  stones.castShadow = stones.receiveShadow = true;
  grass.receiveShadow = true;
  scene.add(grass, stones);
  const boulders = makeRollingBoulders(stones, rocks, tireTracks?.recordBoulder);
  if (isStoneback) rocks.push(...makeBoulderRows(scene));
  return { rocks, boulders };
}
