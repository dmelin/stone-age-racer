import { CubicBezierCurve3, MathUtils, Vector3 } from 'three';
import { crossoverMeters, isInfield, isOnTrack, trackLength, trackPosition } from './track.js';
import { makeDinosaurModel } from './dinosaur-model.js';
import { angleDelta } from './race-presentation.js';
import { roadHeightAt } from './road-bumps.js';

const clearance = 3.65;
const spacing = 1.4;
const carClearance = 4.35;
const crossingRadius = 16;
const crossingHeight = .65;
const bodyClearance = 1.65;
const walkingSpeed = 1.13;
const turningSpeed = 1.65;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const headingTo = (from, to) => Math.atan2(from.x - to.x, from.z - to.z);

function clearObstacles(from, to, obstacles) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const lengthSq = dx * dx + dz * dz;
  return obstacles.every(obstacle => {
    const ox = obstacle.x - from.x, oz = obstacle.z - from.z;
    const reach = obstacle.radius + bodyClearance;
    if (Math.abs(ox) > reach + Math.abs(dx) || Math.abs(oz) > reach + Math.abs(dz)) return true;
    const along = ox * dx + oz * dz;
    // A boulder can roll into an occupied space. Allow the dinosaur to step away.
    if (obstacle.motion && lengthSq > 0 && along <= 0) return true;
    const t = lengthSq ? MathUtils.clamp(along / lengthSq, 0, 1) : 0;
    return (ox - t * dx) ** 2 + (oz - t * dz) ** 2 >= reach ** 2;
  });
}

function archObstacles(arches) {
  return arches.flatMap(({ arch }) => {
    arch.geometry.computeBoundingBox();
    const { min, max } = arch.geometry.boundingBox;
    const pieces = Math.ceil((max.x - min.x) / 1.5);
    const width = (max.x - min.x) / pieces;
    const radius = Math.hypot(width / 2, (max.z - min.z) / 2);
    return Array.from({ length: pieces }, (_, i) => {
      const point = arch.localToWorld(new Vector3(min.x + (i + .5) * width, 0, (max.z + min.z) / 2));
      return { x: point.x, z: point.z, radius };
    });
  });
}

