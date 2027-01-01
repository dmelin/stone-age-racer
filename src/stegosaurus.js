import * as T from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { makeDinosaurGait } from './dinosaur-gait.js';
import { dinosaurSkin } from './dinosaur-skin.js';
import { bindSkinnedSurface, makeSpineCurve } from './dinosaur-surface.js';
import { makeTrackGrazer } from './track-grazer.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const { smoothstep: smooth, clamp, lerp } = T.MathUtils;
const hide = new T.Color(0x887b46);
const belly = new T.Color(0xd0b680);
const stripe = new T.Color(0x575637);
const plateBase = new T.Color(0x85573b);
const plateTip = new T.Color(0xcb7847);
const horn = new T.Color(0xd8c49b);
const beak = new T.Color(0x53432e);
const material = dinosaurSkin({ vertexColors: true, roughness: .91 });

const neckLine = [v(0, 1.22, -.74), v(0, 1.15, -1.10), v(0, .97, -1.43), v(0, .89, -1.68)];
const tailLine = [v(0, 1.36, .80), v(0, 1.24, 1.40), v(0, 1.11, 2.02), v(0, 1.14, 2.63), v(0, 1.25, 3.03)];
const plates = [
  [-1.17, 1.35, .29, .15], [-.91, 1.59, .39, .19], [-.61, 1.76, .52, .23],
  [-.26, 1.88, .68, .25], [.12, 1.94, .81, .27], [.50, 1.96, .88, .28],
  [.91, 1.89, .78, .25], [1.29, 1.66, .64, .22], [1.62, 1.46, .46, .18],
  [1.89, 1.29, .30, .14]
].map(([z, y, height, width], i) => ({ z, y, height, width, side: i % 2 ? 1 : -1 }));

const spikes = [2.41, 2.77].flatMap((z, i) => [-1, 1].map(side => {
  const base = v(side * .075, 1.14 + i * .06, z);
  const axis = v(side * (.64 - i * .11), .33 - i * .07, .25);
  return { base, axis, inverse: 1 / axis.lengthSq() };
}));

function oval(x, y, z, rx, ry, rz) {
  return (Math.hypot(x / rx, y / ry, z / rz) - 1) * Math.min(rx, ry, rz);
}

function join(a, b, width) {
  return Math.min(a, b) - Math.max(0, width - Math.abs(a - b)) ** 2 / (4 * width);
}

function plateDistance(x, y, z, plate) {
  const rise = (y - plate.y) / plate.height;
  const lean = x * plate.side - (.135 + rise * .29);
  const sweep = z - plate.z - rise * plate.height * .28;
  // The pointed profile is broad at the root and swept back at the tip.
  const profile = Math.abs((rise - .36) / .64) ** 1.44 + Math.abs(sweep / plate.width) ** 1.44;
  return (Math.sqrt((lean / (.105 - .042 * clamp(rise, 0, 1))) ** 2 + profile ** (2 / 1.44)) - 1) * .10;
}

function spikeDistance(x, y, z, { base, axis, inverse }) {
  const dx = x - base.x, dy = y - base.y, dz = z - base.z;
  const t = clamp((dx * axis.x + dy * axis.y + dz * axis.z) * inverse, 0, 1);
  return Math.hypot(dx - t * axis.x, dy - t * axis.y, dz - t * axis.z) - lerp(.113, .028, t);
}

function addDetail(bone, color, position, size) {
  const geometry = new T.SphereGeometry(1, 16, 10).scale(...size);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  const part = new T.Mesh(geometry, material);
  part.position.copy(position);
  bone.add(part);
  return part;
}

