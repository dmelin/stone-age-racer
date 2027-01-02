import * as T from 'three';
import stoneQuestionUrl from './dino-stone-question.png';
import { makeSauropodRig } from './sauropod-rig.js';
import { dinosaurSkin } from './dinosaur-skin.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const skin = new T.Color(0x548f83);
const cream = new T.Color(0xdbc38b);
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
      const profile = underjaw && sine > 0 ? .43 : .79;
      const y = (top + bottom) * .5 + Math.sign(sine) * Math.abs(sine) ** profile * (top - bottom) * .5;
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

const skull = [
    [.33, .002, .05, .06], [.25, .22, -.11, .26], [.07, .35, -.15, .35],
    [-.18, .35, -.145, .32], [-.36, .30, -.15, .23], [-.53, .28, -.17, .14],
    [-.68, .25, -.17, .10], [-.77, .16, -.145, .048], [-.80, .002, -.061, -.056]
  ];

function makeHead(head) {
  const jaw = new T.Bone();
  jaw.name = 'jaw';
  jaw.position.set(0, -.074, .09);
  head.add(jaw);
  headShell(jaw, patterned, [
    [.07, .002, -.069, -.067], [-.07, .207, -.149, -.025],
    [-.27, .309, -.151, -.015], [-.48, .267, -.136, -.020],
    [-.67, .233, -.124, -.026], [-.81, .141, -.096, -.025], [-.87, .002, -.044, -.041]
  ], true);
  const innerMouth = new T.MeshStandardMaterial({ color: 0x4c3b35, roughness: .88 });
  headShell(jaw, innerMouth, [
    [-.11, .002, -.043, -.041], [-.23, .171, -.039, -.012],
    [-.43, .208, -.040, -.015], [-.63, .174, -.046, -.019],
    [-.78, .087, -.043, -.023], [-.82, .002, -.039, -.037]
  ]);
  const eyes = [];
  for (const sign of [-1, 1]) {
    const eye = new T.Group();
    eye.position.set(sign * .281, .164, -.225);
    eye.rotation.y = -sign * 1.15;
    eye.rotation.x = .055;
    head.add(eye);
    const eyeSurface = new T.Bone();
    eye.add(eyeSurface);
    oval(eye, ridge, v(0, 0, .013), [.128, .088, .042], 24);
    oval(eyeSurface, sclera, v(0, 0, -.023), [.096, .058, .026], 24);
    oval(eyeSurface, iris, v(-sign * .018, -.002, -.044), [.058, .053, .014], 22);
    oval(eyeSurface, pupil, v(-sign * .021, -.003, -.057), [.032, .036, .008], 20);
    oval(eyeSurface, gleam, v(-sign * .028, .015, -.064), [.010, .013, .003], 12);
    const top = new T.Bone();
    eye.add(top);
    line(top, [v(-.102, .004, -.021), v(-.076, .051, -.035), v(.012, .065, -.038),
      v(.072, .043, -.033), v(.104, -.002, -.020)], .019, hide);
    line(eye, [v(-.101, .001, -.023), v(-.059, -.043, -.040), v(.026, -.048, -.041),
      v(.077, -.026, -.033), v(.103, -.003, -.021)], .013, hide);
    eyes.push({ eyeSurface, top });
    const nostril = oval(head, dark, v(sign * .137, .026, -.724), [.029, .012, .006], 16);
    nostril.rotation.set(.28, -sign * .70, sign * .27);
  }
  return { head, jaw, eyes };
}
const upright = [v(0, 1.48, -.82), v(0, 2.06, -1.08), v(0, 2.71, -1.28), v(0, 3.32, -1.39), v(0, 3.68, -1.69)];
const grazing = [
  upright[0], upright[1], v(0, 1.88, -1.79), v(0, 1.03, -2.14), v(0, .86, -2.46)
];

const restingTail = [
  v(0, 1.41, .83), v(.04, 1.26, 1.59), v(.13, 1.03, 2.22),
  v(.28, .94, 2.76), v(.49, 1.08, 3.19)
];

function decorate(chestSkin, head) {
  const collarPaint = new T.MeshStandardMaterial({ color: 0x8d683f, roughness: .98 });
  const collar = new T.Bone();
  chestSkin.add(collar);
  piece(collar, new T.TorusGeometry(.429, .034, 8, 39), collarPaint, v(0, 0, 0));
  const tag = new T.Bone();
  chestSkin.add(tag);
  piece(tag, new T.IcosahedronGeometry(.14, 1), nails, v(0, 0, 0));
  tag.scale.set(.73, 1, .40);
  const collarPath = new T.CatmullRomCurve3(upright);
  const collarTangent = new T.Vector3(), collarFront = new T.Vector3();
  const forwardNormal = v(0, 0, 1), across = v(1, 0, 0);
  const { jaw, eyes } = makeHead(head);
  function placeCollar() {
    collarPath.getPoint(.14, collar.position);
    collarPath.getTangent(.14, collarTangent);
    collar.quaternion.setFromUnitVectors(forwardNormal, collarTangent);
    collarFront.crossVectors(across, collarTangent).normalize();
    tag.position.copy(collar.position).addScaledVector(collarFront, -.45);
    tag.position.y -= .105;
  }
  placeCollar();
  return { head, jaw, eyes, tag, setCollar(points) {
    collarPath.points = points;
    placeCollar();
  } };
}

