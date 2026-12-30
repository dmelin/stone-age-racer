import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const material = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: .88, ...options });
const wood = material(0x754322);
const endgrain = material(0xb27943);
const grain = material(0x57321e);
const bone = material(0xe4cda0);
const rope = material(0xc29d60);
const stone = material(0x93958c, { flatShading: true });
const dark = material(0x37302a);
const leather = material(0x634028);
const ember = material(0xffc167, { emissive: 0xff8528, emissiveIntensity: 1.65 });
const up = new T.Vector3(0, 1, 0);
const v = (x, y, z) => new T.Vector3(x, y, z);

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

function racingPaint(number) {
  return faceTexture((ctx, size) => {
    ctx.fillStyle = '#dbbd71';
    ctx.fillRect(size * .37, 0, size * .26, size);
    ctx.fillStyle = '#ad4430';
    ctx.fillRect(size * .41, 0, size * .18, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '950 146px system-ui';
    ctx.strokeStyle = '#f2cd7a';
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.strokeText(number, size * .5, size * .52);
    ctx.fillText(number, size * .5, size * .52);
  });
}

function canopy(parent, colors) {
  const random = randomFrom(23);
  const texture = faceTexture((ctx, size) => {
    const dye = ctx.createLinearGradient(0, 0, size, size);
    dye.addColorStop(0, colors[0]);
    dye.addColorStop(.55, colors[1]);
    dye.addColorStop(1, colors[2]);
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
    for (let y = 16; y < size; y += 37) {
      for (let x = 12; x < size; x += 35) {
        ctx.save();
        ctx.translate(x + random() * 18, y + random() * 17);
        ctx.rotate(random() * 6.28);
        const radius = 7 + random() * 8;
        stain(radius, '#633820');
        if (random() > .2) {
          ctx.translate(3, -1);
          stain(radius * .57, '#b56b38');
        }
        ctx.restore();
      }
    }
    for (let i = 0; i < 3500; i++) {
      ctx.fillStyle = i % 2 ? '#f5cb792e' : '#5d361622';
      ctx.fillRect(random() * size, random() * size, 1.5, 1.5);
    }
  });
  const hide = new T.PlaneGeometry(1.95, 1.68, 20, 10);
  hide.rotateX(-Math.PI / 2);
  const positions = hide.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const edge = Math.abs(z) > .82;
    const ragged = edge ? .03 + .13 * random() : 0;
    const sag = -.13 * Math.cos(x * Math.PI / 2) * Math.cos(z * Math.PI / 1.7);
    positions.setXYZ(i, x, sag - ragged * .8, z + Math.sign(z) * ragged);
  }
  hide.computeVertexNormals();
  part(parent, hide, material(0xffffff, { map: texture, side: T.DoubleSide }), 0, 2.44, .17);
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
    const tint = new T.Color(0x9b9e93).multiplyScalar(variation);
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
  if (!front) {
    for (const angle of [.32, 2.35, 4.5]) {
      const y = Math.cos(angle), zz = Math.sin(angle);
      const points = [
        v(sign * width * .63, 0, 0),
        v(sign * width * .50, y * radius * .79, zz * radius * .79),
        v(sign * width * .31, y * radius, zz * radius),
        v(-sign * width * .34, y * radius, zz * radius)
      ];
      for (let i = 1; i < points.length; i++) rod(spin, points[i - 1], points[i], .028, rope, 1, 6);
    }
  }
  return { steer, spin, front, radius, width };
}

