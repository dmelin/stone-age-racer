import * as T from 'three';
import { randomFrom } from './buggy.js';
import { halfWidth, trackPosition } from './track.js';

const bumps = [
  {
    meter: 20, radius: .12, twoWay: true, launchScale: .225, launchLimit: 3.1,
    approach: [[-1.42, 0], [-1.06, .04], [-.67, .10], [-.31, .17], [-.10, .208]],
    exit: [[.10, .208], [.31, .17], [.67, .10], [1.06, .04], [1.42, 0]]
  },
  {
    meter: 143, radius: .285, twoWay: false, launchScale: .35, launchLimit: 5.2,
    approach: [[-2.85, 0], [-2.30, .055], [-1.62, .16], [-.93, .31], [-.40, .46], [-.19, .49]],
    exit: []
  }
].map(spec => {
  const center = trackPosition(spec.meter, 0, new T.Vector3());
  const forward = trackPosition(spec.meter + .5, 0, new T.Vector3())
    .sub(trackPosition(spec.meter - .5, 0, new T.Vector3())).normalize();
  return { ...spec, center, forward, right: new T.Vector3(-forward.z, 0, forward.x), groundHalfWidth: halfWidth + .18 };
});

const rearPoint = new T.Vector3();

function slopeHeight(profile, distance) {
  if (profile.length < 2 || distance < profile[0][0] || distance > profile.at(-1)[0]) return 0;
  for (let i = 1; i < profile.length; i++) {
    const [end, high] = profile[i];
    if (distance > end) continue;
    const [start, low] = profile[i - 1];
    return T.MathUtils.lerp(low, high, (distance - start) / (end - start));
  }
  return 0;
}

function bumpHeight(bump, distance, across) {
  if (across > bump.groundHalfWidth || Math.abs(distance) > 2.85) return 0;
  const edge = 1 - T.MathUtils.smoothstep(across, halfWidth - .2, bump.groundHalfWidth);
  const approach = slopeHeight(bump.approach, distance);
  const exit = slopeHeight(bump.exit, distance);
  const log = Math.abs(distance) <= bump.radius
    ? bump.radius + Math.sqrt(bump.radius ** 2 - distance ** 2) : 0;
  return Math.max(approach * edge, exit * edge, log);
}

export function roadHeightAt(x, z) {
  let height = 0;
  for (const bump of bumps) {
    const dx = x - bump.center.x, dz = z - bump.center.z;
    if (dx * dx + dz * dz > 22) continue;
    const distance = dx * bump.forward.x + dz * bump.forward.z;
    const across = Math.abs(dx * bump.right.x + dz * bump.right.z);
    height = Math.max(height, bumpHeight(bump, distance, across));
  }
  return height;
}

export function rampLaunch(driver) {
  const position = driver.root.position;
  const previous = driver.lastRampPosition;
  const hadPrevious = previous !== null;
  driver.lastRampPosition ??= new T.Vector3();
  if (!hadPrevious) {
    driver.lastRampPosition.copy(position);
    return 0;
  }
  let launch = 0;
  if (!driver.airborne) {
    for (const bump of bumps) {
      const px = previous.x - bump.center.x, pz = previous.z - bump.center.z;
      const cx = position.x - bump.center.x, cz = position.z - bump.center.z;
      if (cx * cx + cz * cz > 22) continue;
      const before = px * bump.forward.x + pz * bump.forward.z;
      const after = cx * bump.forward.x + cz * bump.forward.z;
      const speed = driver.velocity.dot(bump.forward);
      const sign = Math.sign(speed);
      if (Math.abs(speed) < 2.7 || (sign < 0 && !bump.twoWay)) continue;
      let trailing = 0;
      for (const wheel of driver.wheels) {
        wheel.steer.getWorldPosition(rearPoint).sub(position);
        trailing = Math.max(trailing, -rearPoint.dot(bump.forward) * sign);
      }
      const lip = (trailing + .045) * sign;
      if ((before - lip) * sign > 0 || (after - lip) * sign <= 0) continue;
      const t = (lip - before) / (after - before);
      const across = T.MathUtils.lerp(px, cx, t) * bump.right.x + T.MathUtils.lerp(pz, cz, t) * bump.right.z;
      if (Math.abs(across) > halfWidth) continue;
      launch = Math.min(bump.launchLimit, Math.abs(speed) * bump.launchScale);
      driver.report?.('log-jump', {
        bump: bump.twoWay ? 'thin' : 'thick', speed: +(Math.abs(speed) * 3.6).toFixed(1), lift: +launch.toFixed(2)
      });
      break;
    }
  }
  previous.copy(position);
  return launch;
}

function dirtMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ad754c';
  ctx.fillRect(0, 0, 128, 128);
  const random = randomFrom(72);
  for (let i = 0; i < 4200; i++) {
    ctx.fillStyle = i % 2 ? '#f4c38e6b' : '#613e2c62';
    ctx.fillRect(random() * 128, random() * 128, .35 + random() * 1.8, .35 + random() * 1.8);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return new T.MeshStandardMaterial({ map, roughness: 1 });
}

function rampMesh(bump, profile, material) {
  const positions = [], uv = [], indices = [];
  const widths = [-1, -.92, -.73, -.37, 0, .37, .73, .92, 1];
  for (const [distance, height] of profile) {
    for (const ratio of widths) {
      const x = ratio * bump.groundHalfWidth;
      const edge = 1 - T.MathUtils.smoothstep(Math.abs(x), halfWidth - .2, bump.groundHalfWidth);
      positions.push(x, .008 + height * edge, -distance);
      uv.push(x * .58, distance * .58);
    }
  }
  for (let row = 0; row < profile.length - 1; row++) {
    for (let i = 0; i < widths.length - 1; i++) {
      const a = row * widths.length + i, b = a + widths.length;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function makeRoadBumps(scene, tireTracks) {
  const dirt = dirtMaterial();
  tireTracks?.apply(dirt, false);
  const bark = new T.MeshStandardMaterial({ roughness: .97, color: 0x68442d });
  const furrow = new T.MeshStandardMaterial({ roughness: 1, color: 0x462e22 });
  const endgrain = new T.MeshStandardMaterial({ roughness: .94, color: 0xb08250 });
  for (const bump of bumps) {
    const group = new T.Group();
    group.position.copy(bump.center);
    group.rotation.y = Math.atan2(-bump.forward.x, -bump.forward.z);
    const length = bump.groundHalfWidth * 2;
    const trunk = new T.Mesh(new T.CylinderGeometry(bump.radius, bump.radius * .96, length, 11),
      [bark, endgrain, endgrain]);
    trunk.position.y = bump.radius;
    trunk.rotation.z = Math.PI / 2;
    trunk.castShadow = trunk.receiveShadow = true;
    group.add(trunk, rampMesh(bump, bump.approach, dirt));
    if (bump.twoWay) group.add(rampMesh(bump, bump.exit, dirt));
    for (const angle of [-1.05, -.62, -.16, .38, .82]) {
      const groove = new T.Mesh(new T.CylinderGeometry(.011, .011, length - .09, 5), furrow);
      groove.rotation.z = Math.PI / 2;
      groove.position.set(0, bump.radius * (1 + Math.cos(angle)), Math.sin(angle) * bump.radius);
      group.add(groove);
    }
    for (const side of [-1, 1]) {
      for (const band of [.39, .70]) {
        const ring = new T.Mesh(new T.TorusGeometry(bump.radius * band, .009, 4, 12), furrow);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(side * (length / 2 + .003), bump.radius, 0);
        group.add(ring);
      }
    }
    scene.add(group);
  }
}
