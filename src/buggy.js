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
const iron = material(0x555752, { metalness: .28 });
const amberWood = material(0x9a5d35);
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

function racingPaint(number, flames = false) {
  return faceTexture((ctx, size) => {
    ctx.fillStyle = '#dbbd71';
    ctx.fillRect(size * .37, 0, size * .26, size);
    ctx.fillStyle = '#ad4430';
    ctx.fillRect(size * .41, 0, size * .18, size);
    if (flames) {
      for (const sign of [-1, 1]) {
        ctx.save();
        ctx.translate(size * .5, 0);
        ctx.scale(sign, 1);
        ctx.fillStyle = '#cd4f28';
        ctx.strokeStyle = '#efad48';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(36, 20);
        ctx.bezierCurveTo(52, 16, 86, 51, 100, 103);
        ctx.bezierCurveTo(82, 91, 80, 131, 109, 165);
        ctx.bezierCurveTo(70, 151, 87, 199, 61, 235);
        ctx.bezierCurveTo(71, 179, 44, 161, 52, 125);
        ctx.bezierCurveTo(58, 88, 52, 54, 36, 20);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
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

function canopy(parent, colors, { width = 1.95, depth = 1.68, y: height = 2.44, z: center = .17, striped = false } = {}) {
  const random = randomFrom(23);
  const texture = faceTexture((ctx, size) => {
    const dye = ctx.createLinearGradient(0, 0, size, size);
    dye.addColorStop(0, '#eeeeee');
    dye.addColorStop(.55, '#ffffff');
    dye.addColorStop(1, '#e0e0e0');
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
    if (striped) {
      ctx.fillStyle = '#898989';
      for (let y = 11; y < size; y += 27) {
        for (const sign of [-1, 1]) {
          ctx.save();
          ctx.translate(sign > 0 ? 0 : size, y + random() * 12);
          ctx.scale(sign, 1);
          ctx.beginPath();
          ctx.moveTo(0, -6);
          ctx.bezierCurveTo(34, 5, 57, -1, 100 + random() * 23, 12);
          ctx.bezierCurveTo(61, 14, 21, 21, 0, 7);
          ctx.fill();
          ctx.restore();
        }
      }
    } else for (let y = 16; y < size; y += 37) {
      for (let x = 12; x < size; x += 35) {
        ctx.save();
        ctx.translate(x + random() * 18, y + random() * 17);
        ctx.rotate(random() * 6.28);
        const radius = 7 + random() * 8;
        stain(radius, '#909090');
        if (random() > .2) {
          ctx.translate(3, -1);
          stain(radius * .57, '#bebebe');
        }
        ctx.restore();
      }
    }
    for (let i = 0; i < 3500; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff2e' : '#48484822';
      ctx.fillRect(random() * size, random() * size, 1.5, 1.5);
    }
  });
  const hide = new T.PlaneGeometry(width, depth, 20, 10);
  hide.rotateX(-Math.PI / 2);
  const positions = hide.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const edge = Math.abs(z) > depth * .49;
    const ragged = edge ? .03 + .13 * random() : 0;
    const sag = -.13 * Math.cos(x * Math.PI / width) * Math.cos(z * Math.PI / depth);
    positions.setXYZ(i, x, sag - ragged * .8, z + Math.sign(z) * ragged);
  }
  hide.computeVertexNormals();
  const canopyPaint = material(colors[1], {
    map: texture,
    emissive: colors[1],
    emissiveMap: texture,
    emissiveIntensity: .25,
    side: T.DoubleSide
  });
  part(parent, hide, canopyPaint, 0, height, center);
  return canopyPaint;
}

function wheel(parent, x, z, radius, width, front, armored = false) {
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
  if (!front || armored) {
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
  if (armored) {
    rod(spin, v(sign * width * .50, 0, 0), v(sign * width * .78, 0, 0), radius * .34, iron, .70, 8);
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3;
      const lug = part(spin, new RoundedBoxGeometry(width * .86, radius * .23, radius * .43, 1, .035),
        stone, 0, Math.cos(angle) * radius * .88, Math.sin(angle) * radius * .88);
      lug.rotation.x = angle;
      rod(spin, v(sign * width * .49, Math.cos(angle) * radius * .56, Math.sin(angle) * radius * .56),
        v(sign * width * .66, Math.cos(angle) * radius * .56, Math.sin(angle) * radius * .56), .080, iron, .18, 5);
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

  const racePaint = canopy(body, colors);
  batchParts(body);
  for (const { spin } of wheels) batchParts(spin);
  return { root, body, wheels, racePaint };
}

function customKit(number, flames) {
  return material(0xffffff, {
    map: racingPaint(number, flames), transparent: true, alphaTest: .4, polygonOffset: true, polygonOffsetFactor: -1
  });
}

function hoodPaint(body, paint, width, length, y, z) {
  const panel = part(body, new T.PlaneGeometry(width, length), paint, 0, y, z);
  panel.rotation.set(-Math.PI / 2, 0, Math.PI);
}

function sideNumber(body, paint, x, y, z, side) {
  const panel = part(body, new T.PlaneGeometry(.76, .47), paint, x, y, z);
  panel.rotation.y = side * Math.PI / 2;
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

function finishVariant(root, body, wheels, racePaint) {
  root.add(body);
  batchParts(body);
  for (const { spin } of wheels) batchParts(spin);
  return { root, body, wheels, racePaint };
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

export function makeSpeedster(number) {
  const root = new T.Group(), body = new T.Group();
  const wheels = [];
  const paint = customKit(number, true);
  for (const side of [-1, 1]) {
    const x = side * .76;
    log(body, v(side * .48, .63, -2.0), v(x, .82, 1.63), .19);
    lashedBone(body, v(side * .60, .75, -1.02), v(side * .65, 1.89, -.61), .066);
    lashedBone(body, v(x, .83, 1.0), v(side * .65, 1.90, .61), .072);
    lashedBone(body, v(side * .65, 1.9, -.66), v(side * .65, 1.9, .67), .058);
    lashedBone(body, v(side * .76, .53, -.83), v(side * .92, .57, .92), .075);
    lashedBone(body, v(side * .60, .89, 1.34), v(side * .73, 2.40, 1.97), .094);
    curvedTusk(body, [v(x, .83, 1.46), v(side * .97, .92, 1.75), v(side * 1.03, 1.16, 1.98)], .095);
    sideNumber(body, paint, side * .922, .78, .65, side);
    headlight(body, side * .56, .82, -1.97, .143);
    wheels.push(wheel(root, side * 1.02, -1.90, .38, .36, true));
    wheels.push(wheel(root, side * 1.19, 1.23, .65, .56, false));
  }
  for (const [z, y, width] of [[-1.90, .38, 1.02], [1.23, .65, 1.19]]) {
    rod(body, v(-width, y, z), v(width, y, z), .085, iron);
  }
  for (const z of [-.61, .61]) lashedBone(body, v(-.70, 1.91, z), v(.70, 1.91, z), .050);
  const racePaint = canopy(body, ['#c97e2e', '#eeb452', '#9c4e27'], { width: 1.38, depth: 1.26, y: 1.91, z: 0 });
  part(body, new RoundedBoxGeometry(1.40, .25, 2.88, 2, .12), grain, 0, .56, .08);
  const hood = part(body, new RoundedBoxGeometry(1.30, .35, 1.67, 2, .16), amberWood, 0, .79, -1.23);
  hood.rotation.x = -.14;
  const badge = part(body, new T.PlaneGeometry(1.17, 1.16), paint, 0, 1.00, -1.34);
  badge.rotation.set(-Math.PI / 2 - .14, 0, Math.PI);
  part(body, new RoundedBoxGeometry(1.80, .16, .35, 1, .056), stone, 0, .35, -2.18);
  const brow = knot(body, v(0, .77, -2.20), .48);
  brow.scale.set(1, .62, 1.12);
  const muzzle = knot(body, v(0, .60, -2.52), .39);
  muzzle.scale.set(.72, .52, 1.30);
  for (const sign of [-1, 1]) {
    const socket = part(body, new T.SphereGeometry(.18, 12, 8), dark, sign * .235, .955, -2.28);
    socket.scale.set(.84, .26, 1.11);
    socket.rotation.z = sign * .47;
    const nostril = part(body, new T.SphereGeometry(.093, 9, 6), dark, sign * .095, .732, -2.67);
    nostril.scale.set(.62, .43, .95);
    rod(body, v(sign * .24, .81, -2.48), v(sign * .29, .53, -2.65), .064, bone, .18);
  }
  cockpit(body, 0, 1.10, .45);
  part(body, new RoundedBoxGeometry(.92, .55, .91, 2, .09), iron, 0, 1.03, 1.30);
  for (const x of [-.34, -.17, 0, .17, .34]) {
    rod(body, v(x, 1.28, .99), v(x, 1.28, 1.70), .072, stone);
  }
  spoiler(body, 2.12, 2.43, 1.98);
  return finishVariant(root, body, wheels, racePaint);
}

export function makeHeavy(number) {
  const root = new T.Group(), body = new T.Group();
  const wheels = [];
  const paint = customKit(number);
  for (const side of [-1, 1]) {
    const x = side * .95;
    log(body, v(x, .73, -1.57), v(x, .84, 1.59), .28);
    lashedBone(body, v(x, .96, -.95), v(side * .93, 2.40, -.63), .096);
    lashedBone(body, v(x, .95, .95), v(side * .93, 2.42, 1.0), .103);
    lashedBone(body, v(side * .93, 2.41, -.68), v(side * .93, 2.41, 1.04), .063);
    lashedBone(body, v(side * 1.12, .48, -.76), v(side * 1.18, .53, 1.07), .107);
    lashedBone(body, v(side * .78, 1.05, 1.12), v(side * .92, 2.62, 1.92), .127);
    const shield = part(body, new RoundedBoxGeometry(.14, .58, .92, 2, .08), stone, side * 1.24, .88, .22);
    shield.rotation.z = side * .08;
    sideNumber(body, paint, side * 1.32, .88, .22, side);
    for (const z of [-.18, .60]) knot(body, v(side * 1.31, .87, z), .057, iron);
    for (const z of [-1.04, .81]) {
      const strap = part(body, new T.TorusGeometry(.29, .028, 6, 12), iron, x, .78, z);
      strap.scale.x = 1.18;
    }
    const slab = knot(body, v(side * .89, .52, -1.95), .55, stone);
    slab.scale.set(1.19, .82, .62);
    const band = part(body, new RoundedBoxGeometry(.14, .70, .12, 1, .042), iron, side * .67, .54, -2.14);
    band.rotation.x = -.11;
    curvedTusk(body, [
      v(side * .99, .53, -2.14), v(side * 1.14, .52, -2.38),
      v(side * 1.31, .69, -2.49), v(side * 1.40, .94, -2.47)
    ], .175);
    headlight(body, side * .82, 1.14, -1.68, .18);
    wheels.push(wheel(root, side * 1.31, -1.30, .52, .59, true, true));
    wheels.push(wheel(root, side * 1.31, 1.25, .71, .66, false, true));
  }
  for (const [z, y] of [[-1.30, .52], [1.25, .71]]) rod(body, v(-1.32, y, z), v(1.32, y, z), .13, iron);
  for (const z of [-.63, 1.00]) lashedBone(body, v(-1, 2.44, z), v(1, 2.44, z), .07);
  const racePaint = canopy(body, ['#ad6325', '#d99942', '#8e4725'], { width: 1.97, depth: 1.68, y: 2.45, z: .17, striped: true });
  part(body, new RoundedBoxGeometry(1.81, .39, 3.13, 2, .12), wood, 0, .56, .04);
  const ram = knot(body, v(0, .52, -2.04), .71, stone);
  ram.scale.set(1.26, .79, .59);
  part(body, new RoundedBoxGeometry(1.32, .64, .94, 2, .11), stone, 0, .99, -1.15);
  part(body, new RoundedBoxGeometry(.98, .36, .12, 2, .068), dark, 0, 1.02, -1.66);
  for (let i = -3; i <= 3; i++) rod(body, v(i * .125, .87, -1.73), v(i * .125, 1.16, -1.73), .033, iron);
  part(body, new RoundedBoxGeometry(.86, .34, .68, 2, .078), iron, 0, 1.39, -1.20);
  part(body, new RoundedBoxGeometry(.61, .26, .54, 2, .061), stone, 0, 1.63, -1.14);
  part(body, new RoundedBoxGeometry(.46, .14, .08, 2, .037), dark, 0, 1.66, -1.42);
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      rod(body, v(sign * .28, 1.42, -.91 - i * .17), v(sign * .53, 1.33, -.91 - i * .17), .068, iron);
    }
  }
  cockpit(body, -.28, 1.21, .53);
  part(body, new RoundedBoxGeometry(1.25, .47, .61, 2, .10), iron, 0, 1.08, 1.23);
  spoiler(body, 2.63, 2.64, 1.98);
  return finishVariant(root, body, wheels, racePaint);
}
