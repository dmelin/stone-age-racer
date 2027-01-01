import * as T from 'three';
import { roadHeightAt } from './road-bumps.js';
import { containBuggy } from './track.js';

export const blockingRockHeight = .33;
const up = new T.Vector3(0, 1, 0);
const maxRollSpeed = 5.4;

export function strikeBoulder(rock, outward, carInverseMass, closingSpeed) {
  const motion = rock.motion;
  if (!motion) return closingSpeed;
  const impulse = closingSpeed * 1.04 / (carInverseMass + motion.inverseMass);
  motion.kick(outward.x, outward.z, -impulse * motion.inverseMass);
  return impulse * carInverseMass;
}

export function makeRollingBoulders(mesh, rocks, recordTrail) {
  const active = new Set();
  const bodies = [];
  const matrix = new T.Matrix4(), rotation = new T.Quaternion(), delta = new T.Quaternion();
  const position = new T.Vector3(), travel = new T.Vector3(), axis = new T.Vector3();
  const localUp = new T.Vector3(), vertex = new T.Vector3(), worldUp = new T.Quaternion();
  const vertices = mesh.geometry.attributes.position;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;

  function support(orientation, scale) {
    localUp.copy(up).applyQuaternion(worldUp.copy(orientation).invert()).multiply(scale);
    let lowest = Infinity;
    for (let i = 0; i < vertices.count; i++) {
      vertex.fromBufferAttribute(vertices, i);
      lowest = Math.min(lowest, vertex.dot(localUp));
    }
    return -lowest;
  }

  for (const [index, rock] of rocks.entries()) {
    if (rock.height < blockingRockHeight) continue;
    const home = new T.Vector3(), orientation = new T.Quaternion(), scale = new T.Vector3();
    mesh.getMatrixAt(index, matrix);
    matrix.decompose(home, orientation, scale);
    position.copy(home);
    containBuggy(position, travel.set(0, 0, 0), rock.radius);
    const velocity = new T.Vector3();
    const body = {
      index, rock, home, orientation, scale, velocity,
      insideFence: position.distanceToSquared(home) < .001,
      inverseMass: 1 / (1.45 * (rock.radius / .46) ** 3),
      roll: orientation.clone(),
      burial: support(orientation, scale) - (home.y - roadHeightAt(home.x, home.z)),
      kick(x, z, speed) {
        velocity.x += x * speed;
        velocity.z += z * speed;
        velocity.clampLength(0, maxRollSpeed);
        active.add(body);
      }
    };
    bodies.push(body);
    rock.motion = body;
  }

  function updateInstance(body) {
    const { rock, roll, scale, burial, index } = body;
    const floor = roadHeightAt(rock.x, rock.z);
    position.set(rock.x, floor + Math.max(.07, support(roll, scale) - burial), rock.z);
    matrix.compose(position, roll, scale);
    mesh.setMatrixAt(index, matrix);
  }

  return {
    reset() {
      for (const body of bodies) {
        body.rock.x = body.home.x;
        body.rock.z = body.home.z;
        body.velocity.set(0, 0, 0);
        body.roll.copy(body.orientation);
        matrix.compose(body.home, body.orientation, body.scale);
        mesh.setMatrixAt(body.index, matrix);
      }
      active.clear();
      mesh.instanceMatrix.needsUpdate = true;
    },
    step(dt) {
      if (!active.size) return;
      for (const body of [...active]) {
        const { rock, velocity } = body;
        const speed = velocity.length();
        if (speed <= .035) {
          velocity.set(0, 0, 0);
          active.delete(body);
          continue;
        }
        position.set(rock.x, 0, rock.z).addScaledVector(velocity, dt);
        if (body.insideFence) containBuggy(position, velocity, rock.radius);
        for (const other of rocks) {
          if (other === rock || other.height < blockingRockHeight) continue;
          const reach = rock.radius + other.radius;
          const dx = position.x - other.x, dz = position.z - other.z;
          if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) continue;
          const distance = Math.hypot(dx, dz);
          if (distance < .001 || distance >= reach) continue;
          const nx = dx / distance, nz = dz / distance;
          const oldDistance = Math.hypot(rock.x - other.x, rock.z - other.z);
          const overlap = Math.min(oldDistance, reach) - distance;
          if (overlap <= 0) continue;
          position.x += nx * overlap;
          position.z += nz * overlap;
          const otherVelocity = other.motion?.velocity;
          const closing = (otherVelocity?.x ?? 0) * nx + (otherVelocity?.z ?? 0) * nz
            - velocity.x * nx - velocity.z * nz;
          if (closing <= 0) continue;
          const change = strikeBoulder(other, { x: nx, z: nz }, body.inverseMass, closing * .88);
          velocity.x += nx * change;
          velocity.z += nz * change;
        }
        travel.set(position.x - rock.x, 0, position.z - rock.z);
        const distance = travel.length();
        if (distance > 1e-5) {
          axis.crossVectors(up, travel).normalize();
          rotation.setFromAxisAngle(axis, distance / rock.radius);
          body.roll.premultiply(rotation).normalize();
          recordTrail?.(rock, position.x, position.z);
          rock.x = position.x;
          rock.z = position.z;
          updateInstance(body);
        }
        velocity.setLength(Math.max(0, velocity.length() - 2.45 * dt)).multiplyScalar(Math.exp(-.63 * dt));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
