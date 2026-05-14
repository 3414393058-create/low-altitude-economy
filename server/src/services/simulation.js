const { simulateStep } = require('./physics');

const activeSimulations = new Map();

function startSimulation(drone, mission, io) {
  const simId = mission.id;
  if (activeSimulations.has(simId)) {
    return { success: false, message: '模拟已在运行中' };
  }

  let simState = {
    phase: 'takeoff',
    elapsedTime: 0,
    totalDistance: mission.planDistance,
    flownDistance: 0,
    remainingDistance: mission.planDistance,
    currentPosition: { ...mission.origin },
    heading: 0,
    velocity: 0,
    acceleration: 0,
    batteryRemaining: 100,
    accumulatedEnergy: 0
  };

  mission.simulationState = simState;
  mission.status = 'in-progress';
  drone.status = 'in-flight';

  const dt = 1;
  const intervalId = setInterval(() => {
    try {
      const totalDistanceM = mission.planDistance * 1000;
      simState = simulateStep(drone, mission, dt);
      mission.simulationState = simState;
      mission.flightPath = mission.flightPath || [];
      mission.flightPath.push({
        ...simState.currentPosition,
        timestamp: Date.now()
      });

      const remainingFlightTime = simState.instantPower > 0
        ? (drone.batteryCapacity - simState.accumulatedEnergy) * 3600 / simState.instantPower / 3600
        : 0;

      const etaDate = new Date(Date.now() + remainingFlightTime * 3600 * 1000);

      const telemetry = {
        type: 'telemetry',
        droneId: drone.id,
        missionId: mission.id,
        timestamp: Date.now(),
        phase: simState.phase,
        position: simState.currentPosition,
        heading: simState.heading,
        velocity: Math.round(simState.velocity * 3.6 * 100) / 100,
        velocityMS: Math.round(simState.velocity * 100) / 100,
        acceleration: simState.acceleration,
        forces: simState.forces || {
          thrust: 0, drag: 0, windResistance: 0,
          gravityComponent: 0, net: 0, dragYawTorque: 0,
          effectiveAirSpeed: 0, yawRate: 0
        },
        power: {
          instantaneous: simState.instantPower || 0,
          batteryRemaining: simState.batteryRemaining,
          batteryWh: Math.round((drone.batteryCapacity - simState.accumulatedEnergy) * 100) / 100,
          remainingFlightTime: Math.round(remainingFlightTime * 100) / 100
        },
        mission: {
          progress: Math.round((simState.flownDistance / totalDistanceM) * 10000) / 100,
          flownDistance: Math.round(simState.flownDistance / 1000 * 100) / 100,
          remainingDistance: Math.round(simState.remainingDistance * 100) / 100,
          totalDistance: mission.planDistance,
          eta: etaDate.toISOString(),
          cargoWeight: mission.cargoWeight
        },
        environment: {
          ...mission.environment,
          airDensity: Math.round(
            (1.293 * (273.15 / (273.15 + mission.environment.temperature))) * 100
          ) / 100
        }
      };

      io.emit('telemetry', telemetry);

      if (simState.phase === 'completed') {
        stopSimulation(simId, drone, mission, io);
      }
    } catch (err) {
      console.error(`[Simulation] Error in ${simId}:`, err.message);
      stopSimulation(simId, drone, mission, io);
    }
  }, dt * 1000);

  activeSimulations.set(simId, {
    intervalId,
    droneId: drone.id,
    startedAt: Date.now()
  });

  return { success: true, message: '模拟已启动' };
}

function pauseSimulation(simId) {
  const sim = activeSimulations.get(simId);
  if (!sim) return { success: false, message: '模拟未在运行' };
  clearInterval(sim.intervalId);
  sim.paused = true;
  return { success: true, message: '模拟已暂停' };
}

function resumeSimulation(simId, drone, mission, io) {
  const sim = activeSimulations.get(simId);
  if (!sim) return { success: false, message: '未找到模拟' };
  if (!sim.paused) return { success: false, message: '模拟未暂停' };

  const dt = 1;
  sim.intervalId = setInterval(() => {
    try {
      const simState = simulateStep(drone, mission, dt);
      mission.simulationState = simState;
      mission.flightPath = mission.flightPath || [];
      mission.flightPath.push({
        ...simState.currentPosition,
        timestamp: Date.now()
      });

      io.emit('telemetry', {
        type: 'telemetry',
        droneId: drone.id,
        missionId: mission.id,
        timestamp: Date.now(),
        phase: simState.phase,
        position: simState.currentPosition,
        heading: simState.heading,
        velocity: Math.round(simState.velocity * 3.6 * 100) / 100,
        velocityMS: Math.round(simState.velocity * 100) / 100,
        acceleration: simState.acceleration,
        forces: simState.forces,
        power: {
          instantaneous: simState.instantPower || 0,
          batteryRemaining: simState.batteryRemaining,
          batteryWh: Math.round((drone.batteryCapacity - simState.accumulatedEnergy) * 100) / 100,
          remainingFlightTime: simState.instantPower > 0
            ? Math.round((drone.batteryCapacity - simState.accumulatedEnergy) * 3600 / simState.instantPower / 3600 * 100) / 100
            : 0
        },
        mission: {
          progress: Math.round((simState.flownDistance / (mission.planDistance * 1000)) * 10000) / 100,
          flownDistance: Math.round(simState.flownDistance / 1000 * 100) / 100,
          remainingDistance: Math.round(simState.remainingDistance * 100) / 100,
          totalDistance: mission.planDistance
        },
        environment: mission.environment
      });

      if (simState.phase === 'completed') {
        stopSimulation(simId, drone, mission, io);
      }
    } catch (err) {
      stopSimulation(simId, drone, mission, io);
    }
  }, dt * 1000);

  sim.paused = false;
  return { success: true, message: '模拟已恢复' };
}

function stopSimulation(simId, drone, mission, io) {
  const sim = activeSimulations.get(simId);
  if (sim) {
    clearInterval(sim.intervalId);
    activeSimulations.delete(simId);
  }
  if (mission) mission.status = 'completed';
  if (drone) {
    drone.status = 'idle';
    if (mission && mission.destination) {
      drone.currentPosition = { ...mission.destination };
    }
  }
  if (io) {
    io.emit('simulation:stopped', { droneId: sim?.droneId, missionId: simId });
  }
}

function resetSimulation(simId, drone, mission, io) {
  stopSimulation(simId, drone, mission, io);
  if (mission) {
    mission.status = 'pending';
    mission.simulationState = undefined;
    mission.flightPath = [];
  }
  if (drone) {
    drone.status = 'idle';
  }
  return { success: true, message: '模拟已重置' };
}

function getActiveSimulations() {
  const result = [];
  for (const [id, sim] of activeSimulations) {
    result.push({ missionId: id, droneId: sim.droneId, startedAt: sim.startedAt, paused: sim.paused || false });
  }
  return result;
}

module.exports = {
  startSimulation,
  pauseSimulation,
  resumeSimulation,
  stopSimulation,
  resetSimulation,
  getActiveSimulations,
  activeSimulations
};
