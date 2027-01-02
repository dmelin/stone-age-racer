import { MathUtils, Vector3 } from 'three';
import { randomFrom } from './buggy.js';
import { containBuggy, halfWidth, isOnTrack, trackForward, trackLength, trackPosition } from './track.js';
import { makeReptileModels, reptileSpineRings } from './reptile-models.js';
import { makeReptileSplatter } from './reptile-splatter.js';

const routeSamples = 64;
const tau = 2 * Math.PI;
const respawnDelay = 2.7;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function makeRoute(meter, roadside, random, obstacles) {
  const origin = trackPosition(meter, 0, new Vector3());
  const forward = trackForward(meter);
  const along = 3.5 + random() * 5;
  const across = roadside ? 2 + random() * 1.75 : halfWidth + 1.5 + random() * 2.25;
  const lane = roadside ? (halfWidth + across + 1) * (random() < .5 ? -1 : 1) : 0;
  const shear = (random() - .5) * 3;
  const nearby = obstacles.filter(rock => Math.hypot(rock.x - origin.x, rock.z - origin.z)
    < Math.hypot(along + Math.abs(shear), across + Math.abs(lane)) + rock.radius + 1);
  const probe = new Vector3();
  const velocity = new Vector3();
  let cost = 0;
  let length = 0;
  const points = [];
  for (let i = 0; i <= routeSamples; i++) {
    const angle = tau * i / routeSamples;
    const side = Math.sin(angle);
    const u = Math.cos(angle) * along + side * shear;
    const v = side * across + lane;
    const x = origin.x + forward.x * u + forward.z * v;
    const z = origin.z + forward.z * u - forward.x * v;
    if (i) {
      const previous = points[i - 1];
      length += Math.hypot(x - previous.x, z - previous.z);
    }
    points.push({ x, z, distance: length });
    containBuggy(probe.set(x, 0, z), velocity, .65);
    if (probe.x !== x || probe.z !== z) cost += 2;
    for (const rock of nearby) {
      const clearance = rock.radius + .42 - Math.hypot(rock.x - x, rock.z - z);
      if (clearance > 0) cost += clearance;
    }
  }
  return { points, length, cost };
}

function sampleRoute(route, distance, target) {
  const { points, length } = route;
  const d = MathUtils.euclideanModulo(distance, length);
  let low = 0, high = routeSamples;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (points[middle].distance <= d) low = middle;
    else high = middle;
  }
  const a = points[low], b = points[high];
  const t = (d - a.distance) / (b.distance - a.distance);
  target.set(MathUtils.lerp(a.x, b.x, t), 0, MathUtils.lerp(a.z, b.z, t));
}

function segmentDistance(x, z, dx, dz) {
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq ? MathUtils.clamp((x * dx + z * dz) / lengthSq, 0, 1) : 0;
  return Math.hypot(x - dx * t, z - dz * t);
}

function readBuggy(driver) {
  const { root, velocity, airborne, bumperOffset, bumperRadius } = driver;
  const { x, z } = root.position;
  const yaw = root.rotation.y;
  const speed = Math.hypot(velocity.x, velocity.z);
  const look = Math.min(.25, 4.5 / Math.max(1, speed));
  return { driver, x, z, airborne, moving: speed > .6, bumperOffset, bumperRadius,
    fx: -Math.sin(yaw), fz: -Math.cos(yaw),
    dx: velocity.x * look, dz: velocity.z * look };
}

function findContact(reptile, cars) {
  const head = reptile.spine[0];
  let threat, closest = 2.1;
  for (const car of cars) {
    const { x, z, fx, fz, dx, dz, bumperOffset, bumperRadius } = car;
    if (Math.abs(head.x - x) > 7 || Math.abs(head.z - z) > 7) continue;
    if (!car.airborne && car.moving && distance(head, car) < bumperOffset + bumperRadius + reptile.length + .16) {
      for (const point of reptile.spine) {
        const reach = segmentDistance(point.x - x + fx * bumperOffset, point.z - z + fz * bumperOffset,
          2 * fx * bumperOffset, 2 * fz * bumperOffset);
        if (reach < bumperRadius + .085 * reptile.scale) return { hit: point, car };
      }
    }
    const reach = segmentDistance(head.x - x, head.z - z, dx, dz);
    if (reach < closest) {
      threat = car;
      closest = reach;
    }
  }
  return { threat };
}

