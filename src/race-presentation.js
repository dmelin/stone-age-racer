import * as T from 'three';

export function angleDelta(target, current) {
  return T.MathUtils.euclideanModulo(target - current + Math.PI, 2 * Math.PI) - Math.PI;
}

export function makeRacePresentation(drivers) {
  const makePose = driver => ({
    driver,
    previous: new T.Vector3(),
    physical: new T.Vector3(),
    previousYaw: 0,
    physicalYaw: 0
  });
  const poses = drivers.map(makePose);
  return {
    add(driver) { poses.push(makePose(driver)); },
    capture() {
      for (const pose of poses) {
        const { root, contactOffset } = pose.driver;
        pose.previous.copy(root.position).add(contactOffset);
        pose.previousYaw = root.rotation.y;
      }
    },

    apply(alpha) {
      for (const pose of poses) {
        const { root, contactOffset } = pose.driver;
        pose.physical.copy(root.position);
        pose.physicalYaw = root.rotation.y;
        root.position.add(contactOffset).lerp(pose.previous, 1 - alpha);
        root.rotation.y = pose.previousYaw + angleDelta(pose.physicalYaw, pose.previousYaw) * alpha;
      }
    },

    restore() {
      for (const pose of poses) {
        pose.driver.root.position.copy(pose.physical);
        pose.driver.root.rotation.y = pose.physicalYaw;
      }
    }
  };
}