function buildSurface(legs, neck, tail, bones, head) {
  const size = 80;
  const span = v(2.35, 3.22, 6.05), center = v(0, 1.38, .44);
  const field = new MarchingCubes(size, material, false, false, 50000);
  field.isolation = 1;
  for (let iz = 0; iz < size; iz++) {
    const z = (iz / size - .5) * span.z + center.z;
    for (let iy = 0; iy < size; iy++) {
      const y = (iy / size - .5) * span.y + center.y;
      for (let ix = 0; ix < size; ix++) {
        const x = (ix / size - .5) * span.x;
        let distance = oval(x, y - 1.21, z - .12, .69, .74, 1.27);
        distance = join(distance, oval(x, y - 1.31, z - .63, .64, .65, .71), .14);
        if (z < -.58 && y > .48 && Math.abs(x) < .52) {
          distance = join(distance, neck.sample(x, y, z), .14);
          distance = join(distance, oval(x, y - .92, z + 1.69, .249, .246, .37), .084);
          distance = join(distance, oval(x, y - .80, z + 1.96, .172, .122, .21), .065);
        }
        if (z > .80 && y > .66 && y < 1.86) {
          distance = join(distance, tail.sample(x, y, z), .12);
          if (z > 2.24) {
            for (const spike of spikes) distance = join(distance, spikeDistance(x, y, z, spike), .052);
          }
        }
        if (y > 1.27 && Math.abs(x) < .60) {
          for (const plate of plates) {
            if (Math.abs(z - plate.z) > plate.width + .31) continue;
            distance = join(distance, plateDistance(x, y, z, plate), .056);
          }
        }
        if (y < 1.57) for (const leg of legs) {
          const dx = x - leg.x, dz = z - leg.z;
          if (Math.abs(dx) > .52 || Math.abs(dz) > .53) continue;
          const thigh = oval(dx, y - leg.height * .80, dz, leg.front ? .22 : .32,
            leg.height * .52, leg.front ? .26 : .38);
          const shin = oval(dx, y - leg.segmentLength * .73, dz, leg.front ? .14 : .18,
            leg.segmentLength * .79, leg.front ? .15 : .20);
          const foot = oval(dx, y - .135, dz + .058, leg.front ? .18 : .23, .125, .22);
          distance = join(distance, join(join(thigh, shin, .12), foot, .087), .15);
        }
        field.setCell(ix, iy, iz, 1 - distance);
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
  const tint = new T.Color(), rest = new T.Vector3();
  const neckIndex = bones.indexOf(neck.bones[0]), tailIndex = bones.indexOf(tail.bones[0]);
  const headIndex = bones.indexOf(head);
  const sample = { progress: 0 };
  for (let i = 0; i < count; i++) {
    const p = i * 3;
    const x = points[p] = points[p] * span.x / 2;
    const y = points[p + 1] = points[p + 1] * span.y / 2 + center.y;
    const z = points[p + 2] = points[p + 2] * span.z / 2 + center.z;
    rest.set(normals[p] / span.x, normals[p + 1] / span.y, normals[p + 2] / span.z)
      .normalize().toArray(normals, p);

    const band = .5 + .5 * Math.sin(z * 15 - y * 4.1 + .68 * Math.sin(x * 13 + y * 9));
    tint.copy(hide).lerp(belly, (1 - smooth(y, .75, 1.24)) * .69)
      .lerp(stripe, smooth(band, .48, .96) * smooth(y, .91, 1.73) * .64);
    for (const plate of plates) {
      if (y < plate.y || Math.abs(z - plate.z) > plate.width + .31) continue;
      const mask = (1 - smooth(plateDistance(x, y, z, plate), .015, .048))
        * smooth(y - plate.y, .015, .17);
      tint.lerp(plateBase, mask);
      tint.lerp(plateTip, mask * smooth((y - plate.y) / plate.height, .20, .87));
    }
    if (z > 2.3) {
      for (const spike of spikes) {
        tint.lerp(horn, smooth(Math.abs(x), .13, .32)
          * (1 - smooth(spikeDistance(x, y, z, spike), .015, .052)));
      }
    }
    tint.lerp(beak, 1 - smooth(z, -2.11, -1.93));
    tint.multiplyScalar(.975 + .042 * Math.sin(x * 24 + y * 14) * Math.cos(z * 23)).toArray(colors, p);

    let nearest = 0, distance = Infinity;
    for (const [j, leg] of legs.entries()) {
      const d = (x - leg.x) ** 2 + (z - leg.z) ** 2;
      if (d >= distance) continue;
      nearest = j;
      distance = d;
    }
    const leg = legs[nearest];
    const limb = (1 - smooth(y, leg.height * .76, leg.height * 1.23))
      * (1 - smooth(Math.sqrt(distance), .27, .51));
    const shin = 1 - smooth(y, leg.height * .43, leg.height * .72);
    const foot = 1 - smooth(y, .14, .36);
    const spine = smooth(Math.abs(z), .06, .82);
    const limbIndex = 3 + nearest * 3;
    const influence = [
      [0, (1 - limb) * (1 - spine)], [z < 0 ? 1 : 2, (1 - limb) * spine],
      [limbIndex, limb * (1 - shin)], [limbIndex + 1, limb * shin * (1 - foot)],
      [limbIndex + 2, limb * shin * foot]
    ];
    const tailAmount = smooth(z, .99, 1.63) * (1 - smooth(y, 1.75, 2.0));
    const neckAmount = 1 - smooth(z, -1.30, -.83);
    const flexible = Math.max(neckAmount, tailAmount);
    if (flexible > .001) {
      const curve = tailAmount > neckAmount ? tail : neck;
      const start = curve === tail ? tailIndex : neckIndex;
      // Spikes project far from the tail. Sample their attachment along its centerline.
      curve.sample(0, lerp(y, 1.17, smooth(z, 2.25, 2.41)), z, sample);
      const segment = sample.progress * (curve.bones.length - 1);
      const a = Math.min(curve.bones.length - 2, Math.floor(segment));
      const mix = segment - a;
      const skull = 1 - smooth(z, -1.70, -1.46);
      for (const entry of influence) entry[1] *= 1 - flexible;
      influence.push([start + a, flexible * (1 - skull) * (1 - mix)],
        [start + a + 1, flexible * (1 - skull) * mix], [headIndex, flexible * skull]);
    }
    influence.sort((a, b) => b[1] - a[1]);
    const total = influence[0][1] + influence[1][1] + influence[2][1] + influence[3][1];
    for (let j = 0; j < 4; j++) {
      indices[i * 4 + j] = influence[j][0];
      weights[i * 4 + j] = influence[j][1] / total;
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(points, 3));
  geometry.setAttribute('hideRest', geometry.attributes.position);
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
  return geometry;
}

export function makeStegosaurusModel(scene, footprint) {
  const root = new T.Group();
  root.name = 'Stegosaurus';
  scene.add(root);
  const torso = new T.Bone(), chest = new T.Bone(), pelvis = new T.Bone();
  torso.name = 'torso';
  chest.name = 'chest';
  pelvis.name = 'pelvis';
  chest.position.set(0, 1.14, -.55);
  pelvis.position.set(0, 1.31, .55);
  torso.add(chest, pelvis);
  const legs = [];
  for (const sign of [-1, 1]) for (const front of [true, false]) {
    const x = sign * (front ? .46 : .50), z = front ? -.69 : .76;
    const height = front ? .98 : 1.25;
    const segmentLength = (height - .16) / 2;
    const joint = front ? chest : pelvis;
    const hip = new T.Bone(), knee = new T.Bone(), ankle = new T.Bone();
    const legName = `${front ? 'front' : 'hind'}-${sign < 0 ? 'left' : 'right'}`;
    hip.name = `${legName}-hip`;
    knee.name = `${legName}-knee`;
    ankle.name = `${legName}-ankle`;
    hip.position.set(x, height, z).sub(joint.position);
    knee.position.y = ankle.position.y = -segmentLength;
    joint.add(hip);
    hip.add(knee);
    knee.add(ankle);
    for (const toe of [-1, 0, 1]) {
      addDetail(ankle, horn, v(toe * .087, -.039, -.234 + Math.abs(toe) * .022), [.039, .05, .063]);
    }
    legs.push({ front, sign, x, z, height, segmentLength, footHeight: .16, hip, knee, ankle });
  }
  const neckFrame = new T.Group(), tailFrame = new T.Group();
  neckFrame.position.copy(chest.position).negate();
  tailFrame.position.copy(pelvis.position).negate();
  chest.add(neckFrame);
  pelvis.add(tailFrame);
  const neck = makeSpineCurve(neckFrame, neckLine, t => lerp(.32, .175, t), 6);
  const tail = makeSpineCurve(tailFrame, tailLine, t => .35 * (1 - t) ** 1.18 + .026, 10);
  neck.bones.forEach((bone, index) => { bone.name = `neck-${index + 1}`; });
  tail.bones.forEach((bone, index) => { bone.name = `tail-${index + 1}`; });
  const head = new T.Bone(), jaw = new T.Bone();
  head.name = 'head';
  jaw.name = 'jaw';
  head.position.copy(neckLine.at(-1));
  head.rotation.order = 'YXZ';
  jaw.position.set(0, -.098, .08);
  neckFrame.add(head);
  head.add(jaw);
  addDetail(jaw, beak, v(0, -.062, -.246), [.139, .066, .216]);
  const eyes = [];
  for (const sign of [-1, 1]) {
    const eye = new T.Bone();
    eye.name = `eye-${sign < 0 ? 'left' : 'right'}`;
    eye.position.set(sign * .224, .104, -.088);
    eye.rotation.y = -sign * 1.2;
    head.add(eye);
    eyes.push(eye);
    addDetail(head, stripe, eye.position, [.052, .075, .096]);
    addDetail(eye, new T.Color(0xdbad59), v(0, 0, -.030), [.055, .043, .025]);
    addDetail(eye, new T.Color(0x211c14), v(-sign * .012, 0, -.049), [.020, .034, .012]);
    addDetail(eye, new T.Color(0xffe6af), v(-sign * .020, .013, -.059), [.010, .010, .005]);
    const nostril = addDetail(head, beak, v(sign * .133, -.031, -.312), [.030, .016, .009]);
    nostril.rotation.y = -sign * .92;
  }
  const bones = [torso, chest, pelvis, ...legs.flatMap(({ hip, knee, ankle }) => [hip, knee, ankle]),
    ...neck.bones, ...tail.bones, head, jaw, ...eyes];
  const geometry = buildSurface(legs, neck, tail, bones, head);
  const mesh = bindSkinnedSurface(root, torso, geometry, material, bones, 'Stegosaurus hide');
  const gait = makeDinosaurGait(root, torso, chest, pelvis, legs, footprint);
  const neckPose = neckLine.map(point => point.clone());
  const tailPose = tailLine.map(point => point.clone());
  return {
    root,
    dispose() {
      root.removeFromParent();
      mesh.geometry.dispose();
      mesh.skeleton.dispose();
    },
    pose(time, stride, walk, feed, chewing, turn = 0, look = 0, angle = 0) {
      gait(time, stride, walk, feed, turn);
      for (let i = 1; i < neckLine.length; i++) {
        const t = i / (neckLine.length - 1);
        const point = neckPose[i].copy(neckLine[i]);
        point.x += t * (Math.sin(stride - t) * .075 * walk - turn * .12 - Math.sin(angle) * look * .46);
        point.y += t * (Math.sin(time * 1.8 + t) * .027 + Math.sin(stride * 2 - t) * .044 * walk
          - feed * .32 + look * .31);
        point.z += t * (-feed * .19 + look * .24);
      }
      neck.pose(neckPose);
      head.position.copy(neckPose.at(-1));
      head.rotation.set(-feed * .27 - look * .28, turn * .15 + angle * look * .70, -.09 * turn);
      jaw.rotation.x = -chewing * (.10 + .085 * Math.sin(time * 9));
      const blink = clamp(Math.abs((time + 1.6) % 4.7 - 2.1) * 11, .13, 1);
      for (const eye of eyes) eye.scale.y = blink;
      for (let i = 1; i < tailLine.length; i++) {
        const t = i / (tailLine.length - 1);
        const sway = .26 * Math.sin(time * 1.7 - t * 1.8) + .28 * Math.sin(stride - t * 2.1) * walk;
        const yaw = t * (sway - turn * .41 + look * Math.sin(time * 5 - t) * .24);
        const length = tailLine[i].z - tailLine[0].z;
        tailPose[i].set(Math.sin(yaw) * length,
          tailLine[i].y + t * (.084 * Math.sin(time * 1.8 - t) + .09 * walk), tailLine[0].z + Math.cos(yaw) * length);
      }
      tail.pose(tailPose);
    }
  };
}

export function makeStegosaurus(scene, habitat, forage, footprint, clearHerd) {
  return makeTrackGrazer(makeStegosaurusModel(scene, footprint), habitat, forage, clearHerd, {
    colliderOffsets: [-.64, 0, .78], colliderRadius: .65, colliderHeight: 1.85,
    forageReach: [2.03, 2.52, 2.26]
  });
}
