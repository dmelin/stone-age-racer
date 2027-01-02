import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const material = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: .88, ...options });
const wood = material(0x754322);
const endgrain = material(0xb27943);
const grain = material(0x57321e);
const lightGrain = material(0xaf7847);
const bone = material(0xe4cda0);
const rope = material(0xc29d60);
const stone = material(0x929da2, { flatShading: true });
const dark = material(0x37302a);
const leather = material(0x634028);
const iron = material(0x555752, { metalness: .28 });
const amberWood = material(0x9a5d35);
const ember = material(0xffc167, { emissive: 0xff8528, emissiveIntensity: 1.65 });
const up = new T.Vector3(0, 1, 0);
const v = (x, y, z) => new T.Vector3(x, y, z);

export const canopyColors = Object.freeze({ standard: '#a7ff00', speedster: '#00e5ff', heavy: '#ff5a00' });

export function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function part(parent, geometry, paint, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geometry, paint);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function batchParts(group) {
  group.updateWorldMatrix(true, true);
  const inverse = group.matrixWorld.clone().invert();
  const batches = new Map();
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    const source = mesh.geometry;
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    geometry.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
    if (!batches.has(mesh.material)) batches.set(mesh.material, []);
    batches.get(mesh.material).push(geometry);
  });
  group.clear();
  for (const [paint, geometries] of batches) {
    part(group, geometries.length === 1 ? geometries[0] : mergeGeometries(geometries), paint);
  }
}

function rod(parent, a, b, radius, paint, taper = 1, sides = 8) {
  const axis = b.clone().sub(a);
  const mid = a.clone().lerp(b, .5);
  const mesh = part(parent, new T.CylinderGeometry(radius * taper, radius, axis.length(), sides), paint, mid.x, mid.y, mid.z);
  mesh.quaternion.setFromUnitVectors(up, axis.normalize());
  return mesh;
}

function knot(parent, point, size, paint = bone) {
  return part(parent, new T.IcosahedronGeometry(size, 1), paint, point.x, point.y, point.z);
}

function lashedBone(parent, a, b, width) {
  rod(parent, a, b, width, bone, .86);
  for (const point of [a, b]) {
    knot(parent, point.clone().add(v(width * .43, 0, 0)), width * 1.13);
    knot(parent, point.clone().add(v(-width * .53, 0, 0)), width);
  }
  for (const t of [.16, .21, .26]) {
    const center = a.clone().lerp(b, t);
    const band = part(parent, new T.TorusGeometry(width * .99, width * .19, 5, 12), rope, center.x, center.y, center.z);
    band.quaternion.setFromUnitVectors(v(0, 0, 1), b.clone().sub(a).normalize());
  }
}

function log(parent, a, b, radius) {
  const timber = rod(parent, a, b, radius, wood, .94, 10);
  const length = a.distanceTo(b);
  for (const sign of [-1, 1]) {
    part(timber, new T.CylinderGeometry(radius * .89, radius * .89, .014, 10), endgrain, 0, sign * (length / 2 + .003), 0);
    const ring = part(timber, new T.TorusGeometry(radius * .53, .008, 4, 10), wood, 0, sign * (length / 2 + .013), 0);
    ring.rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 10; i++) {
    const angle = (i + .5) * Math.PI / 5;
    const start = v(Math.cos(angle) * radius * .96, -length * .43, Math.sin(angle) * radius * .96);
    const end = start.clone().multiplyScalar(.96);
    end.y = length * (.30 + i % 3 * .045);
    rod(timber, start, end, .009, grain, .45, 4);
  }
  for (const t of [-.32, .32]) {
    for (let j = -1; j <= 1; j++) {
      const band = part(timber, new T.TorusGeometry(radius * .98, .020, 6, 14), rope, 0, length * t + j * .035, 0);
      band.rotation.set(Math.PI / 2, j * .10, j * .08);
    }
  }
}

