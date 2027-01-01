import * as T from 'three';
import { makeCheckpointBirdModel } from './checkpoint-bird-model.js';
import { makeCheckpointFeathers } from './checkpoint-feathers.js';
import { angleDelta } from './race-presentation.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const down = v(0, -1, 0);
const up = v(0, 1, 0);
const flightSpeed = 34;
function archPerches(arches) {
  const ray = new T.Raycaster();
  const points = arches.map(({ arch, center, forward, right }) => {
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
    return best ?? center.clone().add(v(0, 5, 0));
  });
  return points.map((point, index) => {
    const { arch, forward } = arches[index];
    const outgoing = points.length > 1 ? points[(index + 1) % points.length] : point.clone().add(forward);
    const yaw = Math.atan2(point.x - outgoing.x, point.z - outgoing.z);
    const feet = [-1, 1].map(side => {
      ray.set(v(side * .103, .45, -.035).applyAxisAngle(up, yaw).add(point), down);
      const hit = ray.intersectObject(arch, false)[0];
      return hit ? T.MathUtils.clamp(hit.point.y - point.y, -.10, .055) : 0;
    });
    return { point, yaw, feet };
  });
}

export function makeCheckpointBird(scene, arches, launchDust, onTakeoff) {
  const perches = archPerches(arches);
  const root = new T.Group();
  root.name = 'Checkpoint bird';
  scene.add(root);
  const { body, head, jaw, tail, wings } = makeCheckpointBirdModel(root);
  const feathers = makeCheckpointFeathers(scene);
  const departure = new T.Vector3();
  let gate = 0, elapsed = 0, duration = 0, time = 0, heading = 0, departureYaw = 0;
  let flightSpread = 0;

  function reset(startGate = 0) {
    gate = startGate;
    elapsed = duration = time = 0;
    feathers.reset();
    root.visible = Boolean(perches[gate]);
    if (!root.visible) return;
    root.position.copy(perches[gate].point);
    root.rotation.y = perches[gate].yaw;
    pose(0);
  }

  function pose(spread, climb = 0, landing = 0) {
    flightSpread = spread;
    const flap = Math.sin(elapsed * Math.PI * 2 * 6.5);
    body.rotation.x = spread * (.27 + climb * .35 - landing * .16);
    body.position.y = spread * .09;
    tail.rotation.x = -.20 * spread + .10 * climb;
    head.rotation.y = (1 - spread) * Math.sin(time * 2.4) * .18;
    head.rotation.x = -.12 * (1 - spread) - .18 * spread + climb * .18;
    jaw.rotation.x = -climb * .42;
    for (const { wing, wrist, foot, side } of wings) {
      wrist.rotation.y = side * .08 * (1 - spread);
      wrist.rotation.z = side * (-.03 * (1 - spread) + flap * spread * .15);
      foot.rotation.x = spread * (.68 - landing * .54);
      foot.position.y = .216 + perches[gate].feet[side < 0 ? 0 : 1] * (1 - spread);
      wing.rotation.x = .49 * (1 - spread);
      wing.rotation.y = side * (-1.47 * (1 - spread) - .08 * spread);
      wing.rotation.z = side * (-.08 * (1 - spread)
        + spread * (.16 + flap * (.14 + Math.max(climb, landing) * .54)));
    }
  }

  reset();
  return {
    root,
    get flightSpread() { return flightSpread; },
    reset,
    follow(nextGate) {
      if (gate === nextGate || !perches[nextGate]) return;
      if (elapsed >= duration) {
        launchDust?.(root.position, root.rotation.y);
        onTakeoff?.(root.position);
        feathers.burst(root.position, root.rotation.y);
      }
      gate = nextGate;
      elapsed = 0;
      departure.copy(root.position);
      departureYaw = root.rotation.y;
      const target = perches[gate].point;
      duration = Math.max(.40, departure.distanceTo(target) / flightSpeed);
      heading = Math.atan2(departure.x - target.x, departure.z - target.z);
    },
    step(dt) {
      if (!root.visible) return;
      time += dt;
      feathers.step(dt);
      elapsed = Math.min(duration, elapsed + dt);
      const target = perches[gate];
      if (!duration || elapsed >= duration) {
        root.position.copy(target.point);
        root.rotation.y += angleDelta(target.yaw, root.rotation.y);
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
      const launchHeading = departureYaw + angleDelta(heading, departureYaw) * T.MathUtils.smoothstep(t, 0, .25);
      root.rotation.y = launchHeading + angleDelta(target.yaw, launchHeading) * T.MathUtils.smoothstep(t, .64, 1);
      pose(spread, climb, landing);
    }
  };
}
