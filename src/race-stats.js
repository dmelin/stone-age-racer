const contactInterval = .3;

export function makeRaceStats() {
  const contacts = new Map();
  let airTime = 0;
  let driftTime = 0;
  return {
    totals: {
      roadkills: 0,
      longestAirTime: 0,
      longestDrift: 0,
      dinosaurCollisions: 0,
      punts: 0,
      offroadTime: 0,
      rockCollisions: 0
    },
    finished: false,
    sample(dt, airborne, drifting, wheelsOffroad) {
      airTime = airborne ? airTime + dt : 0;
      driftTime = drifting && !airborne ? driftTime + dt : 0;
      this.totals.longestAirTime = Math.max(this.totals.longestAirTime, airTime);
      this.totals.longestDrift = Math.max(this.totals.longestDrift, driftTime);
      if (!airborne) this.totals.offroadTime += dt * wheelsOffroad / 4;
    },
    impact(stat, target, time) {
      const previous = contacts.get(target) ?? -Infinity;
      contacts.set(target, time);
      if (time - previous >= contactInterval) this.totals[stat]++;
    }
  };
}