function faceTexture(draw, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function hoodHideTexture() {
  const random = randomFrom(23);
  return faceTexture((ctx, size) => {
    const dye = ctx.createLinearGradient(0, 0, size, size);
    dye.addColorStop(0, '#f5f5f5');
    dye.addColorStop(.55, '#ffffff');
    dye.addColorStop(1, '#ededed');
    ctx.fillStyle = dye;
    ctx.fillRect(0, 0, size, size);
    const stain = (radius, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5;
        const r = radius * (.70 + random() * .45);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * .72);
      }
      ctx.fill();
    };
    for (let y = 11; y < size - 12; y += 34) {
      for (let x = 12; x < size; x += 35) {
        ctx.save();
        ctx.translate(x + random() * 18, y + random() * 17);
        ctx.rotate(random() * 6.28);
        const radius = 4 + random() * 8;
        stain(radius, '#bdbdbd');
        ctx.restore();
      }
    }
    ctx.strokeStyle = '#66666666';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, size - 8, size - 8);
    for (let i = 0; i < 3500; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff2e' : '#48484816';
      ctx.fillRect(random() * size, random() * size, 1.5, 1.5);
    }
  });
}

let canopyFabric;

function makeCanopyFabric() {
  return faceTexture((ctx, size) => {
    ctx.fillStyle = '#f6f6f6';
    ctx.fillRect(0, 0, size, size);
    for (let at = 0; at < size; at += 6) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(at, 0, 2, size);
      ctx.fillStyle = '#cccccc66';
      ctx.fillRect(at + 3, 0, 1, size);
      for (let x = at % 12; x < size; x += 12) {
        ctx.fillStyle = '#ffffffd0';
        ctx.fillRect(x, at, 6, 2);
        ctx.fillStyle = '#b8b8b870';
        ctx.fillRect(x, at + 2, 6, 1);
      }
    }
    ctx.strokeStyle = '#999999';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, size - 8, size - 8);
    ctx.strokeStyle = '#cccccc';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(9, 9, size - 18, size - 18);
  });
}

function laceCanopy(body, eye, bar, end, slope) {
  const eyelet = part(body, new T.TorusGeometry(.030, .010, 5, 10), dark, eye.x, eye.y + .008, eye.z);
  eyelet.rotation.x = -Math.PI / 2 - slope;

  const wrap = part(body, new T.TorusGeometry(.048, .014, 5, 10), rope, bar.x, bar.y, bar.z);
  wrap.rotation.y = Math.PI / 2;
  rod(body, v(eye.x, eye.y + .026, eye.z), v(bar.x, bar.y + .050, bar.z), .019, rope, .92, 6);
  rod(body, v(eye.x, eye.y - .012, eye.z), v(bar.x, bar.y - .047, bar.z), .015, rope, .94, 6);
  const tie = v(bar.x, bar.y + .038, bar.z + end * .036);
  knot(body, tie, .035, rope);
  rod(body, tie, v(tie.x + .042, tie.y - .025, tie.z + end * .076), .016, rope, .65, 5);
}

