const { calculatePlanDistance } = require('./billing');
const { validateCargoWeight, validateRange, validateBattery,
  validateSplitSum, validateMinGranularity,
  repairPercentages, roundFinite } = require('./validation');

function splitCargo({ totalWeight, origin, destination, availableDrones }) {
  if (!origin || !destination) {
    return { success: false, reason: '缺少起终点坐标' };
  }
  if (!totalWeight || totalWeight <= 0) {
    return { success: false, reason: `总重量无效: ${totalWeight}` };
  }

  const distance = calculatePlanDistance(origin, destination);

  const eligible = availableDrones.filter(d => {
    if (d.status !== 'idle') return false;
    if (d.supportsCargoSplit === false) return false;
    if (!d.maxPayload || d.maxPayload <= 0) return false;
    return true;
  });

  if (eligible.length === 0) {
    return { success: false, reason: '没有可用的飞行器参与拆分运输' };
  }

  eligible.sort((a, b) => b.maxPayload - a.maxPayload);

  const assignments = [];
  let remaining = totalWeight;

  for (const drone of eligible) {
    if (remaining <= 0.01) break;
    let assigned = Math.min(drone.maxPayload, remaining);
    assigned = roundFinite(assigned);

    if (assigned < 0.5) continue;

    const rangeCheck = validateRange(distance.equivalent, drone);
    if (!rangeCheck.valid) continue;

    const estimatedFlightHours = distance.equivalent / (drone.cruiseSpeed || 40);
    const estimatedPower = (drone.flightPower || 500) * 1.2;
    const batteryCheck = validateBattery(drone, estimatedPower, estimatedFlightHours);
    if (!batteryCheck.valid) continue;

    assignments.push({
      droneId: drone.id,
      droneName: drone.name,
      assignedWeight: assigned,
      path: { origin, destination },
      planDistance: distance.equivalent,
      estimatedFlightHours: roundFinite(estimatedFlightHours),
    });

    remaining = roundFinite(remaining - assigned);
  }

  if (assignments.length === 0) {
    return { success: false, reason: '无法找到能执行此任务的飞行器（航程/载重/电量不足）' };
  }

  if (remaining > 0.01) {
    return { success: false, reason: `航载重不足: 已分配 ${roundFinite(totalWeight - remaining)}kg, 剩余 ${remaining}kg 无法分配` };
  }

  repairPercentages(assignments, totalWeight);

  const sumCheck = validateSplitSum(assignments, totalWeight);
  if (!sumCheck.valid) {
    return { success: false, reason: sumCheck.reason };
  }

  const minWeight = Math.min(...assignments.map(a => a.assignedWeight));
  const granularityCheck = validateMinGranularity(minWeight);
  if (!granularityCheck.valid) {
    return { success: false, reason: granularityCheck.reason };
  }

  return {
    success: true,
    droneCount: assignments.length,
    totalWeight,
    assignments,
    planDistance: distance,
  };
}

module.exports = { splitCargo };
