import * as T from 'three';
import { roadHeightAt } from './road-bumps.js';

// Width along the spine, from the nose through the neck to the tail tip.
const snake = {
  flatten: .66, lift: .01,
  widths: [.025, .103, .096, .075, .088, .102, .105, .097, .082, .064, .044, .025, .007],
  colors: [0x52632d, 0x9d703c, 0x647344], markings: [0x272d20, 0x4c3021, 0x34422d]
};
const lizard = {
  flatten: .63, lift: .035,
  widths: [.026, .111, .126, .088, .139, .154, .137, .10, .061, .044, .032, .021, .006],
  colors: [0x477f58, 0x62883b, 0x35776d], markings: [0x234633, 0x3e5128, 0x1d493f]
};
export const reptileSpineRings = snake.widths.length;
const rings = reptileSpineRings;
const sides = 8;
const radial = Array.from({ length: sides }, (_, i) => {
  const angle = 2 * Math.PI * i / sides;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

function makeBodyGeometry(count) {
  const geometry = new T.BufferGeometry();
  const vertices = count * rings * sides;
  for (const name of ['position', 'normal', 'color']) {
    const attribute = new T.BufferAttribute(new Float32Array(vertices * 3), 3);
    if (name !== 'color') attribute.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
  }
  const indices = [];
  for (let animal = 0; animal < count; animal++) {
    for (let ring = 0; ring < rings - 1; ring++) {
      const base = (animal * rings + ring) * sides;
      for (let side = 0; side < sides; side++) {
        const a = base + side;
        const next = base + (side + 1) % sides;
        indices.push(a, a + sides, next, next, a + sides, next + sides);
      }
    }
  }
  geometry.setIndex(indices);
  return geometry;
}

export function makeReptileModels(scene) {
  const bodies = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({
    vertexColors: true, roughness: .88
  }));
  bodies.name = 'Reptile bodies';
  const detailGeometry = new T.SphereGeometry(1, 6, 4);
  const detailMaterial = new T.MeshStandardMaterial({ roughness: .78 });
  let details;
  bodies.frustumCulled = false;
  bodies.castShadow = true;
  bodies.receiveShadow = true;
  scene.add(bodies);

  const spine = Array.from({ length: rings }, () => new T.Vector3());
  const pose = new T.Object3D();
  const up = new T.Vector3(0, 1, 0);
  const axis = new T.Vector3();
  const joint = new T.Vector3(), knee = new T.Vector3(), foot = new T.Vector3();
  const color = new T.Color(), hide = new T.Color(), marking = new T.Color();
  const eyeColor = new T.Color(0x171312);
  let animals = [];

  function limb(index, a, b, radius) {
    axis.subVectors(b, a);
    const length = axis.length();
    pose.position.copy(a).lerp(b, .5);
    pose.quaternion.setFromUnitVectors(up, axis.divideScalar(length || 1));
    pose.scale.set(radius, radius ? length * .5 + radius * .55 : 0, radius);
    pose.updateMatrix();
    details.setMatrixAt(index, pose.matrix);
  }

  return {
    reset(reptiles) {
      animals = reptiles.map((reptile, index) => {
        const model = reptile.lizard ? lizard : snake;
        return { reptile, model, palette: Math.floor(index / 2) % model.colors.length };
      });
      if (bodies.geometry.attributes.position?.count !== animals.length * rings * sides) {
        bodies.geometry.dispose();
        bodies.geometry = makeBodyGeometry(animals.length);
        details?.removeFromParent();
        details?.dispose();
        const lizards = animals.filter(({ reptile }) => reptile.lizard).length;
        details = new T.InstancedMesh(detailGeometry, detailMaterial, animals.length * 2 + lizards * 8);
        details.name = 'Reptile eyes and legs';
        details.frustumCulled = false;
        details.castShadow = true;
        details.instanceMatrix.setUsage(T.DynamicDrawUsage);
        scene.add(details);
      }
      const colors = bodies.geometry.attributes.color;
      let dot = 0;
      for (const [index, { reptile, model, palette }] of animals.entries()) {
        hide.set(model.colors[palette]);
        marking.set(model.markings[palette]);
        for (let ring = 0; ring < rings; ring++) {
          for (const [side, radialPoint] of radial.entries()) {
            const band = reptile.lizard ? (ring + side) % 4 === 0 : ring % 3 === 1;
            color.copy(band ? marking : hide).multiplyScalar(radialPoint.y < -.4 ? 1.3 : 1);
            colors.setXYZ((index * rings + ring) * sides + side, color.r, color.g, color.b);
          }
        }
        details.setColorAt(dot++, eyeColor);
        details.setColorAt(dot++, eyeColor);
        if (reptile.lizard) {
          for (let leg = 0; leg < 8; leg++) details.setColorAt(dot++, leg % 2 ? marking : hide);
        }
      }
      colors.needsUpdate = true;
      if (details.instanceColor) details.instanceColor.needsUpdate = true;
    },
    render(sample) {
      if (!animals.length) return;
      const { position, normal } = bodies.geometry.attributes;
      let dot = 0;
      for (const [index, { reptile, model }] of animals.entries()) {
        const { scale, travel, impact } = reptile;
        const squash = impact ? T.MathUtils.smoothstep(impact.age, 0, .085) : 0;
        const visibleScale = impact ? 1 - T.MathUtils.smoothstep(impact.age, .25, .48) : 1;
        const flatten = model.flatten * (1 - .9 * squash);
        const width = scale * visibleScale * (1 + .6 * squash);
        for (let ring = 0; ring < rings; ring++) {
          const point = spine[ring];
          sample(reptile, ring, point);
          const lift = model.lift * Math.max(0, 1 - ring / 8);
          point.y = roadHeightAt(point.x, point.z) + .014
            + width * (lift * (1 - squash) + model.widths[ring] * flatten);
        }
        for (let ring = 0; ring < rings; ring++) {
          const point = spine[ring];
          const front = spine[Math.max(0, ring - 1)], rear = spine[Math.min(rings - 1, ring + 1)];
          const dx = front.x - rear.x, dz = front.z - rear.z;
          const length = Math.max(.001, Math.hypot(dx, dz));
          const fx = dx / length, fz = dz / length;
          const radius = width * model.widths[ring];
          for (const [side, { x, y }] of radial.entries()) {
            const vertex = (index * rings + ring) * sides + side;
            position.setXYZ(vertex, point.x + fz * x * radius,
              point.y + y * radius * flatten, point.z - fx * x * radius);
            const normalLength = Math.hypot(x, y / flatten);
            normal.setXYZ(vertex, fz * x / normalLength, y / flatten / normalLength, -fx * x / normalLength);
          }
          if (ring === 1) {
            for (const side of [-1, 1]) {
              pose.position.set(point.x + fz * radius * .79 * side, point.y + radius * .39,
                point.z - fx * radius * .79 * side);
              pose.quaternion.identity();
              pose.scale.setScalar(.024 * width * (1 - squash));
              pose.updateMatrix();
              details.setMatrixAt(dot++, pose.matrix);
            }
          }
          if (reptile.lizard && (ring === 3 || ring === 6)) {
            for (const side of [-1, 1]) {
              const stride = travel * 18 + reptile.phase
                + (side === 1 ? Math.PI : 0) + (ring === 6 ? Math.PI : 0);
              const limbScale = width * (1 - squash);
              const reach = Math.cos(stride) * .112 * limbScale;
              joint.set(point.x + fz * radius * .72 * side, point.y, point.z - fx * radius * .72 * side);
              const spread = limbScale * side;
              const bend = (ring === 3 ? -.055 : .075) * limbScale;
              knee.set(point.x + fz * .19 * spread + fx * bend, point.y - .012 * limbScale,
                point.z - fx * .19 * spread + fz * bend);
              foot.set(point.x + fz * .27 * spread + fx * reach, 0,
                point.z - fx * .27 * spread + fz * reach);
              foot.y = roadHeightAt(foot.x, foot.z) + (.025 + .049 * Math.max(0, Math.sin(stride))) * limbScale;
              limb(dot++, joint, knee, .043 * limbScale);
              limb(dot++, knee, foot, .029 * limbScale);
            }
          }
        }
      }
      position.needsUpdate = normal.needsUpdate = details.instanceMatrix.needsUpdate = true;
    }
  };
}