function canopy(body, color, { width, frontY, rearY, frontZ, rearZ }) {
  const depth = rearZ - frontZ;
  const rise = rearY - frontY;
  const height = (frontY + rearY) / 2;
  const center = (frontZ + rearZ) / 2;
  const slope = Math.atan2(rise, depth);
  const texture = canopyFabric ??= makeCanopyFabric();
  const acrossSegments = 20;
  const alongSegments = 12;
  const cloth = new T.PlaneGeometry(1, 1, acrossSegments, alongSegments);
  const positions = cloth.attributes.position;
  const uv = cloth.attributes.uv;
  const restHeights = new Float32Array(positions.count);
  const waveStrength = new Float32Array(positions.count);
  for (let i = 0; i < positions.count; i++) {
    const across = uv.getX(i);
    const along = 1 - uv.getY(i);
    const span = Math.sin(Math.PI * along);
    const scallop = Math.sin((across - .1) * Math.PI / .4) ** 2;
    const sideInset = .065 + .095 * span ** 2 + .020 * Math.sin(along * 24 + across * 4);
    const endInset = .15 + .105 * scallop + .016 * Math.sin(across * 38 + along * 4);
    const x = (across - .5) * (width - 2 * sideInset);
    const z = (along - .5) * (depth - 2 * endInset);
    const sag = -.145 * span * Math.sin(Math.PI * across);
    const wrinkle = .032 * span * Math.sin(across * 21 - along * 6);
    restHeights[i] = .045 + rise * z / depth + sag + wrinkle;
    positions.setXYZ(i, x, restHeights[i], z);
    // The eyelets stay pinned while the slack between them can ripple.
    waveStrength[i] = span * (.85 + .3 * Math.abs(across - .5)) + .14 * scallop;
  }
  for (const end of [-1, 1]) {
    const row = end < 0 ? 0 : alongSegments * (acrossSegments + 1);
    for (const column of [2, 10, 18]) {
      const eye = new T.Vector3().fromBufferAttribute(positions, row + column);
      eye.y += height;
      eye.z += center - end * .03;
      const bar = v(eye.x, end < 0 ? frontY : rearY, end < 0 ? frontZ : rearZ);
      laceCanopy(body, eye, bar, end, slope);
    }
  }
  cloth.computeVertexNormals();
  cloth.computeBoundingSphere();
  cloth.boundingSphere.radius += .3;
  positions.setUsage(T.DynamicDrawUsage);
  cloth.attributes.normal.setUsage(T.DynamicDrawUsage);
  const canopyPaint = material(color, {
    map: texture,
    bumpMap: texture,
    bumpScale: .018,
    emissive: color,
    emissiveMap: texture,
    emissiveIntensity: .55,
    side: T.DoubleSide
  });
  const mesh = part(body, cloth, canopyPaint, 0, height, center);
  let phase = 0;
  let wind = 0;
  function flutterCanopy(dt, speed) {
    const target = Math.min(1, speed / 12);
    if (wind === 0 && target === 0) return;
    wind = T.MathUtils.damp(wind, target, 8, dt);
    if (wind < .002 && target === 0) wind = 0;
    phase = (phase + dt * (5 + 9 * wind)) % (Math.PI * 2);
    for (let i = 0; i < positions.count; i++) {
      const along = 1 - uv.getY(i);
      const across = uv.getX(i);
      const ripple = .14 * Math.sin(along * 7.5 + across * 1.8 - phase)
        + .055 * Math.sin(along * 12 - across * 3 - phase * 2);
      positions.setY(i, restHeights[i] + wind * waveStrength[i] * (.055 + ripple));
    }
    positions.needsUpdate = true;
    cloth.computeVertexNormals();
  }
  return { mesh, flutterCanopy };
}

