import * as T from 'three';

const v = (x, y, z) => new T.Vector3(x, y, z);
const down = v(0, -1, 0);
const flightSpeed = 34;
const paint = color => new T.MeshStandardMaterial({ color, roughness: .88, side: T.DoubleSide });
const vermilion = paint(0xc83925);
const coral = paint(0xee6847);
const cobalt = paint(0x356aa4);
const indigo = paint(0x273b73);
const jade = paint(0x54a36f);
const gold = paint(0xe4aa43);
const cream = paint(0xffe6b8);
const pink = paint(0xcd8c80);
const amber = paint(0xc59b63);
const dark = paint(0x34281e);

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

function bill(parent, sections, color) {
  const sides = 12, points = [], indices = [];
  for (const [i, [z, y, width, height]] of sections.entries()) {
    for (let j = 0; j < sides; j++) {
      const a = j * Math.PI * 2 / sides;
      points.push(Math.cos(a) * width, y + Math.sin(a) * height, z);
      if (i < sections.length - 1) {
        const k = i * sides + j, next = i * sides + (j + 1) % sides;
        indices.push(k, k + sides, next, next, k + sides, next + sides);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, color);
  mesh.castShadow = true;
  parent.add(mesh);
}

function makeBirdModel(root) {
  const body = new T.Group();
  root.add(body);
  const feet = new T.Group();
  feet.position.set(0, .20, .04);
  body.add(feet);
  oval(body, vermilion, v(0, .38, .06), [.225, .245, .39]);
  oval(body, coral, v(0, .38, -.12), [.19, .20, .22]);
  const head = new T.Group();
  head.position.set(0, .63, -.25);
  body.add(head);
  oval(head, pink, v(0, -.05, .025), [.144, .216, .143]);
  oval(head, cream, v(0, -.165, .042), [.20, .10, .177]);
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    const x = Math.sin(angle), z = Math.cos(angle);
    feather(head, cream, v(x * .102, -.124, .042 + z * .093),
      v(x * .231, -.224 + Math.cos(angle) * .029, .042 + z * .224), .045);
  }
  bill(head, [[-.065,.025,.01,.015],[-.13,.027,.12,.083],[-.24,.037,.13,.115],
    [-.34,.009,.108,.107],[-.436,-.039,.061,.084],[-.458,-.101,.022,.051],[-.436,-.147,.003,.008]], amber);
  const jaw = new T.Group();
  jaw.position.set(0, -.056, -.096);
  head.add(jaw);
  bill(jaw, [[0,0,.01,.008],[-.063,-.021,.096,.043],[-.17,-.036,.092,.043],
    [-.277,-.049,.058,.031],[-.324,-.062,.003,.004]], amber);
  oval(jaw, dark, v(0, -.006, -.15), [.072, .023, .133]);
  for (const [i, color] of [cobalt, jade, coral].entries()) {
    feather(head, color, v(0, .109, .032), v((i - 1) * .067, .263 + i * .027, .255 + i * .035), .043);
  }
  const wings = [-1, 1].map(side => {
    oval(head, cream, v(side * .121, .045, -.074), [.024, .044, .044]);
    oval(head, gold, v(side * .14, .045, -.086), [.014, .030, .030]);
    oval(head, dark, v(side * .15, .043, -.091), [.008, .017, .017]);
    oval(head, dark, v(side * .106, .083, -.188), [.012, .012, .025]);
    oval(feet, amber, v(side * .104, -.096, -.015), [.038, .102, .042]);
    for (let i = -1; i <= 1; i++) {
      oval(feet, amber, v(side * .104 + i * .037, -.169, -.084), [.022, .027, .077]);
      oval(feet, dark, v(side * .104 + i * .037, -.179, -.149), [.018, .020, .025]);
    }
    const wing = new T.Group();
    wing.position.set(side * .153, .46, -.101);
    body.add(wing);
    oval(wing, vermilion, v(side * .21, -.018, .078), [.28, .065, .135]);
    for (let i = 8; i >= 0; i--) {
      const t = i / 8;
      const root = .65 - t * .55;
      const tip = 1.03 - t * .69;
      const sweep = .10 + .52 * Math.sin(t * Math.PI * .83);
      feather(wing, i % 3 ? cobalt : indigo, v(side * root, -.017, .065 + t * .14),
        v(side * tip, -.073, sweep), .070);
      feather(wing, i < 3 ? jade : gold, v(side * root * .90, .009, .036 + t * .12),
        v(side * (root + (tip - root) * .56), -.026, sweep * .71), .065);
      feather(wing, i % 2 ? coral : vermilion, v(side * root * .80, .024, -.015 + t * .11),
        v(side * (root + (tip - root) * .20), .006, sweep * .40 + .03), .059);
    }
    return { wing, side };
  });
  for (let i = -2; i <= 2; i++) {
    feather(body, [cobalt, coral, gold, coral, cobalt][i + 2], v(i * .043, .34, .27),
      v(i * .099, .17 + Math.abs(i) * .042, 1.03 - Math.abs(i) * .098), .061);
  }
  return { body, feet, head, jaw, wings };
}

function archPerches(arches) {
  const ray = new T.Raycaster();
  return arches.map(({ arch, center, forward, right, approach }) => {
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
    const point = best ?? center.clone().add(v(0, 5, 0));
    const incoming = approach ?? center.clone().addScaledVector(forward, -4.5);
    return { point, yaw: Math.atan2(point.x - incoming.x, point.z - incoming.z) };
  });
}

export function makeCheckpointBird(scene, arches) {
  const perches = archPerches(arches);
  const root = new T.Group();
  root.name = 'Checkpoint bird';
  scene.add(root);
  const { body, feet, head, jaw, wings } = makeBirdModel(root);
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

  function pose(spread, climb = 0, landing = 0) {
    const flap = Math.sin(elapsed * Math.PI * 2 * 6.5);
    body.rotation.x = spread * (.27 + climb * .35 - landing * .16);
    body.position.y = spread * .09;
    feet.rotation.x = spread * (.72 - landing * .55);
    head.rotation.y = (1 - spread) * Math.sin(time * 2.4) * .18;
    head.rotation.x = -.12 * (1 - spread) - .18 * spread + climb * .18;
    jaw.rotation.x = -climb * .42;
    for (const { wing, side } of wings) {
      wing.rotation.y = side * (-1.34 * (1 - spread) - .08 * spread);
      wing.rotation.z = side * (-1.06 * (1 - spread)
        + spread * (.16 + flap * (.14 + Math.max(climb, landing) * .54)));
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
      const spread = T.MathUtils.smoothstep(t, 0, .10) * (1 - T.MathUtils.smoothstep(t, .90, 1));
      const climb = T.MathUtils.smoothstep(t, 0, .06) * (1 - T.MathUtils.smoothstep(t, .13, .32));
      const landing = T.MathUtils.smoothstep(t, .72, .96);
      const travel = T.MathUtils.smootherstep(t, 0, 1);
      root.position.lerpVectors(departure, target.point, travel);
      root.position.y += Math.sin(Math.PI * t) * 3.2;
      const turn = Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y));
      root.rotation.y += turn * (1 - Math.exp(-24 * dt * T.MathUtils.smoothstep(t, 0, .23)));
      pose(spread, climb, landing);
    }
  };
}
