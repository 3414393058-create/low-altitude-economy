const EPSILON = 1e-9;

function isFiniteNumber(v) {
  return typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v);
}

function roundFinite(v) {
  return Math.round(v * 100) / 100;
}

function validateNumeric(value, { min, max, allowZero = false, label }) {
  if (!isFiniteNumber(value)) {
    return { valid: false, reason: `${label} 不是有效数值: ${value}` };
  }
  if (value < min || value > max) {
    return { valid: false, reason: `${label}=${value} 超出范围 [${min}, ${max}]` };
  }
  if (!allowZero && Math.abs(value) < EPSILON) {
    return { valid: false, reason: `${label} 不能为零` };
  }
  return { valid: true, value: roundFinite(value) };
}

const PARAM_BOUNDS = {
  cargoWeight:     { min: 0.01, max: 100000, label: '货物重量' },
  totalWeight:     { min: 0.01, max: 100000, label: '总重量' },
  lat:             { min: -90, max: 90, label: '纬度' },
  lng:             { min: -180, max: 180, label: '经度' },
  alt:             { min: 0, max: 10000, label: '高度' },
  requiredTime:    { min: 0.01, max: 720, label: '期望时间' },
  temperature:     { min: -60, max: 70, label: '温度' },
  windSpeed:       { min: 0, max: 50, label: '风速' },
  humidity:        { min: 0, max: 100, label: '湿度' },
  batteryCapacity: { min: 1, max: 100000, label: '电池容量' },
  maxPayload:      { min: 0.1, max: 100000, label: '最大载重' },
  maxRange:        { min: 0.1, max: 50000, label: '最大航程' },
  cruiseSpeed:     { min: 1, max: 500, label: '巡航速度' },
  hoverPower:      { min: 1, max: 100000, label: '悬停功耗' },
  flightPower:     { min: 1, max: 100000, label: '飞行功耗' },
  mass:            { min: 0.1, max: 100000, label: '自重' },
  frontalArea:     { min: 0.01, max: 100, label: '迎风面积' },
  dragCoefficient: { min: 0.01, max: 2, label: '阻力系数' },
  thrustMax:       { min: 0.1, max: 100000, label: '最大推力' },
  windResistance:  { min: 0.1, max: 100, label: '抗风等级' },
};

function validateParam(paramName, value) {
  const bounds = PARAM_BOUNDS[paramName];
  if (!bounds) return { valid: false, reason: `未知参数: ${paramName}` };
  return validateNumeric(value, bounds);
}

function validatePosition(pos, label = '位置') {
  for (const key of ['lng', 'lat']) {
    const r = validateParam(key, pos[key]);
    if (!r.valid) return { valid: false, reason: `${label}.${key}: ${r.reason}` };
  }
  if (pos.alt !== undefined) {
    const r = validateParam('alt', pos.alt);
    if (!r.valid) return { valid: false, reason: `${label}.alt: ${r.reason}` };
  }
  return { valid: true };
}

function validateDrone(drone) {
  const requiredFields = ['id', 'maxPayload', 'maxRange', 'cruiseSpeed',
    'batteryCapacity', 'hoverPower', 'flightPower', 'mass', 'frontalArea',
    'dragCoefficient', 'thrustMax', 'windResistance', 'currentPosition', 'tempRange'];
  for (const f of requiredFields) {
    if (drone[f] === undefined || drone[f] === null) {
      return { valid: false, reason: `飞行器缺少字段: ${f}` };
    }
  }

  for (const f of ['maxPayload', 'maxRange', 'cruiseSpeed', 'batteryCapacity',
    'hoverPower', 'flightPower', 'mass', 'frontalArea', 'dragCoefficient',
    'thrustMax', 'windResistance']) {
    const r = validateParam(f, drone[f]);
    if (!r.valid) return r;
  }

  if (drone.tempRange) {
    if (!isFiniteNumber(drone.tempRange.min) || !isFiniteNumber(drone.tempRange.max)) {
      return { valid: false, reason: 'tempRange 无效' };
    }
    if (drone.tempRange.min > drone.tempRange.max) {
      return { valid: false, reason: `tempRange.min(${drone.tempRange.min}) > max(${drone.tempRange.max})` };
    }
  }

  return validatePosition(drone.currentPosition, '飞行器位置');
}

function validateCargoWeight(cargoWeight, drone) {
  const r = validateParam('cargoWeight', cargoWeight);
  if (!r.valid) return r;

  if (cargoWeight > drone.maxPayload + EPSILON) {
    return { valid: false, reason: `货物重量 ${cargoWeight}kg 超过飞行器最大载重 ${drone.maxPayload}kg` };
  }
  return { valid: true, value: roundFinite(cargoWeight) };
}

function validateRange(distance, drone) {
  const routeDistance = distance * 1.5;
  if (routeDistance > drone.maxRange + EPSILON) {
    return { valid: false, reason: `航线距离 ×1.5 = ${roundFinite(routeDistance)}km 超过飞行器最大航程 ${drone.maxRange}km` };
  }
  return { valid: true };
}

function validateBattery(drone, estimatedPower, estimatedTimeHours) {
  const estimatedWh = estimatedPower * estimatedTimeHours;
  const availableWh = drone.currentBattery !== undefined ? drone.currentBattery : drone.batteryCapacity;
  if (estimatedWh > availableWh * 0.8 + EPSILON) {
    return { valid: false, reason: `预估功耗 ${roundFinite(estimatedWh)}Wh 超过可用电量80%安全余量` };
  }
  return { valid: true };
}

function validateSplitSum(assignments, totalWeight) {
  const sum = assignments.reduce((s, a) => s + roundFinite(a.assignedWeight || a.weight), 0);
  const diff = Math.abs(roundFinite(sum) - roundFinite(totalWeight));
  if (diff > EPSILON) {
    return { valid: false, reason: `分配总重 ${roundFinite(sum)} ≠ 总重 ${roundFinite(totalWeight)}` };
  }
  return { valid: true };
}

function validateMinGranularity(minWeight) {
  if (minWeight < 0.5) {
    return { valid: false, reason: `最小分配粒度不可低于 0.5kg` };
  }
  return { valid: true };
}

function repairPercentages(assignments, totalWeight) {
  const sumFirstN = assignments.slice(0, -1).reduce((s, a) => s + roundFinite(a.assignedWeight || a.weight), 0);
  const last = assignments[assignments.length - 1];
  if (last.assignedWeight !== undefined) {
    last.assignedWeight = roundFinite(totalWeight - sumFirstN);
  } else if (last.weight !== undefined) {
    last.weight = roundFinite(totalWeight - sumFirstN);
  }
  return assignments;
}

module.exports = {
  EPSILON,
  isFiniteNumber,
  roundFinite,
  validateNumeric,
  validateParam,
  validatePosition,
  validateDrone,
  validateCargoWeight,
  validateRange,
  validateBattery,
  validateSplitSum,
  validateMinGranularity,
  repairPercentages,
  PARAM_BOUNDS,
};