let questionMap;

export function makeSauropodModel(scene, footprint, textureLoader = new T.TextureLoader()) {
  const root = new T.Group();
  root.name = 'Sauropod';
  scene.add(root);
  const rig = makeSauropodRig(root, { neckPoints: upright, tailPoints: restingTail, skull, decorate, footprint });
  const { head, jaw, eyes, tag, setCollar } = rig.animation;
  questionMap ??= textureLoader.load(stoneQuestionUrl);
  questionMap.colorSpace = T.SRGBColorSpace;
  const question = new T.Sprite(new T.SpriteMaterial({ map: questionMap, depthWrite: false, toneMapped: false }));
  question.visible = false;
  head.parent.add(question);
  head.rotation.order = 'YXZ';
  let lastTime = -1;
  let tailTurn = 0;
  return {
    root,
    dispose() {
      root.removeFromParent();
      root.traverse(object => {
        if (object.isMesh) object.geometry.dispose();
        if (object.isSkinnedMesh) object.skeleton.dispose();
      });
      question.material.dispose();
    },
    pose(time, stride, walk, feed, chewing, turn = 0, look = 0, angle = 0) {
      rig.pose(time, stride, walk, feed, turn);
      tailTurn = time < lastTime || lastTime < 0 ? turn :
        T.MathUtils.damp(tailTurn, turn, 3.8, time - lastTime);
      lastTime = time;
      const neckPoints = upright.map((point, i) => {
        const t = i / (upright.length - 1);
        const reach = T.MathUtils.smoothstep(feed, 0, .82);
        const bend = T.MathUtils.smoothstep(feed, .10 + t * .12, 1);
        const joint = point.clone();
        joint.z = T.MathUtils.lerp(point.z, grazing[i].z, reach);
        joint.y = T.MathUtils.lerp(point.y, grazing[i].y, bend);
        if (i === 0) return joint;
        joint.x += t * (Math.sin(stride - t * 1.8) * .23 * walk
          + Math.sin(time * 1.15 - t * 1.5) * .105 - turn * .48 * t) * (1 - bend * .62);
        joint.y += t * (Math.sin(stride * 2 - t * 1.5) * .055 * walk
          + Math.sin(time * 1.8 - t) * .033 + Math.sin(time * 7.6) * chewing * .032);
        if (look && i > 1) {
          const reach = [0, 0, .39, .92, 1.28][i];
          const side = Math.sin(angle * .76);
          joint.lerp(v(-side * reach, [0, 0, 2.58, 2.65, 2.29][i],
            -1.08 - Math.cos(angle * .76) * reach), look);
        }
        return joint;
      });
      rig.neck.pose(neckPoints);
      setCollar(neckPoints);
      tag.rotation.z = Math.sin(stride - .74) * walk * .19;
      head.position.copy(neckPoints.at(-1));
      head.rotation.x = -feed * .30 - Math.sin(stride * 2 - .45) * walk * .060;
      head.rotation.y = (Math.sin(time * .82) * .13 + turn * .25) * (1 - feed);
      head.rotation.z = -Math.cos(stride - .38) * walk * .062;
      head.rotation.x = T.MathUtils.lerp(head.rotation.x, -1.04, look);
      head.rotation.y = T.MathUtils.lerp(head.rotation.y, angle * .9, look);
      head.rotation.z += .19 * look;
      question.visible = look > .15;
      question.position.copy(head.position);
      question.position.y += .93 + .055 * Math.sin(time * 6);
      const questionHeight = .96 * T.MathUtils.smoothstep(look, .15, .78);
      question.scale.set(questionHeight * (185 / 256), questionHeight, 1);
      jaw.rotation.x = .020 - (.092 + Math.sin(time * 9.5) * .083) * chewing;
      const blink = Math.max(.11, Math.min(1, Math.abs((time + 1.13) % 4.7 - 2.10) * 10));
      for (const { eyeSurface, top } of eyes) {
        eyeSurface.scale.y = blink;
        top.position.y = -.046 * (1 - blink);
      }
      const tailLine = restingTail.map(point => point.clone());
      for (let i = 1; i < tailLine.length; i++) {
        const t = i / (tailLine.length - 1);
        const bend = T.MathUtils.lerp(turn, tailTurn, t);
        tailLine[i].x += t * (Math.sin(time * 1.7 - t * 2.1) * .24
          + Math.sin(stride - t * 2.6) * .34 * walk - bend * .77 * t);
        tailLine[i].y += t * (Math.sin(time * 1.15 - t * 1.2) * .08
          + Math.sin(stride - t * 1.6) * .075 * walk);
      }
      rig.tail.pose(tailLine);
    }
  };
}
