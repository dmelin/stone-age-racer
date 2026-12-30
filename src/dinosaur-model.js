import * as T from 'three';
import { makeDinosaurRig } from './dinosaur-rig.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const skin = new T.Color(0x5c9589);
const cream = new T.Color(0xdbc38b);
const markings = new T.Color(0x3e746f);
const hide = new T.MeshStandardMaterial({ color: skin, roughness: .87 });
const patterned = new T.MeshStandardMaterial({ vertexColors: true, roughness: .88 });
const belly = new T.MeshStandardMaterial({ color: cream, roughness: .85 });
const ridge = new T.MeshStandardMaterial({ color: 0x43786c, roughness: .9 });
const dark = new T.MeshStandardMaterial({ color: 0x2d4138, roughness: .78 });
const nails = new T.MeshStandardMaterial({ color: 0xd5c8a9, roughness: .90 });
const sclera = new T.MeshStandardMaterial({ color: 0xfff5dd, roughness: .44 });
const iris = new T.MeshStandardMaterial({ color: 0x624b32, roughness: .45 });
const pupil = new T.MeshStandardMaterial({ color: 0x181916, roughness: .30 });
const gleam = new T.MeshBasicMaterial({ color: 0xfffbde });

function piece(parent, geometry, material, position) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function oval(parent, material, position, size, detail = 20) {
  return piece(parent, new T.SphereGeometry(1, detail, Math.ceil(detail * .72)).scale(...size), material, position);
}

function line(parent, points, radius, paint) {
  return piece(parent, new T.TubeGeometry(new T.CatmullRomCurve3(points), 24, radius, 6, false), paint, v(0, 0, 0));
}

