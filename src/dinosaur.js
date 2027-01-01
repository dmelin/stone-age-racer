import { MathUtils, Vector3 } from 'three';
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
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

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
    clearPath: (from, to) => clearObstacles(from, to, staticObstacles) && clearObstacles(from, to, rollingRocks),
    clearRollingRocks: (from, to) => clearObstacles(from, to, rollingRocks)
  };
}

export function makeDinosaur(scene, habitat, forage, footprint) {
  const model = makeDinosaurModel(scene, footprint);
  const position = model.root.position;
  const colliders = [-.78, 0, .74].map(offset => ({
    offset, x: 0, z: 0, radius: .75, height: 2.15
  }));
  let node, route, target, time, hunger, feeding, feed, walk, stride, yaw;
  let retry, turn, remote, eaten;
  let field, nextCrossing, committed;

  function arrive() {
    node = route.shift();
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
    if (destination || committed) {
      target = null;
    } else if (hunger <= 0) {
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
    } else {
      target = null;
      const nearby = queue.filter(candidate => {
        const d = distance(candidate, node);
        return candidate.field === field && d >= 3 && d < 8;
      });
      destination = nearby[Math.floor(time * 17) % nearby.length];
    }
    route = [];
    while (destination && destination !== node) {
      route.unshift(destination);
      destination = previous.get(destination);
    }
    if (committed && !route.length && distance(position, node) > .001 && habitat.clearPath(position, node)) {
      route.push(node);
    }
  }

  function reset() {
    remote = null;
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
    snapshot() {
      const foodMask = forage.reduce((mask, plant, i) => mask | (Number(!plant.available()) << i), 0);
      return [position.x, position.z, yaw ?? 0, time ?? 0, stride ?? 0, walk ?? 0,
        feed ?? 0, feeding ?? 0, turn ?? 0, foodMask];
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
      const [x, z, heading, clock, phase, walking, eating, feedingTime, turning] = remote;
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
      let moving = false;
      let facing;
      if (feeding > 0) {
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
            const direction = Math.atan2(position.x - next.x, position.z - next.z);
            const aligned = MathUtils.smoothstep(Math.cos(direction - yaw), .91, .997);
            // Once on the road, clear the lane even while turning at a waypoint.
            const forward = onRoad ? Math.max(.60, aligned) : aligned;
            const amount = Math.min(1, dt * 1.13 * forward / d);
            const prospective = { x: position.x + (next.x - position.x) * amount,
              z: position.z + (next.z - position.z) * amount };
            facing = next;
            if (habitat.clearRollingRocks(position, next)
              && (committed || clearTraffic(position, prospective, drivers))) {
              position.x = prospective.x;
              position.z = prospective.z;
              position.y = roadHeightAt(position.x, position.z);
              moving = forward;
              if (amount === 1) arrive();
            } else if (committed) {
              plan(drivers);
            } else if (retry <= 0) {
              // Return to the last graph node before choosing another route.
              route = distance(position, node) > .001 ? [node] : [];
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
      let yawRate = 0;
      if (facing && distance(position, facing) > .001 &&
        (committed || drivers.every(driver => distance(position, driver.root.position) >= carClearance))) {
        const heading = Math.atan2(position.x - facing.x, position.z - facing.z);
        const error = Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw));
        const change = MathUtils.clamp(error * 3.8, -1.65, 1.65) * dt;
        yaw += change;
        yawRate = change / (1.65 * dt);
      }
      turn += (yawRate - turn) * (1 - Math.exp(-4.5 * dt));
      model.root.rotation.y = yaw;
      const activity = Math.max(Number(moving), Math.abs(yawRate) * .78);
      walk += (activity - walk) * (1 - Math.exp(-7 * dt));
      feed += (Number(feeding > 0 && feeding < 2.85) - feed) * (1 - Math.exp(-4 * dt));
      stride += walk * dt * 7.2;
      placeColliders();
    },
    render() {
      if (node) model.pose(time, stride, walk, feed, feeding > 1.1 && feeding < 2.85 ? feed : 0, turn);
    }
  };
}