function wheel(parent, x, z, radius, width, front) {
  const steer = new T.Group();
  steer.position.set(x, radius, z);
  parent.add(steer);
  const spin = new T.Group();
  steer.add(spin);

  const random = randomFrom(Math.floor((x + 3) * (z + 4) * 60));
  const slices = 12;
  const rings = [[-.5, .76], [-.36, .99], [.28, 1], [.5, .77]];
  const points = rings.map(([across, scale], ring) => Array.from({ length: slices }, (_, i) => {
    const a = (i + (ring % 2) * .35) * Math.PI * 2 / slices;
    const r = radius * scale * (.94 + random() * .11);
    return v(width * (across + (random() - .5) * .15), Math.cos(a) * r, Math.sin(a) * r);
  }));
  const vertices = [];
  const colors = [];
  const face = (a, b, c) => {
    const variation = .72 + random() * .37;
    const tint = new T.Color(0xa0acb2).multiplyScalar(variation);
    vertices.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
  };
  for (let i = 0; i < slices; i++) {
    const next = (i + 1) % slices;
    face(v(-width * .46, 0, 0), points[0][next], points[0][i]);
    face(v(width * .46, 0, 0), points[3][i], points[3][next]);
    for (let j = 0; j < rings.length - 1; j++) {
      face(points[j][i], points[j][next], points[j + 1][i]);
      face(points[j][next], points[j + 1][next], points[j + 1][i]);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  part(spin, geo, material(0xffffff, { vertexColors: true, flatShading: true }));
  rod(spin, v(-width * .73, 0, 0), v(width * .73, 0, 0), radius * .24, wood);
  const sign = Math.sign(x);
  knot(spin, v(sign * width * .77, 0, 0), radius * .16, endgrain);
  return { steer, spin, front, radius, width };
}

function timberWheel(parent, x, z, radius, width) {
  const steer = new T.Group();
  steer.position.set(x, radius, z);
  parent.add(steer);
  const spin = new T.Group();
  steer.add(spin);
  const sign = Math.sign(x);
  rod(spin, v(-width * .49, 0, 0), v(width * .49, 0, 0), radius * .98, wood, 1, 16);
  for (let i = 0; i < 16; i++) {
    const angle = (i + .5) * Math.PI / 8;
    const point = (across, tilt = 0) => v(width * across,
      radius * .985 * Math.cos(angle + tilt), radius * .985 * Math.sin(angle + tilt));
    rod(spin, point(-.43 + (i % 3) * .045), point(.39 - (i % 4) * .052, .04), .011, lightGrain, .52, 4);
    rod(spin, point(-.23 + (i % 3) * .031, -.11), point(.45, -.065), .009, grain, .56, 4);
  }
  for (const face of [-1, 1]) {
    rod(spin, v(face * width * .44, 0, 0), v(face * width * .53, 0, 0), radius, amberWood, .91, 16);
    rod(spin, v(face * width * .53, 0, 0), v(face * width * .55, 0, 0), radius * .87, endgrain, 1, 16);
  }
  for (const [index, fraction] of [.26, .44, .62, .78].entries()) {
    const ring = part(spin, new T.TorusGeometry(radius * fraction, .009, 4, 20), grain,
      sign * width * .555, index * .009, index * -.008);
    ring.rotation.y = Math.PI / 2;
    ring.scale.y = .96 - index * .018;
  }
  rod(spin, v(0, 0, 0), v(sign * width * .71, 0, 0), radius * .20, wood);
  knot(spin, v(sign * width * .73, 0, 0), radius * .12, endgrain);
  return { steer, spin, front: false, radius, width };
}

export function makeBuggy(number = '24', colors) {
  const root = new T.Group(), body = new T.Group();
  const wheels = [];
  for (const side of [-1, 1]) {
    log(body, v(side * .77, .48, -1.72), v(side * .87, .60, 1.52), .144);
    woodPlank(body, side, .80, .75, .22, 2.45, .22, wood);
    woodPlank(body, side, .82, .93, .38, 2.08, .20);
    woodPlank(body, side, .86, 1.11, 1.19, .95, .18);
    lashedTimber(body, v(side * .68, .87, 1.00), v(side * .84, 2.56, 1.83), .105);
    const rivetedSide = part(body, new RoundedBoxGeometry(.13, .43, .83, 2, .052), stone, side * .76, .93, -1.26);
    rivetedSide.rotation.x = -.20;
    for (const at of [-1, 1]) knot(rivetedSide, v(side * .075, .12, at * .28), .034, iron);
    headlight(body, side * .62, .77, -1.90, .122);
    wheels.push(wheel(root, side * 1.22, -1.34, .48, .42, true));
    wheels.push(wheel(root, side * 1.26, 1.23, .66, .53, false));
  }
  for (const [z, y, width] of [[-1.34, .48, 1.22], [1.23, .66, 1.26]]) {
    rod(body, v(-width, y, z), v(width, y, z), .104, wood);
  }
  part(body, new RoundedBoxGeometry(1.59, .25, 2.94, 2, .07), grain, 0, .52, .03);
  slopedHood(body, stone, number, {
    frontWidth: 1.33, rearWidth: 1.57, frontY: .97, rearY: 1.32, frontZ: -1.98, rearZ: -.73, thickness: .28
  });
  log(body, v(-.97, .44, -2.04), v(.97, .44, -2.04), .132);
  ramSkull(body, .75, -2.11, .83);
  cockpit(body, 0, 1.04, .47);
  spoiler(body, 2.34, 2.58, 1.88);
  const roof = timberCanopy(body, colors?.[1] ?? canopyColors.standard,
    1.62, 1.97, 2.24, -.63, .94);
  return finishVariant(root, body, wheels, roof);
}

function cockpit(body, x, y, z) {
  const seat = part(body, new RoundedBoxGeometry(.58, .69, .25, 2, .085), leather, x, y, z);
  seat.rotation.x = .18;
  const steering = part(body, new T.TorusGeometry(.23, .037, 8, 20), dark, x, y + .09, z - .65);
  steering.rotation.x = -.52;
  rod(steering, v(-.20, 0, 0), v(.20, 0, 0), .025, dark);
}

function headlight(body, x, y, z, radius) {
  const lamp = part(body, new T.CylinderGeometry(radius, radius * 1.15, .20, 8), stone, x, y, z);
  lamp.rotation.x = -Math.PI / 2;
  const lens = part(body, new T.SphereGeometry(radius * .63, 12, 8), ember, x, y, z - .12);
  lens.scale.z = .38;
}

function spoiler(body, width, y, z) {
  const wing = part(body, new RoundedBoxGeometry(width, .18, .57, 1, .065), stone, 0, y, z);
  wing.rotation.x = -.14;
  for (const sign of [-1, 1]) {
    part(wing, new RoundedBoxGeometry(.16, .29, .66, 1, .043), stone, sign * (width / 2 - .05), .055, 0);
    const x = sign * width * .31;
    for (const cross of [-1, 1]) rod(wing, v(x - .11, .11, cross * .275), v(x + .11, .11, -cross * .275), .024, rope, 1, 6);
  }
}

function finishVariant(root, body, wheels, { mesh, flutterCanopy }) {
  root.add(body);
  body.remove(mesh);
  batchParts(body);
  body.add(mesh);
  for (const { spin } of wheels) batchParts(spin);
  return { root, body, wheels, racePaint: mesh.material, flutterCanopy };
}

function curvedTusk(body, points, radius) {
  const curve = new T.CatmullRomCurve3(points);
  const segments = 14, sides = 8;
  const tusk = new T.TubeGeometry(curve, segments, radius, sides, false);
  const positions = tusk.attributes.position;
  const point = new T.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const center = curve.getPointAt(t);
    const taper = .019 + .981 * (1 - t) ** .68;
    for (let j = 0; j <= sides; j++) {
      const index = i * (sides + 1) + j;
      point.fromBufferAttribute(positions, index).lerp(center, 1 - taper);
      positions.setXYZ(index, point.x, point.y, point.z);
    }
  }
  tusk.computeVertexNormals();
  part(body, tusk, bone);
}

function numberPaint(number) {
  const map = faceTexture((ctx, size) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '950 144px system-ui';
    ctx.strokeStyle = '#fff0d6';
    ctx.fillStyle = '#d95d35';
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.strokeText(number, size * .5, size * .51);
    ctx.fillText(number, size * .5, size * .51);
  });
  return material(0xffffff, { map, alphaTest: .35, polygonOffset: true, polygonOffsetFactor: -1 });
}