export function makeTrackReptiles(scene, rocks) {
  // Moving obstacles vary across clients. Use static scenery to lay out the seeded routes.
  const obstacles = rocks.filter(rock => !rock.motion && rock.height > .12);
  const reptiles = [];
  const models = makeReptileModels(scene);
  const splatter = makeReptileSplatter(scene);
  const probe = new Vector3(), velocity = new Vector3(), target = new Vector3(), delta = new Vector3();
  let refuges = [];

  function place(reptile, route, at) {
    reptile.route = route;
    reptile.distance = at;
    reptile.travel = at;
    reptile.goal = null;
    reptile.impact = null;
    reptile.calm = 0;
    for (const [ring, point] of reptile.spine.entries()) {
      sampleRoute(route, at - reptile.direction * ring * reptile.gap, point);
    }
  }

  function insideFence(x, z) {
    containBuggy(probe.set(x, 0, z), velocity, .42);
    return probe.x === x && probe.z === z;
  }

  function escapeGoal(head, car, bodyLength) {
    const angle = Math.atan2(head.z - car.z, head.x - car.x);
    const nearby = obstacles.filter(rock => distance(rock, head) < 8 + rock.radius);
    let best, bestCost = Infinity;
    for (const reach of [2.4, 4.2, 6.4]) {
      for (let i = 0; i < 12; i++) {
        const turn = angle + i * tau / 12;
        const dx = reach * Math.cos(turn), dz = reach * Math.sin(turn);
        const x = head.x + dx, z = head.z + dz;
        const cost = reach - .5 * Math.hypot(x - car.x, z - car.z);
        if (cost >= bestCost || isOnTrack(x, z, bodyLength * .8) || !insideFence(x, z)) continue;
        if (segmentDistance(car.x - head.x, car.z - head.z, dx, dz) < .75) continue;
        if (nearby.some(rock => segmentDistance(rock.x - head.x, rock.z - head.z, dx, dz)
          < Math.min(distance(rock, head) - .02, rock.radius + .21))) continue;
        best = { x, z };
        bestCost = cost;
      }
    }
    if (!best) {
      const x = head.x + Math.cos(angle) * 2.4, z = head.z + Math.sin(angle) * 2.4;
      containBuggy(probe.set(x, 0, z), velocity, .42);
      best = { x: probe.x, z: probe.z };
    }
    return best;
  }

  function respawn(reptile, cars) {
    let destination, bestScore = -Infinity;
    for (const refuge of refuges) {
      const { point } = refuge;
      const carGap = cars.reduce((gap, car) => Math.min(gap, distance(car, point)), 12);
      const away = distance(reptile.impact, point);
      const score = Math.min(away, 8) * 2 + carGap - away * .22;
      if (score <= bestScore) continue;
      destination = refuge;
      bestScore = score;
    }
    if (destination) place(reptile, destination.route, destination.point.distance);
    else place(reptile, reptile.route, reptile.distance + reptile.route.length / 2);
  }

  return {
    reset(seed, dinosaurCount, time = 0) {
      const random = randomFrom(seed ^ 0x7d8f372b);
      const count = 10 * dinosaurCount;
      reptiles.length = 0;
      refuges = [];
      for (let i = 0; i < count; i++) {
        const sector = trackLength / count;
        const meter = (i + random()) * sector;
        let route;
        for (let attempt = 0; attempt < 18; attempt++) {
          const location = attempt === 0 ? meter : meter + (random() - .5) * sector * 2;
          const candidate = makeRoute(location, i % 3 === 2 && attempt < 6, random, obstacles);
          if (!route || candidate.cost < route.cost) route = candidate;
          if (!route.cost) break;
        }
        const lizard = i % 2 === 1;
        const startDistance = random() * route.length;
        const reptile = {
          lizard,
          direction: random() < .5 ? -1 : 1,
          phase: random() * tau,
          scale: .8 + random() * .42,
          speed: (lizard ? 1.05 : .72) + random() * .52,
          spine: Array.from({ length: reptileSpineRings }, () => new Vector3())
        };
        reptile.length = (lizard ? 1.15 : 1.8) * reptile.scale;
        reptile.gap = reptile.length / (reptile.spine.length - 1);
        place(reptile, route, startDistance + time * reptile.speed * reptile.direction);
        reptiles.push(reptile);
        for (let j = 0; j < routeSamples; j += 4) {
          const point = route.points[j];
          if (!isOnTrack(point.x, point.z, .72) && insideFence(point.x, point.z)
            && obstacles.every(rock => distance(point, rock) > rock.radius + .36)) refuges.push({ route, point });
        }
      }
      models.reset(reptiles);
    },
    step(dt, drivers = [], onRoadkill) {
      const cars = drivers.map(readBuggy);
      for (const reptile of reptiles) {
        if (reptile.impact) {
          reptile.impact.age += dt;
          if (reptile.impact.age >= respawnDelay) respawn(reptile, cars);
          continue;
        }
        const { spine, route, direction, gap, speed } = reptile;
        const head = spine[0];
        const { hit, car, threat } = findContact(reptile, cars);
        if (hit) {
          const heading = Math.hypot(car.dx, car.dz);
          reptile.impact = { x: hit.x, z: hit.z, age: 0,
            dx: heading ? car.dx / heading : car.fx, dz: heading ? car.dz / heading : car.fz };
          onRoadkill?.(car.driver);
          continue;
        }
        const reachedGoal = reptile.goal && distance(head, reptile.goal) < .08;
        if (threat) {
          if (!reptile.goal || reptile.goal.rejoin || reachedGoal) {
            reptile.goal = escapeGoal(head, threat, reptile.length);
          }
          reptile.calm = .8;
        } else if (reachedGoal && !reptile.goal.rejoin) {
          reptile.calm -= dt;
          if (reptile.calm <= 0) {
            const point = route.points.reduce((best, point) => distance(head, point) < distance(head, best) ? point : best);
            reptile.goal = { ...point, rejoin: true };
          }
        } else if (reachedGoal) {
          reptile.distance = reptile.goal.distance;
          reptile.goal = null;
        }
        if (reptile.goal) {
          target.set(reptile.goal.x, 0, reptile.goal.z);
        } else {
          reptile.distance += direction * speed * dt;
          sampleRoute(route, reptile.distance, target);
        }
        delta.subVectors(target, head);
        const pace = reptile.goal && !reptile.goal.rejoin ? (reptile.lizard ? 5.2 : 4.4) : speed;
        const movement = Math.min(pace * dt, delta.length());
        if (movement <= .00001) continue;
        head.add(delta.setLength(movement));
        reptile.travel += movement;
        for (let ring = 1; ring < spine.length; ring++) {
          const parent = spine[ring - 1];
          delta.subVectors(spine[ring], parent);
          if (delta.lengthSq() < 1e-8) delta.subVectors(parent, ring > 1 ? spine[ring - 2] : target);
          spine[ring].copy(parent).add(delta.setLength(gap));
        }
      }
    },
    render() {
      models.render((reptile, ring, target) => {
        const { spine, phase, travel, lizard, scale } = reptile;
        const offset = ring * reptile.gap;
        target.copy(spine[ring]);
        const before = spine[Math.max(0, ring - 1)], after = spine[Math.min(spine.length - 1, ring + 1)];
        const dx = before.x - after.x, dz = before.z - after.z;
        const sway = lizard ? .045 + .13 * (offset / scale / 1.15) ** 2 : .17;
        const wave = sway * scale * Math.sin((travel - offset * .88) * (lizard ? 12 : 7) + phase);
        const shift = wave / Math.max(.001, Math.hypot(dx, dz));
        target.x += dz * shift;
        target.z -= dx * shift;
      });
      splatter.render(reptiles);
    }
  };
}
