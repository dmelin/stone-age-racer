import * as T from 'three';
import { canPuntCar, coastAirborne, coastDizzy, hitLargeRocks, maxRollingCurvature, puntSpeedAgainst, rideOverRocks, rollingTurn, updateRockRecovery } from './driving.js';
import { angleDelta } from './race-presentation.js';
import { containBuggy, isOnTrack, trackPosition } from './track.js';

const sideSteps = [4.75, 5.85, 6.7];
const forwardSteps = [4, 5.5, 7, 9, 10.5, 12, 14, 17.5, 22, 27, 33];
const parkingGap = .15;
const parkingRide = { allowLaunch: false };
const parkingSpeed = 4.7;
const puntCost = parkingSpeed * .75;
const check = new T.Vector3(), noVelocity = new T.Vector3();
const point = new T.Vector3(), direction = new T.Vector3();

// Match the two bumper circles used by car-to-car collisions.
function bumperCenters(position, forward, offset) {
  return [-1, 1].map(side => ({
    x: position.x + side * forward.x * offset,
    z: position.z + side * forward.z * offset
  }));
}

function carForward(driver) {
  const yaw = driver.root.rotation.y;
  return new T.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
}

function coastToStop(driver, rocks, dt) {
  updateRockRecovery(driver, dt);
  driver.velocity.multiplyScalar(Math.exp(-4.9 * dt));
  if (driver.velocity.lengthSq() < .025) driver.velocity.set(0, 0, 0);
  driver.root.position.addScaledVector(driver.velocity, dt);
  hitLargeRocks(driver, rocks);
  rideOverRocks(driver, rocks, dt, 0, 0, parkingRide);
}