function slopedHood(body, paint, number, { frontWidth, rearWidth, frontY, rearY, frontZ, rearZ, thickness }) {
  const length = rearZ - frontZ;
  const geometry = new RoundedBoxGeometry(1, thickness, length, 2, .055);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const z = positions.getZ(i) + length / 2;
    const t = z / length;
    const x = positions.getX(i) * T.MathUtils.lerp(frontWidth, rearWidth, t);
    positions.setXYZ(i, x, positions.getY(i) + T.MathUtils.lerp(frontY, rearY, t) - thickness / 2, z + frontZ);
  }
  geometry.computeVertexNormals();
  part(body, geometry, paint);

  const panel = new T.BufferGeometry();
  const decal = [];
  for (const t of [.18, .90]) {
    const width = T.MathUtils.lerp(frontWidth, rearWidth, t) * .46;
    const y = T.MathUtils.lerp(frontY, rearY, t) + .008;
    const z = T.MathUtils.lerp(frontZ, rearZ, t);
    decal.push(-width, y, z, width, y, z);
  }
  panel.setAttribute('position', new T.Float32BufferAttribute(decal, 3));
  panel.setAttribute('uv', new T.Float32BufferAttribute([1, 0, 0, 0, 1, 1, 0, 1], 2));
  panel.setIndex([0, 2, 1, 1, 2, 3]);
  panel.computeVertexNormals();
  part(body, panel, numberPaint(number));
}