function taperedSkin(parent, { radius, tail }) {
  const rings = 29, slices = 22;
  const coords = new Float32Array((rings + 1) * slices * 3), colors = new Float32Array(coords.length);
  const indices = [];
  const tint = new T.Color();
  for (let i = 0; i <= rings; i++) {
    for (let j = 0; j < slices; j++) {
      const angle = j * Math.PI * 2 / slices;
      const t = i / rings;
      const underside = tail ? -Math.sin(angle) : Math.sin(angle);
      const spot = Math.pow(Math.max(0, Math.sin(t * (tail ? 62 : 34) + angle * 3.2)), 5)
        * Math.pow(Math.max(0, Math.cos(angle * 5 + t * 9.2)), 4);
      tint.copy(skin).lerp(markings, spot * .67).lerp(cream, T.MathUtils.smoothstep(underside, .50, .78));
      tint.multiplyScalar(.94 + .07 * Math.cos(angle * 2 + t * 15)).toArray(colors, (i * slices + j) * 3);
      if (i < rings) {
        const a = i * slices + j, b = i * slices + (j + 1) % slices;
        indices.push(a, b, a + slices, a + slices, b, b + slices);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(coords, 3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const mesh = piece(parent, geo, patterned, v(0, 0, 0));
  mesh.frustumCulled = false;
  const axis = v(1, 0, 0), center = new T.Vector3(), tangent = new T.Vector3(), side = new T.Vector3(), across = new T.Vector3();
  const path = new T.CatmullRomCurve3();
  return function pose(points) {
    path.points = points;
    for (let i = 0; i <= rings; i++) {
      const progress = i / rings;
      path.getPoint(progress, center);
      path.getTangent(progress, tangent);
      side.crossVectors(tangent, axis).normalize();
      across.crossVectors(side, tangent).normalize();
      const r = radius(progress);
      for (let j = 0; j < slices; j++) {
        const angle = j * Math.PI * 2 / slices;
        const x = Math.cos(angle) * r, y = Math.sin(angle) * r * .93;
        const index = (i * slices + j) * 3;
        coords[index] = center.x + across.x * x + side.x * y;
        coords[index + 1] = center.y + across.y * x + side.y * y;
        coords[index + 2] = center.z + across.z * x + side.z * y;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

function makeHead(parent) {
  const head = new T.Group();
  parent.add(head);
  oval(head, hide, v(0, .045, -.06), [.37, .39, .44], 30);
  oval(head, hide, v(0, -.055, -.38), [.40, .245, .43], 32);
  const jaw = new T.Group();
  jaw.position.set(0, -.18, -.03);
  head.add(jaw);
  oval(jaw, belly, v(0, -.013, -.28), [.385, .145, .43], 28);
  const eyes = [];
  for (const sign of [-1, 1]) {
    const eye = new T.Group();
    eye.position.set(sign * .282, .215, -.225);
    eye.rotation.y = -sign * .64;
    head.add(eye);
    oval(eye, hide, v(0, .056, .031), [.143, .105, .083]);
    oval(eye, sclera, v(0, 0, -.055), [.119, .151, .090]);
    oval(eye, iris, v(-sign * .010, -.006, -.127), [.064, .087, .035], 16);
    oval(eye, pupil, v(-sign * .008, -.003, -.156), [.041, .063, .020], 16);
    oval(eye, gleam, v(-.022, .025, -.173), [.015, .020, .008], 12);
    eyes.push(eye);
    const nostril = oval(head, dark, v(sign * .157, .067, -.727), [.038, .026, .016], 13);
    nostril.rotation.y = -sign * .36;
    line(jaw, [v(sign * .369, .12, -.155), v(sign * .371, .027, -.295), v(sign * .305, -.010, -.48), v(sign * .18, -.015, -.612)], .012, dark);
  }
  return { head, jaw, eyes };
}

const upright = [v(0, 1.48, -.82), v(0, 2.06, -1.08), v(0, 2.71, -1.28), v(0, 3.32, -1.39), v(0, 3.68, -1.69)];
const grazing = [v(0, 1.48, -.82), v(0, 1.51, -1.21), v(0, 1.24, -1.74), v(0, .78, -2.13), v(0, .52, -2.40)];

export function makeDinosaurModel(scene) {
  const root = new T.Group();
  scene.add(root);
  const rig = makeDinosaurRig(root);
  const { chestSkin, pelvisSkin } = rig;
  const neck = taperedSkin(chestSkin, { radius: t => .50 - .293 * t ** .74, tail: false });
  const tail = taperedSkin(pelvisSkin, { radius: t => .44 * (1 - t) ** 1.20 + .026, tail: true });
  for (let i = 0; i < 7; i++) {
    const z = -0.66 + i * .285;
    const y = 2.27 - .29 * (z / 1.3) ** 2;
    const plate = oval(z < 0 ? chestSkin : pelvisSkin, ridge, v(.025 * Math.sin(i), y, z), [.14, .14 - i * .009, .18 - i * .011], 13);
    plate.rotation.x = -.32;
  }
  const collarPaint = new T.MeshStandardMaterial({ color: 0x8d683f, roughness: .98 });
  const collar = piece(chestSkin, new T.TorusGeometry(.429, .034, 8, 39), collarPaint, v(0, 0, 0));
  const tag = piece(chestSkin, new T.IcosahedronGeometry(.14, 1), nails, v(0, 0, 0));
  tag.scale.set(.73, 1, .40);
  const collarPath = new T.CatmullRomCurve3();
  const collarTangent = new T.Vector3(), collarFront = new T.Vector3();
  const forwardNormal = v(0, 0, 1), across = v(1, 0, 0);
  const { head, jaw, eyes } = makeHead(chestSkin);

  return {
    root,
    pose(time, stride, walk, feed, chewing, turn = 0) {
      rig.pose(time, stride, walk, feed, turn);
      const neckPoints = upright.map((point, i) => {
        const t = i / (upright.length - 1);
        const lag = T.MathUtils.clamp((feed - t * .17) / (1 - t * .17), 0, 1);
        const bend = T.MathUtils.smoothstep(lag, 0, 1);
        const joint = point.clone().lerp(grazing[i], bend);
        joint.x += t * (Math.sin(stride - t * 1.8) * .20 * walk
          + Math.sin(time * 1.15 - t * 1.5) * .105 + turn * .37) * (1 - bend * .62);
        joint.y += t * (Math.sin(stride * 2 - t * 1.5) * .055 * walk
          + Math.sin(time * 1.8 - t) * .033 + Math.sin(time * 7.6) * chewing * .032);
        return joint;
      });
      neck(neckPoints);
      collarPath.points = neckPoints;
      collarPath.getPoint(.14, collar.position);
      collarPath.getTangent(.14, collarTangent);
      collar.quaternion.setFromUnitVectors(forwardNormal, collarTangent);
      collarFront.crossVectors(across, collarTangent).normalize();
      tag.position.copy(collar.position).addScaledVector(collarFront, -.45);
      tag.position.y -= .105;
      tag.rotation.z = Math.sin(stride - .74) * walk * .19;
      head.position.copy(neckPoints.at(-1));
      head.rotation.x = -feed * .32 - Math.sin(stride * 2 - .45) * walk * .060;
      head.rotation.y = (Math.sin(time * .82) * .13 + turn * .10) * (1 - feed);
      head.rotation.z = -Math.cos(stride - .38) * walk * .062;
      jaw.rotation.x = -.045 + Math.sin(time * 12) * .16 * chewing;
      const blink = Math.max(.11, Math.min(1, Math.abs((time + 1.13) % 4.7 - 2.10) * 10));
      for (const eye of eyes) eye.scale.y = blink;
      const tailLine = [
        v(0, 1.40, 1.09), v(.04, 1.26, 1.67), v(.13, 1.03, 2.22),
        v(.28, .94, 2.76), v(.49, 1.08, 3.19)
      ];
      for (let i = 1; i < tailLine.length; i++) {
        const t = i / (tailLine.length - 1);
        tailLine[i].x += t * (Math.sin(time * 1.7 - t * 2.1) * .24
          + Math.sin(stride - t * 2.6) * .25 * walk - turn * .50);
        tailLine[i].y += t * (Math.sin(time * 1.15 - t * 1.2) * .08
          + Math.sin(stride - t * 1.6) * .075 * walk);
      }
      tail(tailLine);
    }
  };
}