export function makeBuggy(number = '23', colors = ['#db9139', '#f4b65a', '#ac612c']) {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const wheels = [];
  const decal = material(0xffffff, { map: racingPaint(number), transparent: true, alphaTest: .4, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const side of [-1, 1]) {
    const x = side * .88;
    log(body, v(x, .71, -1.60), v(x, .78, 1.57), .22);
    lashedBone(body, v(side * 1.04, .47, -.71), v(side * 1.06, .48, .85), .085);
    lashedBone(body, v(x, .84, -.83), v(side * .91, 2.39, -.65), .068);
    lashedBone(body, v(x, .83, 1.03), v(side * .91, 2.41, 1.01), .074);
    lashedBone(body, v(side * .92, 2.42, -.68), v(side * .92, 2.42, 1.05), .055);
    lashedBone(body, v(side * .70, 1.01, 1.32), v(side * .85, 2.58, 1.90), .105);
    const seat = part(body, new RoundedBoxGeometry(.49, .66, .22, 2, .095), leather, side * .36, 1.26, .53);
    seat.rotation.x = .18;
    const plaque = part(body, new T.PlaneGeometry(.72, .40), decal, side * 1.113, .76, .07);
    plaque.rotation.y = side * Math.PI / 2;
    wheels.push(wheel(root, side * 1.29, -1.34, .48, .45, true));
    wheels.push(wheel(root, side * 1.27, 1.23, .66, .60, false));
  }

  for (const z of [-1.34, 1.23]) rod(body, v(-1.26, .48, z), v(1.26, .48, z), .12, dark);
  for (const z of [-1.90, 1.79]) log(body, v(-1.16, .53, z), v(1.16, .53, z), .16);
  for (const z of [-.65, 1.01]) lashedBone(body, v(-.97, 2.44, z), v(.97, 2.44, z), .057);

  part(body, new RoundedBoxGeometry(1.55, .25, 2.60, 2, .08), grain, 0, .66, .03);
  part(body, new RoundedBoxGeometry(1.57, .68, 1.24, 2, .18), stone, 0, .89, -1.18);
  const hood = part(body, new T.PlaneGeometry(1.10, .87), decal, 0, 1.235, -1.19);
  hood.rotation.x = -Math.PI / 2;
  hood.rotation.z = Math.PI;

  part(body, new RoundedBoxGeometry(1.19, .45, .16, 3, .075), bone, 0, .84, -1.807);
  part(body, new RoundedBoxGeometry(1.02, .32, .17, 3, .065), dark, 0, .84, -1.838);
  for (let i = -3; i <= 3; i++) rod(body, v(i * .136, .70, -1.927), v(i * .136, .99, -1.914), .030, bone, .8);
  for (const x of [-.75, .75]) {
    const lamp = part(body, new T.CylinderGeometry(.166, .19, .19, 8), stone, x, 1.06, -1.65);
    lamp.rotation.x = -Math.PI / 2;
    const lens = part(body, new T.SphereGeometry(.102, 12, 8), ember, x, 1.06, -1.765);
    lens.scale.z = .38;
  }

  const steering = part(body, new T.TorusGeometry(.23, .038, 8, 20), dark, -.36, 1.38, -.43);
  steering.rotation.x = -.52;
  rod(steering, v(-.20, 0, 0), v(.20, 0, 0), .025, dark);
  rod(steering, v(0, 0, 0), v(0, -.2, 0), .025, dark);
  part(body, new RoundedBoxGeometry(1.08, .42, .61, 2, .09), dark, 0, 1.05, 1.19);
  for (let i = -3; i <= 3; i++) part(body, new RoundedBoxGeometry(.07, .42, .58, 1, .025), stone, i * .145, 1.10, 1.20);

  const wing = part(body, new RoundedBoxGeometry(2.44, .18, .56, 1, .065), stone, 0, 2.57, 1.99);
  wing.rotation.x = -.16;
  for (const x of [-1.18, 1.18]) part(wing, new RoundedBoxGeometry(.14, .29, .66, 1, .043), stone, x, .04, 0);
  for (const x of [-.77, .77]) {
    for (const sign of [-1, 1]) rod(wing, v(x - .095, .10, sign * .27), v(x + .095, .10, -sign * .27), .024, rope, 1, 6);
  }

  canopy(body, colors);
  batchParts(body);
  for (const { spin } of wheels) batchParts(spin);
  return { root, body, wheels };
}