function woodPlank(body, side, x, y, z, length, height, paint = amberWood) {
  part(body, new RoundedBoxGeometry(.17, height, length, 2, .033), paint, side * x, y, z);
  const face = side * (x + .086);
  for (const [level, from, to] of [[-.25, -.44, .36], [.08, -.34, .44], [.31, -.42, .19]]) {
    const a = v(face, y + height * level, z + from * length);
    const b = v(face, y + height * (level - .05), z + (from + to) * length * .5);
    const c = v(face, y + height * (level + .04), z + to * length);
    rod(body, a, b, .009, grain, .82, 4);
    rod(body, b, c, .008, grain, .45, 4);
  }
  for (const end of [-1, 1]) {
    knot(body, v(face, y + height * .21, z + end * (length / 2 - .09)), .029, iron);
  }
}

function lashedTimber(body, a, b, radius) {
  const post = rod(body, a, b, radius, amberWood, .91, 6);
  const height = a.distanceTo(b);
  for (const side of [-1, 1]) {
    rod(post, v(radius * .63, -height * .44, side * radius * .48),
      v(radius * .58, height * .44, side * radius * .46), .011, lightGrain, .78, 4);
  }
  for (const offset of [-.03, .025]) {
    const lashing = part(post, new T.TorusGeometry(radius * .97, .019, 6, 12), rope, 0, height / 2 - .055 + offset, 0);
    lashing.rotation.set(Math.PI / 2, offset * 3, 0);
  }
}

function timberCanopy(body, color, width, frontY, rearY, frontZ, rearZ) {
  for (const side of [-1, 1]) {
    const x = side * width / 2;
    const front = v(x, frontY, frontZ);
    const rear = v(x, rearY, rearZ);
    lashedTimber(body, v(x, .92, frontZ - .12), front, .082);
    lashedTimber(body, v(x, .97, rearZ + .16), rear, .087);
    knot(body, front, .077, rope);
    knot(body, rear, .077, rope);
  }
  rod(body, v(-width / 2, frontY, frontZ), v(width / 2, frontY, frontZ), .037, amberWood);
  rod(body, v(-width / 2, rearY, rearZ), v(width / 2, rearY, rearZ), .041, amberWood);
  return canopy(body, color, { width, frontY, rearY, frontZ, rearZ });
}

