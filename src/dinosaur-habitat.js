import { MathUtils, Vector3 } from 'three';
import { crossoverMeters, isInfield, trackLength, trackPosition } from './track.js';
import { roadHeightAt } from './road-bumps.js';

const clearance = 3.65;
const spacing = 1.4;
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

export function makeDinosaurHabitat(rocks = [], arches = []) {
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