export function makeDinoHabitat(rocks = [], arches = []) {
  const staticObstacles = [...rocks.filter(rock => !rock.motion && rock.height >= .22), ...archObstacles(arches)];
  const rollingRocks = rocks.filter(rock => rock.motion);
  const edge = new Vector3();
  const start = trackPosition(0, 0, new Vector3());
  let xMin = Infinity, zMin = Infinity, xMax = -Infinity, zMax = -Infinity;
  for (let d = 0; d < trackLength; d += 1) {
    trackPosition(d, 0, edge);
    xMin = Math.min(xMin, edge.x);
    zMin = Math.min(zMin, edge.z);
    xMax = Math.max(xMax, edge.x);
    zMax = Math.max(zMax, edge.z);
  }
  const grid = new Map();
  const crossings = crossoverMeters.map(meter => trackPosition(meter, 0, new Vector3()));
  const nearCrossing = (x, z) => crossings.some(center => Math.hypot(x - center.x, z - center.z) < crossingRadius)
    && roadHeightAt(x, z) < crossingHeight;
  const canWalkAt = (x, z, crossing) => isInfield(x, z, clearance) || (crossing && nearCrossing(x, z));
  for (let x = Math.floor(xMin); x <= xMax; x += spacing) {
    for (let z = Math.floor(zMin); z <= zMax; z += spacing) {
      const infield = isInfield(x, z, clearance);
      const point = { x, z };
      if ((infield || nearCrossing(x, z)) && clearObstacles(point, point, staticObstacles)) grid.set(
        [Math.round((x - Math.floor(xMin)) / spacing), Math.round((z - Math.floor(zMin)) / spacing)].join(','),
        { x, z, infield, field: null, neighbors: [] }
      );
    }
  }
  const nodes = [...grid.values()].filter(node => node.infield).sort((a, b) => distance(a, start) - distance(b, start));
  for (const [key, node] of grid) {
    const [i, j] = key.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = grid.get([i + dx, j + dz].join(','));
      if (!next || !clearObstacles(node, next, staticObstacles)) continue;
      const samples = [.25, .5, .75].map(t => [
        MathUtils.lerp(node.x, next.x, t), MathUtils.lerp(node.z, next.z, t)
      ]);
      if (samples.every(([x, z]) => isInfield(x, z, clearance))) node.neighbors.push(next);
      else if (samples.every(([x, z]) => nearCrossing(x, z) || isInfield(x, z, clearance))
        && (nearCrossing(node.x, node.z) || nearCrossing(next.x, next.z))) {
        node.neighbors.push(next);
      }
    }
  }
  // Label the meadows independently so crossing routes have a destination off the road.
  let fields = 0;
  for (const origin of nodes) {
    if (origin.field !== null) continue;
    origin.field = fields++;
    const queue = [origin];
    for (const node of queue) {
      for (const next of node.neighbors) {
        if (!next.infield || next.field !== null) continue;
        next.field = origin.field;
        queue.push(next);
      }
    }
  }
  const foods = [];
  for (const node of nodes) {
    if (foods.length >= 16) break;
    const angle = foods.length * 2.4 + .7;
    const x = node.x + Math.sin(angle) * 2.55;
    const z = node.z + Math.cos(angle) * 2.55;
    if (isInfield(x, z, .65) && foods.every(food => distance(food, { x, z }) > 5)) {
      foods.push({ x, z });
    }
  }
  return {
    nodes,
    foodPositions: foods,
    canCross: crossings.length > 0 && fields > 1,
    canWalkAt,
    clearStaticPath: (from, to) => clearObstacles(from, to, staticObstacles),
    clearPath: (from, to) => clearObstacles(from, to, staticObstacles) && clearObstacles(from, to, rollingRocks),
    clearRollingRocks: (from, to) => clearObstacles(from, to, rollingRocks)
  };
}

