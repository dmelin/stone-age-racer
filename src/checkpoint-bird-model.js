import * as T from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { bindSkinnedSurface } from './dinosaur-surface.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const smooth = T.MathUtils.smoothstep;
const skin = new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: T.DoubleSide });
const [red, coral, blue, indigo, jade, gold, cream, pink, bill, dark] = [
  0xb93626, 0xee6544, 0x3976af, 0x273b73, 0x54a36f,
  0xe7ab43, 0xffe6bd, 0xc98a80, 0xc39b64, 0x39251c
].map(value => new T.Color(value));

function joint(parent, name, x = 0, y = 0, z = 0) {
  const bone = new T.Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function ellipsoid(x, y, z, rx, ry, rz) {
  const n = Math.hypot(x / rx, y / ry, z / rz);
  return n > 1e-6 ? n * (n - 1) / Math.hypot(x / rx ** 2, y / ry ** 2, z / rz ** 2)
    : -Math.min(rx, ry, rz);
}

function union(a, b, width) {
  const overlap = Math.max(0, width - Math.abs(a - b));
  return Math.min(a, b) - overlap * overlap / (4 * width);
}

function digitSegment(a, b, start, end, claw = false) {
  const axis = b.clone().sub(a);
  return { a, axis, inverse: 1 / axis.lengthSq(), start, taper: end - start, claw };
}

const footSegments = [digitSegment(v(0, .262, .026), v(0, .052, .017), .048, .026)];
for (let toe = -1; toe <= 1; toe++) {
  const trim = Math.abs(toe) * .023;
  const base = v(toe * .016, .041, .023);
  const bend = v(toe * .046, .044, -.067 + trim * .55);
  const nail = v(toe * .074, .039, -.120 + trim);
  const hook = v(toe * .081, .029, -.151 + trim);
  footSegments.push(
    digitSegment(base, bend, .025, .019),
    digitSegment(bend, nail, .019, .017),
    digitSegment(nail, hook, .017, .011, true),
    digitSegment(hook, v(toe * .084, .013, -.165 + trim), .011, .004, true)
  );
}
footSegments.push(
  digitSegment(v(-.008, .053, .029), v(-.038, .034, .097), .022, .016),
  digitSegment(v(-.038, .034, .097), v(-.056, .013, .131), .016, .005, true)
);

function footField(x, y, z, sample) {
  let d = Infinity, nail = Infinity, digits = Infinity;
  for (const { a, axis, inverse, start, taper, claw } of footSegments) {
    const dx = x - a.x, dy = y - a.y, dz = z - a.z;
    const t = T.MathUtils.clamp((dx * axis.x + dy * axis.y + dz * axis.z) * inverse, 0, 1);
    const part = Math.hypot(dx - t * axis.x, dy - t * axis.y, dz - t * axis.z) - start - t * taper;
    d = union(d, part, .012);
    if (claw) nail = Math.min(nail, part);
    else digits = Math.min(digits, part);
  }
  if (sample) sample.claw = smooth(digits - nail, -.003, .010);
  return d;
}

function birdField(x, y, z) {
  const side = Math.abs(x);
  let d = ellipsoid(x, y - .392 + z * .21, z - .113, .181, .159, .465);
  d = union(d, ellipsoid(x, y - .478, z + .083, .208, .199, .271), .121);
  d = union(d, ellipsoid(x, y - .557 - (z + .34) * .28, z + .322, .129, .105, .256), .108);
  d = union(d, ellipsoid(x, y - .619, z + .484, .133, .127, .158), .065);
  d = union(d, ellipsoid(side - .103, y - .674, z + .544, .034, .032, .077), .033);
  if (z < -.50) {
    d = union(d, ellipsoid(x, y - .618 - (z + .88) * .06, z + .879, .113, .095, .360), .062);
    d = union(d, ellipsoid(x, y - .585, z + 1.162, .129, .104, .146), .067);
    d = union(d, ellipsoid(x, y - .525, z + 1.213, .096, .132, .096), .063);
    d = union(d, ellipsoid(x, y - .443 - (z + 1.21) * .50, z + 1.206, .053, .101, .061), .041);
  }
  if (y > .30 && y < .66 && z > -.34 && z < .34) {
    const along = smooth(side, .14, .87);
    const chord = .137 - .081 * along;
    const depth = .074 - .056 * along;
    const airfoil = (Math.hypot((y - .489 + along * .025) / depth,
      (z - .035 - along * .056) / chord) - 1) * depth;
    d = union(d, Math.max(airfoil, side - .86, .09 - side), .070);
  }
  d = union(d, ellipsoid(x, y - .32, z - .39, .142, .092, .181), .070);
  if (y < .38 && z > -.24 && z < .21 && side < .28) {
    d = union(d, footField(side - .103, y, z), .054 * smooth(y, .11, .26) + .008);
  }
  const socket = Math.exp(-(((y - .642) / .062) ** 2 + ((z + .539) / .047) ** 2));
  if (side > .085) d += socket * .015 * smooth(side, .085, .135);
  return d;
}

function markGeometry(parent, geometry, color) {
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const shade = new T.Color();
  for (let i = 0; i < count; i++) shade.copy(color).multiplyScalar(.91 + .14 * Math.sin(i * 1.17)).toArray(colors, i * 3);
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  const mesh = new T.Mesh(geometry, skin);
  parent.add(mesh);
  return mesh;
}

function inset(parent, color, position, dimensions) {
  const mesh = markGeometry(parent, new T.SphereGeometry(1, 16, 10).scale(...dimensions), color);
  mesh.position.copy(position);
}

function feather(parent, color, start, tip, width, normal = v(0, 1, 0), bend = 0) {
  const direction = tip.clone().sub(start);
  const lateral = new T.Vector3().crossVectors(direction, normal).normalize();
  const positions = [], indices = [];
  const curve = Math.sin(start.x * 91 + start.y * 37 + tip.x * 28 + tip.z * 49);
  const notchSide = curve > 0 ? 1 : -1;
  const outline = [[0, .18], [.18, .66], [.39, .96], [.61, 1], [.74, .94], [.80, .87],
    [.86, .75], [.925, .57], [.973, .33], [1, .035]];
  for (const [i, [t, section]] of outline.entries()) {
    const center = start.clone().lerp(tip, t)
      .addScaledVector(lateral, Math.sin(Math.PI * t) * bend + width * curve * t ** 3 * .32);
    const notch = i === 5 && Math.abs(curve) > .42 ? .12 + Math.abs(curve) * .10 : 0;
    const taper = .15 * curve * t;
    positions.push(center.clone().addScaledVector(lateral,
      width * section * (.92 + taper - (notchSide > 0 ? notch : 0))),
      center.clone().addScaledVector(normal, width * section * .18),
      center.clone().addScaledVector(lateral,
        -width * section * (1 - taper - (notchSide < 0 ? notch : 0))));
    if (i === outline.length - 1) continue;
    for (let side = 0; side < 2; side++) {
      const a = i * 3 + side;
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions.flatMap(p => p.toArray()), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  markGeometry(parent, geometry, color);
}

function lowerBill(parent) {
  const profile = [[0, .014, -.02, .014], [-.08, .096, -.029, .040], [-.20, .110, -.048, .043],
    [-.36, .088, -.074, .031], [-.50, .064, -.089, .026], [-.592, .011, -.085, .011]];
  const sides = 14, points = [], indices = [];
  for (const [ring, [z, w, y, h]] of profile.entries()) {
    for (let j = 0; j < sides; j++) {
      const angle = j * Math.PI * 2 / sides;
      points.push(Math.cos(angle) * w, y + Math.sin(angle) * h, z);
      if (ring === profile.length - 1) continue;
      const a = ring * sides + j, b = ring * sides + (j + 1) % sides;
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  markGeometry(parent, geometry, bill);
}

function createSkin(bones) {
  const size = 94, sx = 1.94, sy = 1.15, sz = 2.45, cy = .43, cz = -.35;
  const field = new MarchingCubes(size, skin, false, false, 42000);
  field.isolation = 1;
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = birdField((x / size - .5) * sx, (y / size - .5) * sy + cy, (z / size - .5) * sz + cz);
        field.setCell(x, y, z, 1 - d);
      }
    }
  }
  field.update();
  const count = field.geometry.drawRange.count;
  const points = field.geometry.attributes.position.array.slice(0, count * 3);
  const normals = field.geometry.attributes.normal.array.slice(0, count * 3);
  field.geometry.dispose();
  const colors = new Float32Array(count * 3);
  const indices = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const tint = new T.Color(), footMark = { claw: 0 };
  for (let i = 0; i < count; i++) {
    const j = i * 3;
    const x = points[j] *= sx / 2;
    const y = points[j + 1] = points[j + 1] * sy / 2 + cy;
    const z = points[j + 2] = points[j + 2] * sz / 2 + cz;
    normals[j] /= sx;
    normals[j + 1] /= sy;
    normals[j + 2] /= sz;
    const wing = smooth(Math.abs(x), .158, .385) * smooth(y, .31, .45);
    const wrist = wing * smooth(Math.abs(x), .62, .83);
    const head = 1 - smooth(z, -.44, -.235);
    const foot = 1 - smooth(y, .09, .265);
    const tail = smooth(z, .32, .51);
    const blends = [[0, 1 - Math.max(wing, head, foot, tail)],
      [bones.head, head], [x < 0 ? bones.leftWing : bones.rightWing, wing - wrist],
      [x < 0 ? bones.leftWrist : bones.rightWrist, wrist],
      [x < 0 ? bones.leftFoot : bones.rightFoot, foot], [bones.tail, tail]];
    blends.sort((a, b) => b[1] - a[1]);
    const total = blends.slice(0, 4).reduce((sum, entry) => sum + entry[1], 0);
    for (let n = 0; n < 4; n++) {
      indices[i * 4 + n] = blends[n][0];
      weights[i * 4 + n] = blends[n][1] / total;
    }
    const ruff = smooth(z + .022 * Math.sin(y * 52 + x * 53), -.356, -.302)
      * (1 - smooth(z, -.224, -.098)) * (1 - smooth(Math.abs(x), .13, .24)) * smooth(y, .36, .48);
    const beak = 1 - smooth(z + .023 * Math.cos(y * 26), -.643, -.571);
    const plumage = smooth(y, .18, .29) * smooth(z, -.34, -.22);
    const row = y * 18 + z * 4;
    const sector = Math.atan2(x, z - .05) * 2.8 + (Math.floor(row) % 2) * .5;
    const scallop = Math.abs((row % 1) - .17 - .21 * Math.cos(sector * Math.PI * 2));
    const featherEdge = plumage * (1 - smooth(scallop, .038, .18)) * .16;
    const horn = beak * (.049 * Math.sin(52 * z + 18 * x + 13 * y) + .032 * Math.cos(103 * z - 53 * y));
    const grain = .97 + .038 * Math.sin(58 * x + 47 * y) * Math.sin(48 * z - 22 * y) - featherEdge + horn;
    footMark.claw = 0;
    if (y < .09) footField(Math.abs(x) - .103, y, z, footMark);
    const footTone = 1 - smooth(y, .085, .235);
    const scales = (1 - smooth(y, .055, .185)) * (.5 + .5 * Math.sin(z * 182 + y * 44));
    tint.copy(red).lerp(coral, smooth(y, .22, .58) * .65).lerp(cream, ruff)
      .lerp(pink, smooth(y, .43, .58) * (1 - smooth(z, -.33, -.19)))
      .lerp(bill, beak).lerp(bill, footTone).lerp(dark, footMark.claw * .96)
      .multiplyScalar(grain * (1 - scales * .15)).toArray(colors, j);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(points, 3));
  g.setAttribute('hideRest', g.attributes.position);
  g.setAttribute('normal', new T.BufferAttribute(normals, 3));
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  g.setAttribute('skinIndex', new T.BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
  return g;
}

export function makeCheckpointBirdModel(root) {
  const body = new T.Bone();
  body.name = 'Body';
  const head = joint(body, 'Head', 0, .560, -.388);
  const jaw = joint(head, 'Lower bill', 0, .002, -.202);
  const tail = joint(body, 'Tail', 0, .32, .38);
  const primaryReach = [1.12, 1.10, 1.03, 1.04, .94, .94, .84, .82, .72, .70, .60];
  const primarySweep = [-.16, -.09, -.018, .075, .128, .226, .272, .381, .448, .537, .579];
  const covertReach = [.56, .61, .54, .58, .50, .58, .53, .59, .54, .57, .51];
  const secondaries = [.29, .327, .35, .346, .39, .403, .394, .458, .465, .509, .505, .551];
  const wings = [-1, 1].map(side => {
    const label = side < 0 ? 'Left' : 'Right';
    const wing = joint(body, label + ' shoulder', side * .157, .478, -.015);
    wing.rotation.order = 'YZX';
    const wrist = joint(wing, label + ' wingtip', side * .61, .004, .080);
    const foot = joint(body, label + ' foot', side * .103, .216, .025);
    for (let i = 10; i >= 0; i--) {
      const t = i / 10;
      const reach = primaryReach[i];
      const sweep = primarySweep[i];
      const base = side * (-.053 + .25 * t);
      feather(wrist, (i < 2 || i % 4 === 0) ? indigo : blue,
        v(base, -.018, -.099 + t * .159), v(side * reach, -.068, sweep),
        .091 - t * .016 + Math.sin(i * 2.4) * .006, undefined, side * (.058 + .025 * Math.sin(i * 1.73)));
      feather(wrist, i < 3 ? jade : jade.clone().lerp(blue, t * .58),
        v(base - side * .07, .018, -.086 + t * .126),
        v(side * reach * covertReach[i], -.034, sweep * .69 + .036), .066, undefined, side * .037);
    }
    for (let i = 11; i >= 0; i--) {
      const t = i / 11;
      const start = .053 + t * .63;
      const sweep = secondaries[i];
      feather(wing, i % 4 === 1 ? indigo : blue, v(side * start, -.017, .015 + t * .08),
        v(side * (start + .17 + t * .07 + Math.cos(i * 2.4) * .017), -.070, sweep), .068);
      feather(wing, i % 3 ? gold : gold.clone().lerp(coral, .26), v(side * (start - .022), .018, -.010),
        v(side * (start + .145), -.026, sweep * .65), .055);
      feather(wing, i % 2 ? coral : red, v(side * (start - .024), .026, -.037),
        v(side * (start + .105), -.003, sweep * .39), .055);
    }
    inset(head, pink.clone().multiplyScalar(.72), v(side * .099, .084, -.153), [.024, .044, .044]);
    inset(head, cream, v(side * .115, .085, -.158), [.013, .032, .033]);
    inset(head, gold, v(side * .125, .085, -.164), [.009, .022, .023]);
    inset(head, dark, v(side * .132, .085, -.168), [.005, .012, .012]);
    inset(head, dark, v(side * .093, .112, -.325), [.012, .014, .028]);
    return { wing, wrist, foot, side };
  });
  lowerBill(jaw);
  inset(jaw, dark, v(0, -.025, -.244), [.078, .019, .19]);
  const tailLengths = [.835, .966, 1.058, 1.128, 1.043, .987, .813];
  for (let i = -3; i <= 3; i++) {
    feather(tail, [blue, indigo, coral, gold, coral, indigo, blue][i + 3],
      v(i * .029, .029, .013), v(i * .084 + .016 * Math.sin(i * 2), -.17 + Math.abs(i) * .035, tailLengths[i + 3]),
      .075 + .004 * Math.cos(i * 2), undefined, i * .028);
  }
  for (const [i, color] of [blue, jade, coral].entries()) {
    feather(head, color, v(0, .157, -.052), v((i - 1) * .044, .245 + i * .018, .236 + i * .026), .033);
  }
  for (let i = 0; i < 18; i++) {
    const angle = i * Math.PI / 9;
    const x = Math.sin(angle), y = Math.cos(angle);
    const normal = v(x, y, -.12).normalize();
    feather(body, cream.clone().lerp(bill, i % 3 * .10),
      v(x * .104, .555 + y * .108, -.331),
      v(x * .231, .544 + y * .191, -.112 + Math.abs(x) * .025),
      .050, normal, .023);
    feather(body, cream, v(x * .119, .557 + y * .118, -.348),
      v(x * .186, .547 + y * .173, -.208), .049, normal, -.021);
  }
  const bones = [body, head, jaw, tail, ...wings.flatMap(({ wing, wrist, foot }) => [wing, wrist, foot])];
  const surface = createSkin({
    head: bones.indexOf(head), tail: bones.indexOf(tail),
    leftWing: bones.indexOf(wings[0].wing), rightWing: bones.indexOf(wings[1].wing),
    leftWrist: bones.indexOf(wings[0].wrist), rightWrist: bones.indexOf(wings[1].wrist),
    leftFoot: bones.indexOf(wings[0].foot), rightFoot: bones.indexOf(wings[1].foot)
  });
  bindSkinnedSurface(root, body, surface, skin, bones, 'Checkpoint bird skin');
  return { body, head, jaw, tail, wings };
}
