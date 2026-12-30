function vehicle(mass, handling, speed) {
  return Object.freeze({ mass, handling, speed });
}

export const vehicleTypes = Object.freeze({
  standard: vehicle(5, 5, 5),
  speedster: vehicle(3, 4, 8),
  heavy: vehicle(7, 6, 2)
});

export function vehicleTopSpeed(type) {
  return 14.6 + (type.speed - 5) * .38;
}

export function vehicleInverseMass(type) {
  return 2 ** ((5 - type.mass) / 2);
}