export function makeDinosaur(scene, habitat, forage, footprint) {
  const model = makeDinosaurModel(scene, footprint);
  const position = model.root.position;
  const colliders = [-.78, 0, .74].map(offset => ({
    offset, onImpact, dinosaur: true, x: 0, z: 0, radius: .75, height: 2.15
  }));
  let node, route, leg, target, time, hunger, feeding, feed, walk, stride, yaw;
  let retry, turn, remote, eaten;
  let field, nextCrossing, committed;

  let watching, lookTime, look, lookAngle, pendingHit;

  function onImpact(driver) {
    if (remote) {
      pendingHit = true;
      return;
    }
    if (lookTime > 0) return;
    watching = driver.root.position;
    lookTime = 2.15;
    feeding = 0;
    target = null;
    hunger = Math.max(hunger, 7);
    retry = 0;
  }

  function arrive() {
    node = route.shift();
    leg = null;
    if (node.infield) committed = false;
    if (node.field === null || node.field === field) return;
    field = node.field;
    nextCrossing = time + 24;
  }

  function placeColliders() {
    for (const rock of colliders) {
      rock.x = position.x + Math.sin(yaw) * rock.offset;
      rock.z = position.z + Math.cos(yaw) * rock.offset;
    }
  }

  function clearTraffic(from, to, drivers) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq < 1e-10) return true;
    return drivers.every(driver => {
      const car = driver.root.position;
      const t = ((car.x - from.x) * dx + (car.z - from.z) * dz) / lengthSq;
      if (t <= 0) return true;
      const closest = Math.min(1, t);
      return Math.hypot(car.x - from.x - dx * closest, car.z - from.z - dz * closest) >= carClearance;
    });
  }

  function makeLeg() {
    const [next, after] = route;
    const length = distance(position, next);
    const start = new Vector3(position.x, 0, position.z);
    const end = new Vector3(next.x, 0, next.z);
    const direct = headingTo(start, end);
    const exit = direct + (after ? angleDelta(headingTo(next, after), direct) * .5
      : target ? MathUtils.clamp(angleDelta(headingTo(next, target), direct), -1.05, 1.05) : 0);
    const crossing = !next.infield || !node.infield;
    const divisions = Math.max(12, Math.ceil(length / .14));
    const controlPoint = (point, heading, reach) => point.clone().add(
      new Vector3(-Math.sin(heading) * reach, 0, -Math.cos(heading) * reach)
    );

    // Keep the entry tangent aligned with the body and lead the next corner at the exit.
    // Near a rock or meadow edge, tighten the curve before falling back to the graph edge.
    if (Math.abs(angleDelta(direct, yaw)) < Math.PI * .72) {
      for (const handle of [.44, .29, .16]) {
        const curve = new CubicBezierCurve3(start, controlPoint(start, yaw, length * handle),
          controlPoint(end, exit, -length * handle), end);
        curve.arcLengthDivisions = divisions * 2;
        const samples = curve.getPoints(divisions);
        const clear = samples.every((sample, i) => i === 0 || (
          habitat.canWalkAt(sample.x, sample.z, crossing) &&
          habitat.clearStaticPath(samples[i - 1], sample)
        ));
        if (clear) return { curve, length: curve.getLength(), traveled: 0 };
      }
    }
    return { curve: null, length, traveled: 0 };
  }

  function plan(drivers) {
    const crossingDue = habitat.canCross && time >= nextCrossing;
    const useCrossings = crossingDue || committed || node.field === null;
    const queue = [node];
    const previous = new Map([[node, null]]);
    for (const current of queue) {
      for (const next of current.neighbors) {
        const from = current === node ? position : current;
        const clearPath = current === node ? habitat.clearPath : habitat.clearRollingRocks;
        if (previous.has(next) || (!useCrossings && next.field !== field)
          || !clearPath(from, next)
          || (!committed && !clearTraffic(from, next, drivers))) continue;
        previous.set(next, current);
        queue.push(next);
      }
    }
    let destination = committed ? queue.find(candidate => candidate.field !== null)
      : crossingDue ? queue.find(candidate => candidate.field !== null && candidate.field !== field) : null;
    let cost = Infinity;
    target = null;
    if (!destination && !committed && hunger <= 0) {
      for (const plant of forage) {
        if (!plant.available()) continue;
        for (const candidate of queue) {
          if (candidate.field !== field) continue;
          const reach = distance(plant, candidate);
          if (reach < 2.77 || reach > 3.24) continue;
          if (drivers.some(driver => distance(candidate, driver.root.position) < carClearance)) continue;
          const score = distance(node, candidate) + distance(node, plant) * .5 + Math.abs(reach - 3.08) * 2;
          if (score >= cost) continue;
          destination = candidate;
          target = plant;
          cost = score;
        }
      }
    }
    if (!destination && !committed) {
      const nearby = queue.filter(candidate => {
        const d = distance(candidate, node);
        return candidate.field === field && d >= 3 && d < 8;
      });
      const ahead = nearby.filter(candidate => Math.abs(angleDelta(headingTo(position, candidate), yaw)) < 1.4);
      const choices = ahead.length ? ahead : nearby;
      destination = choices[Math.floor(time * 17) % choices.length];
    }
    route = [];
    leg = null;
    while (destination && destination !== node) {
      route.unshift(destination);
      destination = previous.get(destination);
    }
    if (committed && !route.length && distance(position, node) > .001 && habitat.clearPath(position, node)) {
      route.push(node);
    }

    // Where the meadow is open, skip the grid zigzags. Keep every crossing node
    // so the commitment and field changes still happen at the road boundaries.
    let from = position;
    for (let i = 0; i < route.length; i++) {
      if (route[i].field === field && !committed) {
        for (let j = Math.min(i + 4, route.length - 1); j > i; j--) {
          const to = route[j];
          if (route.slice(i + 1, j + 1).some(point => point.field !== field) ||
            !habitat.clearPath(from, to) || !clearTraffic(from, to, drivers)) continue;
          const samples = Math.ceil(distance(from, to) / .2);
          let clear = true;
          for (let k = 1; k < samples && clear; k++) {
            clear = habitat.canWalkAt(MathUtils.lerp(from.x, to.x, k / samples),
              MathUtils.lerp(from.z, to.z, k / samples), false);
          }
          if (!clear) continue;
          route.splice(i, j - i);
          break;
        }
      }
      from = route[i];
    }
  }

  function reset() {
    remote = watching = null;
    pendingHit = false;
    lookTime = look = lookAngle = 0;
    eaten = 0;
    node = habitat.nodes.find(candidate => habitat.clearRollingRocks(candidate, candidate));
    model.root.visible = Boolean(node);
    if (!node) return;
    position.set(node.x, 0, node.z);
    field = node.field;
    nextCrossing = 9;
    committed = false;
    time = feed = walk = stride = feeding = turn = 0;
    hunger = 4;
    retry = 1;
    yaw = -.67;
    model.root.rotation.y = yaw;
    route = [];
    leg = null;
    target = null;
    placeColliders();
    model.pose(0, 0, 0, 0, 0);
  }

  reset();
  return {
    position,
    visible: model.root.visible,
    colliders: node ? colliders : [],
    reset,
    onImpact,
    takeHitReport() {
      const hit = pendingHit;
      pendingHit = false;
      return hit;
    },
    snapshot() {
      const foodMask = forage.reduce((mask, plant, i) => mask | (Number(!plant.available()) << i), 0);
      return [position.x, position.z, yaw ?? 0, time ?? 0, stride ?? 0, walk ?? 0,
        feed ?? 0, feeding ?? 0, turn ?? 0, foodMask, look, lookAngle];
    },
    receive(state) {
      remote = state;
      const foodMask = state[9];
      forage.forEach((plant, i) => {
        const bit = 1 << i;
        if ((foodMask & bit) && !(eaten & bit)) plant.eat({ x: state[0], z: state[1] });
      });
      eaten = foodMask;
    },
    advanceRemote(dt) {
      if (!remote || !node) return;
      const [x, z, heading, clock, phase, walking, eating, feedingTime, turning, , looking, lookYaw] = remote;
      const blend = 1 - Math.exp(-20 * dt);
      position.x += (x - position.x) * blend;
      position.z += (z - position.z) * blend;
      position.y = roadHeightAt(position.x, position.z);
      yaw += angleDelta(heading, yaw) * blend;
      time += (clock - time) * blend;
      stride += (phase - stride) * blend;
      walk += (walking - walk) * blend;
      feed += (eating - feed) * blend;
      turn += (turning - turn) * blend;
      feeding = feedingTime;
      look += (looking - look) * blend;
      lookAngle = lookYaw;
      model.root.rotation.y = yaw;
      placeColliders();
    },
    step(drivers, dt) {
      if (!node) return;
      time += dt;
      hunger -= dt;
      retry -= dt;
      const onRoad = habitat.canCross && isOnTrack(position.x, position.z);
      if (onRoad) committed = true;
      let moving = 0;
      let yawRate = 0;
      let facing;
      if (lookTime > 0) {
        const elapsed = 2.15 - lookTime;
        const angle = angleDelta(Math.atan2(position.x - watching.x, position.z - watching.z), yaw);
        // Keep the same shoulder when the car passes directly behind us.
        lookAngle = elapsed === 0 ? angle : MathUtils.clamp(
          lookAngle + angleDelta(angle, lookAngle) * (1 - Math.exp(-7 * dt)), -Math.PI, Math.PI);
        lookTime = Math.max(0, lookTime - dt);
        look = MathUtils.smoothstep(elapsed, 0, .48) * MathUtils.smoothstep(lookTime, 0, .58);
        if (!lookTime) watching = null;
      } else if (feeding > 0) {
        feeding += dt;
        facing = target;
        if (feeding >= 1.65 && target.available()) target.eat(position);
        if (feeding >= 3.4) {
          feeding = 0;
          hunger = 9 + Math.sin(time) * 2;
          target = null;
          retry = 1.2;
        }
      } else {
        if (!route.length && (committed || (!target && retry <= 0 && feed < .12))) {
          plan(drivers);
          retry = .9;
        }
        const next = route[0];
        if (next) {
          const d = distance(next, position);
          if (d < .001) arrive();
          else {
            leg ??= makeLeg();
            const aligned = MathUtils.smoothstep(Math.cos(headingTo(position, next) - yaw), .97, .999);
            let travel = Math.min(leg.length - leg.traveled, dt * walkingSpeed *
              (leg.curve ? 1 : onRoad ? Math.max(.60, aligned) : aligned));
            let progress = (leg.traveled + travel) / leg.length;
            let change = 0;
            if (leg.curve) {
              // Shorten the stride through a tight bend while continuing along the arc.
              const maxChange = 2.45 * dt;
              for (let attempt = 0; attempt < 6; attempt++) {
                progress = (leg.traveled + travel) / leg.length;
                const tangent = leg.curve.getTangentAt(progress);
                change = angleDelta(Math.atan2(-tangent.x, -tangent.z), yaw);
                if (Math.abs(change) <= maxChange || attempt === 5) break;
                travel *= Math.min(.85, maxChange / Math.abs(change));
              }
            }
            const prospective = leg.curve ? leg.curve.getPointAt(progress) : {
              x: MathUtils.lerp(position.x, next.x, travel / d),
              z: MathUtils.lerp(position.z, next.z, travel / d)
            };
            if (!leg.curve) facing = next;
            if (habitat.clearRollingRocks(position, prospective)
              && (committed || clearTraffic(position, prospective, drivers))) {
              if (leg.curve && travel > 0) {
                yaw += change;
                yawRate = change / (turningSpeed * dt);
              }
              position.x = prospective.x;
              position.z = prospective.z;
              position.y = roadHeightAt(position.x, position.z);
              moving = travel / (dt * walkingSpeed);
              leg.traveled += travel;
              if (progress >= 1) arrive();
            } else if (committed) {
              plan(drivers);
            } else if (retry <= 0) {
              // Return to the last graph node before choosing another route.
              route = distance(position, node) > .001 ? [node] : [];
              leg = null;
              target = null;
              retry = .65;
            }
          }
        } else if (target && !committed) {
          facing = target;
          if (!target.available() || drivers.some(driver => distance(position, driver.root.position) < carClearance)) {
            target = null;
            retry = .6;
          } else {
            const angle = Math.atan2(position.x - target.x, position.z - target.z);
            if (Math.cos(angle - yaw) > .98) feeding = dt;
          }
        }
      }
      if (facing && distance(position, facing) > .001 &&
        (committed || drivers.every(driver => distance(position, driver.root.position) >= carClearance))) {
        const heading = Math.atan2(position.x - facing.x, position.z - facing.z);
        const error = Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw));
        const change = MathUtils.clamp(error * 3.8, -turningSpeed, turningSpeed) * dt;
        yaw += change;
        yawRate = change / (turningSpeed * dt);
      }
      yawRate = MathUtils.clamp(yawRate, -1, 1);
      turn += (yawRate - turn) * (1 - Math.exp(-4.5 * dt));
      model.root.rotation.y = yaw;
      const activity = Math.max(moving, Math.abs(yawRate) * .78);
      walk += (activity - walk) * (1 - Math.exp(-7 * dt));
      feed += (Number(feeding > 0 && feeding < 2.85) - feed) * (1 - Math.exp(-4 * dt));
      stride += walk * dt * 7.2;
      placeColliders();
    },
    render() {
      if (node) model.pose(time, stride, walk, feed, feeding > 1.1 && feeding < 2.85 ? feed : 0, turn, look, lookAngle);
    }
  };
}
