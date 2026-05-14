const AIR_DENSITY_STP = 1.293;

function getAirDensity(temperature) {
  return AIR_DENSITY_STP * (273.15 / (273.15 + temperature));
}

function horizontalDistance(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getBearing(lat1, lng1, lat2, lng2) {
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δλ = (lng2 - lng1) * Math.PI / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
}

function interpolatePosition(origin, destination, fraction) {
  return {
    lng: origin.lng + (destination.lng - origin.lng) * fraction,
    lat: origin.lat + (destination.lat - origin.lat) * fraction,
    alt: origin.alt + (destination.alt - origin.alt) * fraction
  };
}

function calculateForces(drone, totalMass, velocity, heading, phase, env) {
  const airDensity = getAirDensity(env.temperature);
  const windDirectionRad = env.windDirection * Math.PI / 180;
  const headingRad = heading * Math.PI / 180;

  const windAngleDiff = windDirectionRad - headingRad;
  const headwindComponent = env.windSpeed * Math.cos(windAngleDiff);
  const crosswindComponent = env.windSpeed * Math.sin(windAngleDiff);
  const effectiveAirSpeed = velocity + headwindComponent;

  const dragForce = 0.5 * airDensity * drone.dragCoefficient * drone.frontalArea * Math.pow(effectiveAirSpeed, 2);
  const crosswindForce = 0.5 * airDensity * drone.dragCoefficient * drone.frontalArea * 0.3 * Math.pow(crosswindComponent, 2);

  const altDiff = Math.abs(drone.currentPosition?.alt || 0);
  const climbAngle = phase === 'takeoff' ? Math.atan2(1, 10) : (phase === 'landing' ? -Math.atan2(1, 10) : 0);
  const gravityComponent = totalMass * 9.8 * Math.sin(climbAngle);

  let thrust;
  const cruiseSpeedMS = drone.cruiseSpeed / 3.6;
  if (phase === 'takeoff') {
    thrust = drone.thrustMax;
  } else if (phase === 'landing') {
    thrust = Math.max(0, dragForce + gravityComponent * 0.5);
  } else {
    thrust = dragForce + (gravityComponent > 0 ? gravityComponent : 0);
  }

  const netForce = thrust - dragForce - (gravityComponent > 0 ? gravityComponent : 0);
  const dragYawTorque = crosswindForce;

  return {
    thrust: Math.round(thrust * 100) / 100,
    drag: Math.round(dragForce * 100) / 100,
    windResistance: Math.round(crosswindForce * 100) / 100,
    gravityComponent: Math.round(gravityComponent * 100) / 100,
    net: Math.round(netForce * 100) / 100,
    dragYawTorque: Math.round(dragYawTorque * 100) / 100,
    effectiveAirSpeed: Math.round(effectiveAirSpeed * 100) / 100,
    yawRate: Math.round((crosswindForce / (totalMass * 0.1)) * 100) / 100
  };
}

function calculateAcceleration(netForce, totalMass) {
  return netForce / totalMass;
}

function calculateNewVelocity(velocity, acceleration, dt) {
  return Math.max(0, velocity + acceleration * dt);
}

function calculatePowerConsumption(drone, velocity, netForce, totalMass) {
  const efficiency = 0.7;
  const propulsionPower = Math.abs(netForce) * velocity / efficiency;
  const basePower = drone.hoverPower * 0.1 + drone.flightPower * 0.9;
  const instantaneous = basePower + Math.max(0, propulsionPower);
  return Math.round(instantaneous * 100) / 100;
}

function calculatePhase(flownDistance, totalDistance, velocity, cruiseSpeedMS) {
  const accelDistance = 100;
  const decelDistance = 100;

  if (flownDistance < accelDistance && velocity < cruiseSpeedMS * 0.95) {
    return 'takeoff';
  } else if (flownDistance > totalDistance - decelDistance) {
    return 'landing';
  } else {
    return 'cruise';
  }
}

function simulateStep(drone, mission, dt) {
  const sim = { ...mission.simulationState };
  const totalMass = drone.mass + (mission.cargoWeight || 0);
  const totalDistanceM = mission.planDistance * 1000;

  if (totalDistanceM <= 0) {
    sim.phase = 'completed';
    return sim;
  }

  const cruiseSpeedMS = drone.cruiseSpeed / 3.6;
  sim.flownDistance = sim.flownDistance || 0;
  sim.velocity = sim.velocity || 0;
  sim.heading = sim.heading || getBearing(
    mission.origin.lat, mission.origin.lng,
    mission.destination.lat, mission.destination.lng
  );

  const phase = calculatePhase(sim.flownDistance, totalDistanceM, sim.velocity, cruiseSpeedMS);

  const forces = calculateForces(drone, totalMass, sim.velocity, sim.heading, phase, mission.environment);

  sim.acceleration = Math.round(calculateAcceleration(forces.net, totalMass) * 100) / 100;
  sim.velocity = calculateNewVelocity(sim.velocity, sim.acceleration, dt);

  if (phase === 'cruise') {
    sim.velocity = Math.min(sim.velocity, cruiseSpeedMS);
  }
  if (phase === 'landing' && sim.flownDistance >= totalDistanceM) {
    sim.velocity = 0;
    sim.phase = 'completed';
  }

  const distanceStep = sim.velocity * dt;
  sim.flownDistance += distanceStep;

  if (sim.flownDistance >= totalDistanceM) {
    sim.flownDistance = totalDistanceM;
    sim.velocity = 0;
    sim.phase = 'completed';
  }

  const fraction = totalDistanceM > 0 ? Math.min(1, sim.flownDistance / totalDistanceM) : 1;
  const pos = interpolatePosition(mission.origin, mission.destination, fraction);
  sim.currentPosition = pos;
  sim.remainingDistance = Math.max(0, (totalDistanceM - sim.flownDistance) / 1000);
  sim.totalDistance = mission.planDistance;
  sim.phase = sim.phase || phase;

  const power = calculatePowerConsumption(drone, sim.velocity, forces.net, totalMass);
  const energyStep = power * dt / 3600;
  sim.accumulatedEnergy = (sim.accumulatedEnergy || 0) + energyStep;
  sim.batteryRemaining = Math.max(0, Math.round(
    ((drone.batteryCapacity - sim.accumulatedEnergy) / drone.batteryCapacity) * 10000
  ) / 100);

  sim.elapsedTime = (sim.elapsedTime || 0) + dt;
  sim.forces = forces;
  sim.instantPower = power;

  return sim;
}

module.exports = {
  getAirDensity,
  horizontalDistance,
  getBearing,
  interpolatePosition,
  calculateForces,
  calculateAcceleration,
  calculateNewVelocity,
  calculatePowerConsumption,
  calculatePhase,
  simulateStep
};
