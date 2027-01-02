import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { distanceToCheckpoint } from './checkpoints.js';
import { roadHeightAt } from './road-bumps.js';
import { containBuggy, finishMeter, halfWidth, isOnTrack, trackForward, trackId, trackLength, trackPosition } from './track.js';

const signCounts = { dirt: 6, eight: 8, crossroads: 10, stoneback: 16 };
const formats = [
  { width: 4.35, height: 2.15, base: .62, slant: .10, pattern: 0 },
  { width: 3.40, height: 1.83, base: 1.04, slant: -.16, pattern: 1 },
  { width: 5.05, height: 1.82, base: .49, slant: .04, pattern: 2 },
  { width: 3.02, height: 2.05, base: .51, slant: .20, pattern: 3 }
];
const hideEdge = [
  [.06, .04], [.25, .02], [.49, .04], [.72, .01], [.95, .04],
  [.99, .22], [.97, .44], [1, .66], [.96, .95], [.75, .98],
  [.50, .96], [.26, .99], [.04, .95], [.01, .72], [.03, .52], [0, .28]
];
const lashPoints = [0, 2, 4, 6, 8, 10, 12, 14];
const up = new T.Vector3(0, 1, 0);

function findSign(meter, side, format, previous, obstacles) {
  const steps = Math.ceil((format.width + .62) / .34);
  const center = new T.Vector3();
  const probe = new T.Vector3();
  const zero = new T.Vector3();
  for (const shift of [0, 2.5, -2.5, 5, -5, 8, -8, 12, -12]) {
    const along = meter + shift;
    if (distanceToCheckpoint(along) < 4.5) continue;
    const tangent = trackForward(along);
    for (const edge of [side, -side]) {
      const axis = tangent.clone().multiplyScalar(-edge);
      axis.applyAxisAngle(up, edge * .19);
      const facing = new T.Vector3(-axis.z, 0, axis.x);
      for (const offset of [2.05, 2.65, 3.25]) {
        trackPosition(along, edge * (halfWidth + offset), center);
        const contacts = Array.from({ length: steps + 1 }, (_, i) => {
          const x = (i / steps - .5) * (format.width + .62);
          const point = center.clone().addScaledVector(axis, x);
          return { x: point.x, z: point.z, radius: .26, height: format.base + format.height, sponsor: true };
        });
        const clear = contacts.every(contact => {
          const { x, z, radius } = contact;
          if (isOnTrack(x, z, .65) || roadHeightAt(x, z) > .27) return false;
          containBuggy(probe.set(x, 0, z), zero, .85);
          if (probe.x !== x || probe.z !== z) return false;
          return !obstacles.some(rock => rock.height >= .22 &&
            (rock.x - x) ** 2 + (rock.z - z) ** 2 < (rock.radius + radius + .22) ** 2);
        });
        if (clear && previous.every(sign => sign.center.distanceTo(center) > 7.5)) {
          return { center: center.clone(), axis, facing, format, contacts };
        }
      }
    }
  }
  return null;
}

function rod(parts, from, to, start, end, sides) {
  const direction = to.clone().sub(from);
  const piece = new T.CylinderGeometry(end, start, direction.length(), sides);
  piece.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, direction.normalize()));
  const midpoint = from.clone().lerp(to, .5);
  piece.translate(midpoint.x, midpoint.y, midpoint.z);
  parts.push(piece);
}

function addParts(group, parts, material) {
  const mesh = new T.Mesh(mergeGeometries(parts), material);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  parts.forEach(part => part.dispose());
}

