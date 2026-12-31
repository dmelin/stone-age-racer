import * as T from 'three';
import { coastAirborne, coastDizzy, hitLargeRocks, rideOverRocks, updateRockRecovery } from './driving.js';
import { angleDelta } from './race-presentation.js';
import { containBuggy, finishMeter, isOnTrack, trackPosition } from './track.js';

const sideSteps = [4.75, 5.85, 6.7];
const forwardSteps = [7, 10.5, 14, 17.5, 22, 27, 33];
const check = new T.Vector3(), noVelocity = new T.Vector3();
const point = new T.Vector3(), direction = new T.Vector3();

export function makeParking(rocks, drivers) {
  const states = new Map();

  function findSpace(driver) {
    const position = driver.root.position;
    const origin = position.clone().setY(0);
    const yaw = driver.root.rotation.y;
    const front = new T.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const radius = driver.bumperRadius + .32;
    const solid = rocks.filter(rock => rock.height >= .26 && (rock.x - origin.x) ** 2 + (rock.z - origin.z) ** 2 < 48 ** 2);
    const occupied = drivers.filter(other => other !== driver).flatMap(other => {
      const current = other.root.position.clone().setY(0);
      const spot = states.get(other)?.spot;
      return spot ? [current, spot] : [current];
    });
    let best = null;
    for (const forward of forwardSteps) {
      for (const side of [Math.sign(driver.line || driver.lane) || 1, -(Math.sign(driver.line || driver.lane) || 1)]) {
        for (const lane of sideSteps) {
          const spot = trackPosition(driver.distance + forward, lane * side, new T.Vector3());
          if (isOnTrack(spot.x, spot.z) || occupied.some(other => other.distanceToSquared(spot) < 3.12 ** 2)) continue;
          const tangent = trackPosition(driver.distance + forward + 1, lane * side, new T.Vector3()).sub(spot).normalize();
          const exit = new T.Vector3(tangent.z * side, 0, -tangent.x * side).multiplyScalar(.69).add(tangent).normalize();
          const span = origin.distanceTo(spot);
          if (span < 3.05 || spot.clone().sub(origin).dot(front) < 1.5) continue;
          const curve = new T.CubicBezierCurve3(origin, origin.clone().addScaledVector(front, Math.min(3.2, span * .29)),
            spot.clone().addScaledVector(exit, -Math.min(3, span * .36)), spot);
          const length = curve.getLength();
          const cost = length + (side * driver.line < -.3 ? 1.8 : 0);
          if (best && cost >= best.cost) continue;
          const clear = curve.getSpacedPoints(Math.ceil(length / .38)).every((sample, i) => {
            check.copy(sample);
            containBuggy(check, noVelocity.set(0, 0, 0), radius);
            if (check.distanceToSquared(sample) > .005) return false;
            if (solid.some(rock => (rock.x - sample.x) ** 2 + (rock.z - sample.z) ** 2 < (rock.radius + radius) ** 2)) return false;
            return i < 5 || occupied.every(other => other.distanceToSquared(sample) > 1.75 ** 2);
          });
          if (clear) best = { curve, length, cost, spot };
        }
      }
      if (best) break;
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

    step(driver, dt) {
      let state = states.get(driver);
      if (!state) {
        if (!driver.autopilot) driver.distance = finishMeter;
        state = { spot: null, route: null, meters: 0, retry: 0, waiting: 0, parked: false };
        states.set(driver, state);
      }
      if (driver.airborne) {
        updateRockRecovery(driver, dt);
        coastAirborne(driver, rocks, dt);
        state.route = state.spot = null;
        state.parked = false;
        state.retry = 0;
        return;
      }
      if (state.parked) {
        driver.velocity.set(0, 0, 0);
        rideOverRocks(driver, rocks, dt, 0, 0);
        return;
      }
      if (driver.dizzy > 0) {
        updateRockRecovery(driver, dt);
        coastDizzy(driver, rocks, dt);
        rideOverRocks(driver, rocks, dt, 0, 0);
        state.route = state.spot = null;
        return;
      }
      if (!state.route && (state.retry -= dt) <= 0) {
        state.route = findSpace(driver);
        state.spot = state.route?.spot ?? null;
        state.meters = state.waiting = 0;
        state.retry = .58;
        if (state.spot) driver.report?.('parking-spot', { x: +state.spot.x.toFixed(2), z: +state.spot.z.toFixed(2) });
      }
      if (!state.route) {
        updateRockRecovery(driver, dt);
        driver.velocity.multiplyScalar(Math.exp(-4.9 * dt));
        if (driver.velocity.lengthSq() < .025) driver.velocity.set(0, 0, 0);
        driver.root.position.addScaledVector(driver.velocity, dt);
        hitLargeRocks(driver, rocks);
        rideOverRocks(driver, rocks, dt, 0, 0);
        return;
      }

      updateRockRecovery(driver, dt);
      const { curve, length } = state.route;
      const position = driver.root.position;
      curve.getPointAt(state.meters / length, point);
      if ((point.x - position.x) ** 2 + (point.z - position.z) ** 2 > .48 ** 2) {
        state.route = state.spot = null;
        state.retry = 0;
        return;
      }

      const remaining = length - state.meters;
      curve.getTangentAt(state.meters / length, direction);
      let room = remaining;
      for (const other of drivers) {
        if (other === driver) continue;
        const x = other.root.position.x - position.x, z = other.root.position.z - position.z;
        const ahead = x * direction.x + z * direction.z;
        const across = Math.abs(x * direction.z - z * direction.x);
        if (ahead > .2 && across < driver.bumperRadius + other.bumperRadius + .24) {
          room = Math.min(room, Math.max(0, ahead - driver.bumperRadius - other.bumperRadius - .63));
        }
      }
      const target = Math.min(4.7, Math.sqrt(7.5 * room));
      const speed = T.MathUtils.damp(driver.velocity.length(), target, target < driver.velocity.length() ? 4.9 : 2.8, dt);
      const move = Math.min(room, speed * dt);
      state.meters += move;
      curve.getPointAt(Math.min(1, state.meters / length), point);
      point.y = position.y;
      driver.velocity.subVectors(point, position).multiplyScalar(1 / dt);
      position.copy(point);
      curve.getTangentAt(Math.min(1, state.meters / length), direction);
      const heading = Math.atan2(-direction.x, -direction.z);
      const turn = angleDelta(heading, driver.root.rotation.y);
      driver.root.rotation.y += turn * (1 - Math.exp(-7.3 * dt));
      for (const wheel of driver.wheels) {
        wheel.spin.rotation.x -= move / (wheel.radius * driver.scale);
        if (wheel.front) wheel.steer.rotation.y = T.MathUtils.clamp(turn, -.45, .45);
      }
      hitLargeRocks(driver, rocks);
      rideOverRocks(driver, rocks, dt, 0, 0);

      if (remaining <= .075) {
        state.parked = true;
        driver.velocity.set(0, 0, 0);
        driver.report?.('parked', { x: +position.x.toFixed(2), z: +position.z.toFixed(2) });
      } else if (room < .12) {
        state.waiting += dt;
        if (state.waiting > 1.25) {
          state.route = state.spot = null;
          state.retry = 0;
        }
      } else {
        state.waiting = 0;
      }
    }
  };
}