function ramSkull(body, y, z, scale) {
  const skull = new T.Group();
  skull.position.set(0, y, z);
  skull.rotation.set(.55, Math.PI, 0);
  skull.scale.setScalar(scale);
  body.add(skull);
  const shape = new T.Shape();
  shape.moveTo(0, .34);
  shape.bezierCurveTo(.26, .36, .44, .22, .39, .03);
  shape.bezierCurveTo(.38, -.10, .25, -.13, .22, -.26);
  shape.bezierCurveTo(.17, -.37, .13, -.48, .07, -.46);
  shape.lineTo(0, -.54);
  shape.lineTo(-.07, -.46);
  shape.bezierCurveTo(-.13, -.48, -.17, -.37, -.22, -.26);
  shape.bezierCurveTo(-.25, -.13, -.38, -.10, -.39, .03);
  shape.bezierCurveTo(-.44, .22, -.26, .36, 0, .34);
  const eyes = new Map();
  for (const side of [-1, 1]) {
    const socket = new T.Path();
    socket.absellipse(side * .213, .047, .101, .125, 0, Math.PI * 2, true, side * .23);
    shape.holes.push(socket);
    eyes.set(side, socket);
  }
  const nostril = new T.Path();
  nostril.moveTo(0, -.26);
  nostril.bezierCurveTo(.086, -.17, .121, -.30, 0, -.40);
  nostril.bezierCurveTo(-.121, -.30, -.086, -.17, 0, -.26);
  shape.holes.push(nostril);
  part(skull, new T.ExtrudeGeometry(shape, {
    depth: .18, bevelEnabled: true, bevelSize: .043, bevelThickness: .075, bevelSegments: 3, curveSegments: 10
  }), bone);
  for (const [side, socket] of eyes) {
    part(skull, new T.ShapeGeometry(new T.Shape(socket.getPoints(20))), dark, 0, 0, .015);
    curvedTusk(skull, [
      v(side * .26, .20, .06), v(side * .47, .24, .085), v(side * .62, .39, .06), v(side * .64, .59, .015)
    ], .105);
  }
  part(skull, new T.ShapeGeometry(new T.Shape(nostril.getPoints(20))), dark, 0, 0, .012);
}

export function makeSpeedster(number = '07') {
  const root = new T.Group(), body = new T.Group();
  const wheels = [];
  const frontZ = -.65, rearZ = 1.16, frontY = 1.74, rearY = 2.34, canopyWidth = 1.35;
  for (const side of [-1, 1]) {
    log(body, v(side * .36, .44, -2.18), v(side * .70, .69, 1.50), .139);
    const sill = part(body, new RoundedBoxGeometry(.13, .22, 2.35, 2, .037), amberWood,
      side * .597, .70, .23);
    sill.rotation.y = side * .10;
    sill.rotation.x = -.067;
    lashedBone(body, v(side * .43, .42, -.99), v(side * .94, .59, 1.40), .082);
    lashedBone(body, v(side * .57, .70, frontZ - .11), v(side * canopyWidth / 2, frontY, frontZ), .049);
    const base = v(side * .66, .69, .77);
    const tip = v(side * .84, 2.70, 1.59);
    lashedBone(body, base, tip, .089);
    knot(body, v(side * canopyWidth / 2, rearY, rearZ), .075, rope);
    rod(body, base.clone().lerp(tip, .82), v(side * canopyWidth / 2, rearY, rearZ), .044, wood);
    wheels.push(wheel(root, side * .99, -1.90, .38, .25, true));
    wheels.push(wheel(root, side * 1.13, 1.23, .65, .34, false));
  }
  rod(body, v(-.99, .38, -1.90), v(.99, .38, -1.90), .072, wood);
  rod(body, v(-1.13, .65, 1.23), v(1.13, .65, 1.23), .091, wood);
  lashedBone(body, v(-.73, .39, -2.15), v(.73, .39, -2.15), .065);
  lashedBone(body, v(-1.10, 2.71, 1.59), v(1.10, 2.71, 1.59), .097);
  rod(body, v(-canopyWidth / 2, frontY, frontZ), v(canopyWidth / 2, frontY, frontZ), .036, bone);
  rod(body, v(-canopyWidth / 2, rearY, rearZ), v(canopyWidth / 2, rearY, rearZ), .034, bone);
  const roof = canopy(body, canopyColors.speedster, { width: canopyWidth, frontY, rearY, frontZ, rearZ });
  part(body, new RoundedBoxGeometry(1.24, .20, 2.70, 2, .069), grain, 0, .52, .04);
  const hood = material(canopyColors.speedster, { map: hoodHideTexture() });
  slopedHood(body, hood, number, {
    frontWidth: .33, rearWidth: 1.13, frontY: .53, rearY: .99, frontZ: -2.23, rearZ: -.63, thickness: .17
  });
  const nose = knot(body, v(0, .37, -2.25), .157);
  nose.scale.set(1.30, .68, .76);
  cockpit(body, 0, .93, .48);
  return finishVariant(root, body, wheels, roof);
}

