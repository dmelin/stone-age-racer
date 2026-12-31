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
  let d = ellipsoid(x, y - .392 - z * .16, z - .087, .208, .212, .365);
  d = union(d, ellipsoid(x, y - .445, z + .139, .174, .220, .219), .101);
  d = union(d, ellipsoid(x, y - .568, z + .216, .114, .190, .126), .104);
  d = union(d, ellipsoid(x, y - .701, z + .280, .134, .117, .143), .071);
  d = union(d, ellipsoid(x, y - .678, z + .467, .108, .081, .211), .044);
  d = union(d, ellipsoid(x, y - .631, z + .615, .077, .096, .091), .052);
  d = union(d, ellipsoid(x, y - .568, z + .646, .047, .092, .053), .044);
  d = union(d, ellipsoid(side - .103, y - .746, z + .339, .040, .028, .077), .033);
  if (y > .30 && y < .58 && z > -.25 && z < .34) {
    d = union(d, ellipsoid(side - .30, y - .455, z - .018 - side * .15, .26, .065, .145), .115);
  }
  d = union(d, ellipsoid(x, y - .32, z - .39, .142, .092, .181), .070);
  if (y < .38 && z > -.24 && z < .21 && side < .28) {
    d = union(d, footField(side - .103, y, z), .054 * smooth(y, .11, .26) + .008);
  }
  const socket = Math.exp(-(((y - .718) / .064) ** 2 + ((z + .34) / .057) ** 2));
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

function feather(parent, color, start, tip, width) {
  const direction = tip.clone().sub(start);
  const lateral = v(-direction.z, 0, direction.x).normalize().multiplyScalar(width);
  const shoulder = start.clone().addScaledVector(direction, .31);
  const widest = start.clone().addScaledVector(direction, .57);
  const spine = widest.clone().add(v(0, width * .26, 0));
  const positions = [start, shoulder.clone().addScaledVector(lateral, .72), widest.clone().add(lateral),
    tip, widest.clone().sub(lateral), shoulder.sub(lateral), spine];
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions.flatMap(p => p.toArray()), 3));
  geometry.setIndex([0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6]);
  geometry.computeVertexNormals();
  markGeometry(parent, geometry, color);
}

