import * as T from 'three';

const v = (x, y, z) => new T.Vector3(x, y, z);
const down = v(0, -1, 0);
const flightSpeed = 34;
const bodyPaint = new T.MeshStandardMaterial({ color: 0x216d72, roughness: .88 });
const flame = new T.MeshStandardMaterial({ color: 0xe75b37, roughness: .90, side: T.DoubleSide });
const tips = new T.MeshStandardMaterial({ color: 0x293853, roughness: .93, side: T.DoubleSide });
const pale = new T.MeshStandardMaterial({ color: 0xffe6a3, roughness: .84, side: T.DoubleSide });
const dark = new T.MeshStandardMaterial({ color: 0x202929, roughness: .65 });

function oval(parent, color, position, size) {
  const mesh = new T.Mesh(new T.SphereGeometry(1, 12, 8).scale(...size), color);
  mesh.position.copy(position);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function feather(parent, paint, base, tip, breadth) {
  const shaft = tip.clone().sub(base);
  const side = v(-shaft.z, 0, shaft.x).normalize().multiplyScalar(breadth);
  const left = base.clone().addScaledVector(shaft, .42).add(side);
  const right = base.clone().addScaledVector(shaft, .53).sub(side);
  const ridge = base.clone().addScaledVector(shaft, .43);
  ridge.y += breadth * .20;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(
    [base, left, tip, right, ridge].flatMap(point => point.toArray()), 3));
  geometry.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, paint);
  mesh.castShadow = true;
  parent.add(mesh);
}

function makeBirdModel(root) {
  const body = new T.Group();
  root.add(body);
  oval(body, bodyPaint, v(0, .35, 0), [.19, .23, .36]);
  oval(body, pale, v(0, .32, -.18), [.148, .173, .235]);
  const head = oval(body, bodyPaint, v(0, .54, -.28), [.152, .155, .177]);
  oval(head, flame, v(0, .094, .033), [.10, .088, .135]);
  const beak = new T.Mesh(new T.ConeGeometry(.076, .235, 7), pale);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, .51, -.51);
  body.add(beak);
  const wings = [-1, 1].map(side => {
    oval(head, dark, v(side * .128, .022, -.081), [.033, .035, .031]);
    oval(body, dark, v(side * .10, .066, -.018), [.038, .072, .077]);
    const wing = new T.Group();
    wing.position.set(side * .115, .40, -.105);
    body.add(wing);
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      feather(wing, i < 2 ? tips : flame,
        v(side * (.30 - t * .24), -.014 * t, -.06 + t * .20),
        v(side * (.97 - t * .63), -.11 * (1 - t), .19 + Math.sin(t * Math.PI) * .32),
        .091 - t * .017);
    }
    feather(wing, pale, v(side * .02, .014, -.044), v(side * .92, -.065, .116), .092);
    return { wing, side };
  });
  for (let i = -1; i <= 1; i++) {
    feather(body, i === 0 ? flame : tips, v(i * .05, .32, .19),
      v(i * .135, .30, .67 + (1 - Math.abs(i)) * .16), .065);
  }
  return { body, head, wings };
}

function archPerches(arches) {
  const ray = new T.Raycaster();
  return arches.map(({ arch, center, forward, right }) => {
    arch.updateWorldMatrix(true, false);
    let best;
    for (const across of [-.65, 0, .65]) {
      for (const along of [-.35, 0, .35]) {
        const origin = center.clone().addScaledVector(right, across).addScaledVector(forward, along);
        origin.y += 12;
        ray.set(origin, down);
        const hit = ray.intersectObject(arch, false)[0];
        if (hit && (!best || hit.point.y > best.y)) best = hit.point;
      }
    }
    return { point: best ?? center.clone().add(v(0, 5, 0)), yaw: Math.atan2(-forward.x, -forward.z) };
  });
}

export function makeCheckpointBird(scene, arches) {
  const perches = archPerches(arches);
  const root = new T.Group();
  root.name = 'Checkpoint bird';
  scene.add(root);
  const { body, head, wings } = makeBirdModel(root);
  const departure = new T.Vector3();
  let gate = 0, elapsed = 0, duration = 0, time = 0, heading = 0;

  function reset() {
    gate = elapsed = duration = time = 0;
    root.visible = perches.length > 0;
    if (!root.visible) return;
    root.position.copy(perches[0].point);
    root.rotation.y = perches[0].yaw;
    pose(0);
  }

  function pose(spread) {
    const flap = Math.sin(time * Math.PI * 2 * 6.5);
    body.rotation.x = spread * (.13 + flap * .045);
    body.position.y = spread * .12;
    head.rotation.y = (1 - spread) * Math.sin(time * 2.4) * .30;
    for (const { wing, side } of wings) {
      wing.rotation.y = side * (-1.13 * (1 - spread) - .09 * spread);
      wing.rotation.z = side * (-.68 * (1 - spread) + flap * spread * .54);
    }
  }

  reset();
  return {
    reset,
    follow(nextGate) {
      if (gate === nextGate || !perches[nextGate]) return;
      gate = nextGate;
      elapsed = 0;
      departure.copy(root.position);
      const target = perches[gate].point;
      duration = Math.max(.40, departure.distanceTo(target) / flightSpeed);
      heading = Math.atan2(departure.x - target.x, departure.z - target.z);
    },
    step(dt) {
      if (!root.visible) return;
      time += dt;
      elapsed = Math.min(duration, elapsed + dt);
      const target = perches[gate];
      if (!duration || elapsed >= duration) {
        root.position.copy(target.point);
        const turn = Math.atan2(Math.sin(target.yaw - root.rotation.y), Math.cos(target.yaw - root.rotation.y));
        root.rotation.y += turn * (1 - Math.exp(-10 * dt));
        pose(0);
        return;
      }
      const t = elapsed / duration;
      const spread = T.MathUtils.smoothstep(t, 0, .12) * (1 - T.MathUtils.smoothstep(t, .88, 1));
      const travel = .90 * t + .10 * T.MathUtils.smoothstep(t, 0, 1);
      root.position.lerpVectors(departure, target.point, travel);
      root.position.y += Math.sin(Math.PI * t) * 2.9;
      const turn = Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y));
      root.rotation.y += turn * (1 - Math.exp(-24 * dt));
      pose(spread);
    }
  };
}