export function makeHeavy(number = '88') {
  const root = new T.Group(), body = new T.Group();
  const wheels = [];
  for (const side of [-1, 1]) {
    const x = side * .88;
    log(body, v(x, .54, -1.74), v(x, .65, 1.59), .20);
    woodPlank(body, side, .86, .79, -.09, 2.92, .23, wood);
    woodPlank(body, side, .87, .99, -.17, 2.73, .20);
    woodPlank(body, side, .91, 1.17, 1.03, 1.24, .24);
    lashedTimber(body, v(side * .75, .94, 1.09), v(side * .83, 2.76, 1.99), .113);
    const mount = knot(body, v(side * 1.01, 1.11, .38), .17, lightGrain);
    mount.scale.set(.55, 1.05, 1);
    curvedTusk(body, [
      v(side * 1.04, 1.11, .38), v(side * 1.50, .91, .61),
      v(side * 1.88, .78, 1.11), v(side * 1.99, .94, 1.55), v(side * 1.93, 1.41, 1.82)
    ], .154);
    headlight(body, side * .65, .82, -1.99, .132);
    wheels.push(wheel(root, side * 1.34, -1.30, .52, .55, true));
    wheels.push(timberWheel(root, side * 1.31, 1.25, .71, .72));
  }
  rod(body, v(-1.34, .52, -1.30), v(1.34, .52, -1.30), .104, wood);
  log(body, v(-.97, .71, 1.25), v(.97, .71, 1.25), .51);
  part(body, new RoundedBoxGeometry(1.78, .29, 3.14, 2, .08), grain, 0, .56, .04);
  slopedHood(body, amberWood, number, {
    frontWidth: 1.30, rearWidth: 1.65, frontY: .97, rearY: 1.39, frontZ: -2.04, rearZ: -.75, thickness: .26
  });
  const bumper = part(body, new RoundedBoxGeometry(1.71, .18, .27, 2, .05), stone, 0, .50, -2.11);
  for (const side of [-1, 1]) {
    knot(bumper, v(side * .64, .02, -.145), .040, iron);
  }
  ramSkull(body, .78, -2.19, .89);
  cockpit(body, 0, 1.05, .49);
  const wing = part(body, new RoundedBoxGeometry(2.40, .25, .48, 2, .045), amberWood, 0, 2.76, 2.0);
  wing.rotation.x = -.20;
  for (const side of [-1, 1]) {
    part(wing, new RoundedBoxGeometry(.17, .33, .55, 2, .039), wood, side * 1.15, .005, 0);
    const x = side * .83;
    for (const cross of [-1, 1]) {
      rod(wing, v(x - .095, .137, cross * .224), v(x + .095, .137, -cross * .224), .022, rope);
      rod(wing, v(x + cross * .095, -.123, cross * .23), v(x - cross * .095, .137, cross * .23), .021, rope);
    }
  }
  for (const z of [-.14, .04, .15]) rod(wing, v(-1.09, .126, z), v(1.10, .128, z + .02), .008, grain, .54, 4);
  const roof = timberCanopy(body, canopyColors.heavy, 1.62, 1.97, 2.34, -.62, 1.00);
  return finishVariant(root, body, wheels, roof);
}