function createSkin(bones) {
  const size = 76, sx = 1.30, sy = 1.18, sz = 1.66, cy = .43, cz = -.05;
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
    const wing = smooth(Math.abs(x), .142, .345) * smooth(y, .31, .40);
    const head = smooth(y, .445, .63) * (1 - smooth(z, -.14, .025));
    const foot = 1 - smooth(y, .09, .265);
    const tail = smooth(z, .32, .51);
    const blends = [[0, 1 - Math.max(wing, head, foot, tail)],
      [bones.head, head], [x < 0 ? bones.leftWing : bones.rightWing, wing],
      [x < 0 ? bones.leftFoot : bones.rightFoot, foot], [bones.tail, tail]];
    blends.sort((a, b) => b[1] - a[1]);
    const total = blends.slice(0, 4).reduce((sum, entry) => sum + entry[1], 0);
    for (let n = 0; n < 4; n++) {
      indices[i * 4 + n] = blends[n][0];
      weights[i * 4 + n] = blends[n][1] / total;
    }
    const ruff = smooth(y + .022 * Math.sin(z * 52 + x * 53), .451, .486)
      * (1 - smooth(y, .518, .551)) * (1 - smooth(z, -.105, -.042)) * (1 - smooth(Math.abs(x), .13, .22));
    const beak = 1 - smooth(z + .012 * Math.cos(y * 31), -.415, -.355);
    const plumage = smooth(y, .18, .29) * smooth(z, -.34, -.22);
    const row = y * 18 + z * 4;
    const sector = Math.atan2(x, z - .05) * 2.8 + (Math.floor(row) % 2) * .5;
    const scallop = Math.abs((row % 1) - .17 - .21 * Math.cos(sector * Math.PI * 2));
    const featherEdge = plumage * (1 - smooth(scallop, .038, .18)) * .16;
    const grain = .97 + .038 * Math.sin(58 * x + 47 * y) * Math.sin(48 * z - 22 * y) - featherEdge;
    footMark.claw = 0;
    if (y < .09) footField(Math.abs(x) - .103, y, z, footMark);
    const footTone = 1 - smooth(y, .085, .235);
    const scales = (1 - smooth(y, .055, .185)) * (.5 + .5 * Math.sin(z * 182 + y * 44));
    tint.copy(red).lerp(coral, smooth(y, .22, .58) * .65).lerp(cream, ruff)
      .lerp(pink, smooth(y, .515, .64) * (1 - smooth(z, -.02, .10)))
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
  const head = joint(body, 'Head', 0, .565, -.218);
  const jaw = joint(head, 'Lower bill', 0, .045, -.119);
  const tail = joint(body, 'Tail', 0, .32, .35);
  const wings = [-1, 1].map(side => {
    const label = side < 0 ? 'Left' : 'Right';
    const wing = joint(body, label + ' shoulder', side * .143, .456, -.015);
    wing.rotation.order = 'YZX';
    const wrist = joint(wing, label + ' wingtip', side * .38, 0, .105);
    const foot = joint(body, label + ' foot', side * .103, .216, .025);
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const base = .38 - t * .30;
      const tip = .99 - t * .55;
      const sweep = .09 + .43 * Math.sin(t * Math.PI * .83);
      if (i < 5) {
        feather(wrist, i % 3 ? blue : indigo, v(side * (base - .38), -.024, -.067 + t * .14),
          v(side * (tip - .38), -.064, sweep - .105), .079);
      } else {
        feather(wing, i % 3 ? blue : indigo, v(side * base, -.024, .038 + t * .14),
          v(side * tip, -.064, sweep), .073);
      }
      feather(wing, i < 3 ? jade : gold, v(side * base, .007, .019 + t * .11),
        v(side * (base + (tip - base) * .62), -.019, sweep * .70), .069);
      feather(wing, i % 2 ? coral : red, v(side * base * .82, .027, -.04 + t * .13),
        v(side * (base + (tip - base) * .28), .002, sweep * .39 + .023), .056);
    }
    inset(head, pink.clone().multiplyScalar(.77), v(side * .110, .151, -.113), [.024, .044, .044]);
    inset(head, cream, v(side * .123, .151, -.116), [.013, .032, .034]);
    inset(head, gold, v(side * .132, .151, -.125), [.009, .022, .023]);
    inset(head, dark, v(side * .140, .152, -.127), [.005, .012, .012]);
    inset(head, dark, v(side * .096, .141, -.286), [.011, .011, .022]);
    return { wing, wrist, foot, side };
  });
  const lower = new T.SphereGeometry(1, 18, 12).scale(.087, .035, .159);
  lower.translate(0, -.047, -.138);
  markGeometry(jaw, lower, bill);
  inset(jaw, dark, v(0, -.025, -.14), [.064, .018, .127]);
  for (let i = -2; i <= 2; i++) {
    feather(tail, [blue, coral, gold, coral, blue][i + 2],
      v(i * .037, .017, .015), v(i * .093, -.10 + Math.abs(i) * .025, .63 - Math.abs(i) * .071), .061);
  }
  for (const [i, color] of [blue, jade, coral].entries()) {
    feather(head, color, v(0, .22, .013), v((i - 1) * .058, .342 + i * .022, .251 + i * .031), .039);
  }
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    const x = Math.sin(angle), z = Math.cos(angle);
    feather(head, cream, v(x * .119, .001, z * .109),
      v(x * .196, -.107 - Math.max(0, -z) * .024, z * .206), .046);
  }
  const bones = [body, head, jaw, tail, ...wings.flatMap(({ wing, wrist, foot }) => [wing, wrist, foot])];
  const surface = createSkin({
    head: bones.indexOf(head), tail: bones.indexOf(tail),
    leftWing: bones.indexOf(wings[0].wing), rightWing: bones.indexOf(wings[1].wing),
    leftFoot: bones.indexOf(wings[0].foot), rightFoot: bones.indexOf(wings[1].foot)
  });
  bindSkinnedSurface(root, body, surface, skin, bones, 'Checkpoint bird skin');
  return { body, head, jaw, tail, wings };
}
