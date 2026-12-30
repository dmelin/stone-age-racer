import * as T from 'three';
import { makeDinosaurRig } from './dinosaur-rig.js';
import { dinosaurSkin } from './dinosaur-skin.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const skin = new T.Color(0x548f83);
const cream = new T.Color(0xdbc38b);
const markings = new T.Color(0x3e746f);
const hide = dinosaurSkin({ color: skin, roughness: .87 });
const patterned = dinosaurSkin({ vertexColors: true, roughness: .88 });
const ridge = dinosaurSkin({ color: 0x43786c, roughness: .9 });
const dark = new T.MeshStandardMaterial({ color: 0x2d4138, roughness: .78 });
const nails = new T.MeshStandardMaterial({ color: 0xd5c8a9, roughness: .90 });
const sclera = new T.MeshStandardMaterial({ color: 0xc5ac78, roughness: .44 });
const iris = new T.MeshStandardMaterial({ color: 0x624b32, roughness: .45 });
const pupil = new T.MeshStandardMaterial({ color: 0x181916, roughness: .30 });
const gleam = new T.MeshBasicMaterial({ color: 0xfffbde });

function piece(parent, geometry, material, position) {
  if ([hide, patterned, ridge].includes(material)) {
    geometry.setAttribute('hideRest', geometry.attributes.position.clone());
  }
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
  let bound = false;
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
    if (!bound) {
      geo.attributes.hideRest.copy(geo.attributes.position);
      bound = true;
    }
    geo.computeVertexNormals();
  };
}

function headShell(parent, material, sections, underjaw = false) {
  const edges = new T.CatmullRomCurve3(sections.map(([z, width, bottom]) => v(z, width, bottom)));
  const crowns = new T.CatmullRomCurve3(sections.map(([z, width, bottom, top]) => v(z, width, top)));
  const rings = 32, sides = 48;
  const points = [], indices = [], colors = [];
  const shade = new T.Color();
  for (let i = 0; i <= rings; i++) {
    const { x: z, y: width, z: bottom } = edges.getPoint(i / rings);
    const top = crowns.getPoint(i / rings).z;
    for (let j = 0; j < sides; j++) {
      const angle = j * Math.PI * 2 / sides;
      const sine = Math.sin(angle), cosine = Math.cos(angle);
      const y = (top + bottom) * .5 + Math.sign(sine) * Math.abs(sine) ** .79 * (top - bottom) * .5;
      const x = Math.sign(cosine) * Math.abs(cosine) ** .85 * Math.max(.001, width);
      const socket = Math.exp(-(((z + .235) / .12) ** 2 + ((y - .145) / .091) ** 2));
      points.push(x * (1 - .11 * socket), y, z);
      if (underjaw) {
        shade.copy(skin).lerp(cream, 1 - T.MathUtils.smoothstep(sine, -.8, -.07));
        colors.push(shade.r, shade.g, shade.b);
      }
      if (i < rings) {
        const a = i * sides + j, b = i * sides + (j + 1) % sides;
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  if (underjaw) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return piece(parent, geo, material, v(0, 0, 0));
}

function makeHead(parent) {
  const head = new T.Group();
  parent.add(head);
  headShell(head, hide, [
    [.33, .002, .05, .06], [.25, .22, -.11, .26], [.07, .35, -.15, .35],
    [-.18, .35, -.145, .32], [-.36, .30, -.15, .23], [-.53, .28, -.17, .14],
    [-.68, .25, -.17, .10], [-.77, .16, -.145, .048], [-.80, .002, -.061, -.056]
  ]);
  const jaw = new T.Group();
  jaw.position.set(0, -.098, .09);
  head.add(jaw);
  headShell(jaw, patterned, [
    [.07, .002, -.073, -.071], [-.07, .23, -.179, -.040],
    [-.27, .322, -.178, -.031], [-.48, .268, -.145, -.041],
    [-.67, .24, -.124, -.050], [-.81, .153, -.102, -.044], [-.87, .002, -.061, -.060]
  ], true);
  const innerMouth = new T.MeshStandardMaterial({ color: 0x4c3b35, roughness: .88 });
  headShell(jaw, innerMouth, [
    [-.03, .002, -.058, -.056], [-.17, .22, -.060, -.033],
    [-.37, .268, -.063, -.039], [-.63, .224, -.085, -.063],
    [-.82, .11, -.082, -.066], [-.85, .002, -.073, -.071]
  ]);
  const eyes = [];
  for (const sign of [-1, 1]) {
    const eye = new T.Group();
    eye.position.set(sign * .307, .164, -.225);
    eye.rotation.y = -sign * 1.15;
    eye.rotation.x = .055;
    head.add(eye);
    const eyeSurface = new T.Group();
    eye.add(eyeSurface);
    oval(eye, ridge, v(0, 0, .013), [.128, .088, .042], 24);
    oval(eyeSurface, sclera, v(0, 0, -.023), [.096, .058, .026], 24);
    oval(eyeSurface, iris, v(-sign * .018, -.002, -.044), [.058, .053, .014], 22);
    oval(eyeSurface, pupil, v(-sign * .021, -.003, -.057), [.032, .036, .008], 20);
    oval(eyeSurface, gleam, v(-sign * .028, .015, -.064), [.010, .013, .003], 12);
    const top = line(eye, [v(-.102, .004, -.021), v(-.076, .051, -.035), v(.012, .065, -.038),
      v(.072, .043, -.033), v(.104, -.002, -.020)], .019, hide);
    line(eye, [v(-.101, .001, -.023), v(-.059, -.043, -.040), v(.026, -.048, -.041),
      v(.077, -.026, -.033), v(.103, -.003, -.021)], .013, hide);
    eyes.push({ eyeSurface, top });
    const nostril = oval(head, dark, v(sign * .166, .026, -.744), [.034, .013, .008], 16);
    nostril.rotation.set(.28, -sign * .70, sign * .27);
  }
  return { head, jaw, eyes };
}
const upright = [v(0, 1.48, -.82), v(0, 2.06, -1.08), v(0, 2.71, -1.28), v(0, 3.32, -1.39), v(0, 3.68, -1.69)];
const grazing = [v(0, 1.48, -.82), v(0, 1.51, -1.19), v(0, 1.28, -1.60), v(0, .91, -1.95), v(0, .65, -2.14)];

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
      jaw.rotation.x = .015 - (.10 + Math.sin(time * 11) * .065) * chewing;
      const blink = Math.max(.11, Math.min(1, Math.abs((time + 1.13) % 4.7 - 2.10) * 10));
      for (const { eyeSurface, top } of eyes) {
        eyeSurface.scale.y = blink;
        top.position.y = -.046 * (1 - blink);
      }
      const tailLine = [
        v(0, 1.41, .83), v(.04, 1.26, 1.59), v(.13, 1.03, 2.22),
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