function hangHide(group, format, material, reverseMaterial, wood, cord, knot) {
  const { width, height, base, slant, pattern } = format;
  const top = base + height;
  const frame = width / 2 + .31;
  const sticks = [], ropes = [], knots = [];
  const vertex = (u, v) => new T.Vector3((u - .5) * width, base + v * height + (u - .5) * slant,
    .045 + .13 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) + .043 * Math.sin(u * 21 - v * 3 + pattern));
  const border = hideEdge.map(([u, v], i) => [
    u + (i % 3 - 1) * .007 * pattern, v + (i % 4 - 1.5) * .004 * pattern
  ]);
  const crown = side => new T.Vector3(side * (frame - .09), top + .29 + side * slant * .52, -.08);
  rod(sticks, crown(-1).add(new T.Vector3(-.25, -.018, 0)),
    crown(1).add(new T.Vector3(.26, .018, 0)), .09, .058, 7);
  for (const side of [-1, 1]) {
    const foot = new T.Vector3(side * frame, -.12, -.07);
    const joint = new T.Vector3(side * (frame + .04), top * .48, -.10);
    const cap = crown(side);
    rod(sticks, foot, joint, .14, .106, 7);
    rod(sticks, joint, cap.clone().add(new T.Vector3(-side * .035, .26, -.05)), .107, .064, 7);
    rod(sticks, new T.Vector3(side * (frame - .25), -.12, -.42), joint, .085, .053, 6);
    for (let i = 0; i < 4; i++) {
      const loop = new T.TorusGeometry(.117, .018, 4, 9);
      loop.rotateX(Math.PI / 2 + side * (i % 2 ? .22 : -.24));
      loop.translate(cap.x, cap.y + (i - 1.5) * .04, cap.z);
      ropes.push(loop);
    }
  }

  for (const index of lashPoints) {
    const [u, v] = border[index];
    const eye = vertex(T.MathUtils.lerp(u, .5, .033), T.MathUtils.lerp(v, .5, .052));
    const tie = v > .9
      ? new T.Vector3(eye.x, top + .29 + (u - .5) * slant, -.04)
      : new T.Vector3((u < .5 ? -1 : 1) * (frame - .025), eye.y + (v < .10 ? -.18 : .08), -.035);
    rod(ropes, eye, tie, .024, .023, 5);
    const loop = new T.TorusGeometry(.043, .016, 4, 8);
    loop.translate(eye.x, eye.y, eye.z + .015);
    knots.push(loop);
  }
  addParts(group, sticks, wood);
  addParts(group, ropes, cord);
  addParts(group, knots, knot);

  const positions = [], uv = [], reverseUv = [], indices = [];
  const tileU = pattern % 2, tileV = 1 - Math.floor(pattern / 2);
  function addVertex(u, v) {
    positions.push(...vertex(u, v));
    uv.push(tileU * .5 + .003 + u * .494, tileV * .5 + .003 + v * .494);
    reverseUv.push(tileU * .5 + .003 + (1 - u) * .494, tileV * .5 + .003 + v * .494);
  }
  addVertex(.5, .5);
  const count = border.length;
  for (let ring = 0; ring < 3; ring++) {
    const scale = (ring + 1) / 3;
    const start = 1 + ring * count;
    border.forEach(([u, v], i) => {
      addVertex(T.MathUtils.lerp(.5, u, scale), T.MathUtils.lerp(.5, v, scale));
      const a = start + i, b = start + (i + 1) % count;
      if (ring === 0) indices.push(0, a, b);
      else indices.push(a - count, a, b, a - count, b, b - count);
    });
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const front = new T.Mesh(geometry, material);
  front.castShadow = front.receiveShadow = true;
  const reverseGeometry = geometry.clone();
  reverseGeometry.setAttribute('uv', new T.Float32BufferAttribute(reverseUv, 2));
  const back = new T.Mesh(reverseGeometry, reverseMaterial);
  back.receiveShadow = true;
  group.add(front, back);
}

export function makeSponsorSigns(scene, obstacles, textureLoader = new T.TextureLoader()) {
  const count = signCounts[trackId];
  const signs = [];
  for (let i = 0; i < count; i++) {
    const meter = finishMeter + (i + .23) * trackLength / count;
    const sign = findSign(meter, i % 2 ? -1 : 1, formats[i % formats.length], signs, obstacles);
    if (sign) signs.push(sign);
  }

  const texture = textureLoader.load(new URL('./sponsor-hides.jpg', import.meta.url).href);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  const hide = new T.MeshStandardMaterial({ color: 0xd5b18c, map: texture, roughness: 1 });
  const reverse = new T.MeshStandardMaterial({ color: 0xcaa783, map: texture, roughness: 1, side: T.BackSide });
  const wood = new T.MeshStandardMaterial({ color: 0x65402a, roughness: 1, flatShading: true });
  const cord = new T.MeshStandardMaterial({ color: 0xc09a64, roughness: 1 });
  const knot = new T.MeshStandardMaterial({ color: 0x5a3825, roughness: 1 });
  for (const { center, facing, format } of signs) {
    const group = new T.Group();
    group.name = 'Sponsor hide';
    group.position.copy(center);
    group.rotation.y = Math.atan2(facing.x, facing.z);
    hangHide(group, format, hide, reverse, wood, cord, knot);
    scene.add(group);
  }
  return signs.flatMap(sign => sign.contacts);
}