export function makeParking(rocks, drivers) {
  const states = new Map();

  function findSpace(driver, allowPunts) {
    const position = driver.root.position;
    const origin = position.clone().setY(0);
    const front = carForward(driver);
    const startingBumpers = bumperCenters(origin, front, driver.bumperOffset);
    const radius = driver.bumperRadius + .32;
    const solid = rocks.filter(rock => rock.height >= .26 && (rock.x - origin.x) ** 2 + (rock.z - origin.z) ** 2 < 48 ** 2);
    const occupied = [], reserved = [];
    for (const other of drivers) {
      if (other === driver) continue;
      const clearance = driver.bumperRadius + other.bumperRadius + parkingGap;
      occupied.push(...bumperCenters(other.root.position, carForward(other), other.bumperOffset)
        .map(center => ({ ...center, clearance, driver: other })));
      const state = states.get(other);
      if (state?.route && !state.parked) {
        const { spot, exit } = state.route;
        reserved.push(...bumperCenters(spot, exit, other.bumperOffset)
          .map(center => ({ ...center, clearance })));
      }
    }
    let best = null;
    const preferredSide = Math.sign(driver.line || driver.lane) || 1;
    for (const forward of forwardSteps) {
      for (const side of [preferredSide, -preferredSide]) {
        for (const lane of sideSteps) {
          const spot = trackPosition(driver.distance + forward, lane * side, new T.Vector3());
          if (isOnTrack(spot.x, spot.z)) continue;
          const tangent = trackPosition(driver.distance + forward + 1, lane * side, new T.Vector3()).sub(spot).normalize();
          const exit = new T.Vector3(tangent.z * side, 0, -tangent.x * side).multiplyScalar(.69).add(tangent).normalize();
          const span = origin.distanceTo(spot);
          if (span < 3.05 || spot.clone().sub(origin).dot(front) < 1.5) continue;
          const spotBumpers = bumperCenters(spot, exit, driver.bumperOffset);
          if ([occupied, reserved].some(cars => spotBumpers.some(center => cars.some(other =>
            (other.x - center.x) ** 2 + (other.z - center.z) ** 2 < other.clearance ** 2)))) continue;
          const curve = new T.CubicBezierCurve3(origin, origin.clone().addScaledVector(front, Math.min(3.2, span * .29)),
            spot.clone().addScaledVector(exit, -Math.min(3, span * .36)), spot);
          const length = curve.getLength();
          const cost = length + (side * driver.line < -.3 ? .65 : 0);
          if (best && cost >= best.cost) continue;
          const divisions = Math.ceil(length / .25);
          // Leave steering room between samples, where the curve can bend more sharply.
          const maxTurn = maxRollingCurvature * .8 * length / divisions;
          let previousHeading = Math.atan2(-front.x, -front.z);
          const punted = new Set();
          const clear = curve.getSpacedPoints(divisions).every((sample, i) => {
            const heading = curve.getTangentAt(i / divisions, direction);
            const yaw = Math.atan2(-heading.x, -heading.z);
            if (Math.abs(angleDelta(yaw, previousHeading)) > maxTurn) return false;
            previousHeading = yaw;
            check.copy(sample);
            containBuggy(check, noVelocity.set(0, 0, 0), radius);
            if (check.distanceToSquared(sample) > .005) return false;
            return bumperCenters(sample, heading, driver.bumperOffset).every((center, bumper) => {
              if (solid.some(rock => (rock.x - center.x) ** 2 + (rock.z - center.z) ** 2 < (rock.radius + radius) ** 2)) return false;
              return occupied.every(other => {
                const distance = (other.x - center.x) ** 2 + (other.z - center.z) ** 2;
                if (distance >= other.clearance ** 2) return true;
                // Let a car pull away if it starts inside the clearance margin.
                const start = startingBumpers[bumper];
                if (i * length / divisions <= 1.14 && distance >= (other.x - start.x) ** 2 + (other.z - start.z) ** 2) return true;
                if (!allowPunts || !canPuntCar(driver, other.driver, heading.x, heading.z)) return false;
                punted.add(other.driver);
                return true;
              });
            });
          });
          let routeCost = cost;
          for (const other of punted) routeCost += puntCost * Math.min(1, 3.2 / puntSpeedAgainst(driver, other));
          if (clear && (!best || routeCost < best.cost)) best = { curve, length, cost: routeCost, spot, exit, punts: punted.size };
        }
      }
      if (best?.punts === 0) break;
    }
    return best;
  }

  return {
    isParked(driver) {
      return states.get(driver)?.parked === true;
    },

    reset() {
      states.clear();
    },

    step(driver, dt, { allowPunts = driver.autopilot } = {}) {
      let state = states.get(driver);
      if (!state) {
        if (!driver.autopilot) driver.distance = driver.finishMeter;
        state = { route: null, meters: 0, retry: 0, waiting: 0, parked: false };
        states.set(driver, state);
      }
      if (driver.airborne) {
        updateRockRecovery(driver, dt);
        coastAirborne(driver, rocks, dt);
        state.route = null;
        state.parked = false;
        state.retry = 0;
        return;
      }
      if (driver.dizzy > 0) {
        updateRockRecovery(driver, dt);
        coastDizzy(driver, rocks, dt);
        rideOverRocks(driver, rocks, dt, 0, 0, parkingRide);
        state.route = null;
        state.retry = 0;
        return;
      }
      if (state.parked) {
        if (driver.velocity.lengthSq() > 0) coastToStop(driver, rocks, dt);
        else rideOverRocks(driver, rocks, dt, 0, 0, parkingRide);
        return;
      }
      if (!state.route && (state.retry -= dt) <= 0) {
        state.route = findSpace(driver, allowPunts);
        state.meters = state.waiting = 0;
        state.retry = .25;
        if (state.route) {
          const { spot } = state.route;
          driver.report?.('parking-spot', { x: +spot.x.toFixed(2), z: +spot.z.toFixed(2) });
        }
      }
      if (!state.route) {
        coastToStop(driver, rocks, dt);
        return;
      }

      updateRockRecovery(driver, dt);
      const { curve, length, spot } = state.route;
      const position = driver.root.position;
      curve.getPointAt(state.meters / length, point);
      if ((point.x - position.x) ** 2 + (point.z - position.z) ** 2 > .48 ** 2) {
        state.route = null;
        state.retry = 0;
        return;
      }

      const remaining = length - state.meters;
      curve.getTangentAt(state.meters / length, direction);
      let room = remaining;
      let trafficSpeed = parkingSpeed;
      for (const other of drivers) {
        if (other === driver) continue;
        const x = other.root.position.x - position.x, z = other.root.position.z - position.z;
        const ahead = x * direction.x + z * direction.z;
        const across = Math.abs(x * direction.z - z * direction.x);
        const width = driver.bumperRadius + other.bumperRadius;
        if (ahead > .2 && across < width) {
          const bumperGap = ahead - Math.sqrt(width ** 2 - across ** 2);
          if (allowPunts && canPuntCar(driver, other, direction.x, direction.z)) {
            const forwardSpeed = Math.max(0, other.velocity.dot(direction));
            const contactSpeed = forwardSpeed + Math.min(puntSpeedAgainst(driver, other), parkingSpeed);
            const gap = Math.max(0, bumperGap - driver.bumperOffset - other.bumperOffset);
            trafficSpeed = Math.min(trafficSpeed, Math.sqrt(contactSpeed ** 2 + 7.5 * gap));
          } else {
            room = Math.min(room, Math.max(0, bumperGap - .55));
          }
        }
      }
      const target = Math.min(trafficSpeed, Math.sqrt(7.5 * room));
      const speed = T.MathUtils.damp(driver.velocity.length(), target, target < driver.velocity.length() ? 4.9 : 2.8, dt);
      const move = Math.min(room, speed * dt);
      state.meters += move;
      let travel = 0;
      if (move > 0) {
        curve.getPointAt(Math.min(1, state.meters / length), point);
        point.y = position.y;
        travel = Math.min(move, position.distanceTo(point));
        driver.velocity.subVectors(point, position).multiplyScalar(1 / dt);
        position.copy(point);
      } else {
        driver.velocity.set(0, 0, 0);
      }
      curve.getTangentAt(Math.min(1, state.meters / length), direction);
      const heading = Math.atan2(-direction.x, -direction.z);
      const turn = rollingTurn(angleDelta(heading, driver.root.rotation.y), travel);
      driver.root.rotation.y += turn;
      const steer = travel > 0 ? Math.atan(2 * driver.bumperOffset * turn / travel) : 0;
      for (const wheel of driver.wheels) {
        wheel.spin.rotation.x -= travel / (wheel.radius * driver.scale);
        if (wheel.front) wheel.steer.rotation.y = steer;
      }
      hitLargeRocks(driver, rocks);
      rideOverRocks(driver, rocks, dt, 0, 0, parkingRide);

      if (driver.dizzy === 0 && length - state.meters <= .075 && Math.hypot(position.x - spot.x, position.z - spot.z) <= .075) {
        state.parked = true;
        driver.velocity.set(0, 0, 0);
        driver.report?.('parked', { x: +position.x.toFixed(2), z: +position.z.toFixed(2) });
      } else if (room < .12) {
        state.waiting += dt;
        if (state.waiting > .7) {
          state.route = null;
          state.retry = 0;
        }
      } else {
        state.waiting = 0;
      }
    }
  };
}
