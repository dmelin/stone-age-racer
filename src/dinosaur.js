import { MathUtils, Vector3 } from 'three';
import { isInfield, trackLength, trackPosition } from './track.js';
import { makeDinosaurModel } from './dinosaur-model.js';

const clearance = 3.65;
const spacing = 1.4;
const carClearance = 4.35;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function makeDinoHabitat() {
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
  for (let x = Math.floor(xMin); x <= xMax; x += spacing) {
    for (let z = Math.floor(zMin); z <= zMax; z += spacing) {
      if (isInfield(x, z, clearance)) grid.set(
        [Math.round((x - Math.floor(xMin)) / spacing), Math.round((z - Math.floor(zMin)) / spacing)].join(','),
        { x, z, neighbors: [] }
      );
    }
  }
  const nodes = [...grid.values()].sort((a, b) => distance(a, start) - distance(b, start));
  for (const [key, node] of grid) {
    const [i, j] = key.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = grid.get([i + dx, j + dz].join(','));
      if (next && [.25, .5, .75].every(t => isInfield(
        node.x + (next.x - node.x) * t, node.z + (next.z - node.z) * t, clearance
      ))) node.neighbors.push(next);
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
  return { nodes, foodPositions: foods };
}

export function makeDinosaur(scene, habitat, forage) {
  const model = makeDinosaurModel(scene);
  const position = model.root.position;
  const colliders = [-.78, 0, .74].map(offset => ({
    offset, x: 0, z: 0, radius: .75, height: 2.15
  }));
  let node, route, target, time, hunger, feeding, feed, walk, stride, yaw;
  let retry, turn;

  function placeColliders() {
    for (const rock of colliders) {
      rock.x = position.x + Math.sin(yaw) * rock.offset;
      rock.z = position.z + Math.cos(yaw) * rock.offset;
    }
  }

  function clearMove(from, to, drivers) {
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
    const queue = [node];
    const previous = new Map([[node, null]]);
    for (const current of queue) {
      for (const next of current.neighbors) {
        if (previous.has(next) || !clearMove(current, next, drivers)) continue;
        previous.set(next, current);
        queue.push(next);
      }
    }
    let destination;
    let cost = Infinity;
    if (hunger <= 0) {
      for (const plant of forage) {
        if (!plant.available()) continue;
        for (const candidate of queue) {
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
        return d >= 3 && d < 8;
      });
      destination = nearby[Math.floor(time * 17) % nearby.length];
    }
    route = [];
    while (destination && destination !== node) {
      route.unshift(destination);
      destination = previous.get(destination);
    }
  }

  function reset() {
    node = habitat.nodes[0];
    model.root.visible = Boolean(node);
    if (!node) return;
    position.set(node.x, 0, node.z);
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
    step(drivers, dt) {
      if (!node) return;
      time += dt;
      hunger -= dt;
      retry -= dt;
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
        if (!route.length && !target && retry <= 0 && feed < .12) {
          plan(drivers);
          retry = .9;
        }
        const next = route[0];
        if (next) {
          const d = distance(next, position);
          if (d < .001) node = route.shift();
          else {
            const direction = Math.atan2(position.x - next.x, position.z - next.z);
            const forward = MathUtils.smoothstep(Math.cos(direction - yaw), .91, .997);
            const amount = Math.min(1, dt * 1.13 * forward / d);
            const prospective = { x: position.x + (next.x - position.x) * amount,
              z: position.z + (next.z - position.z) * amount };
            facing = next;
            if (clearMove(position, prospective, drivers)) {
              position.x = prospective.x;
              position.z = prospective.z;
              moving = forward;
              if (amount === 1) node = route.shift();
            } else if (retry <= 0) {
              // Return to the last graph node before choosing another route.
              route = distance(position, node) > .001 ? [node] : [];
              target = null;
              retry = .65;
            }
          }
        } else if (target) {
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
        drivers.every(driver => distance(position, driver.root.position) >= carClearance)) {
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
