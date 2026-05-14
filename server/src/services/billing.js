function calculatePlanDistance(origin, destination) {
  const R = 6371;
  const dLat = (destination.lat - origin.lat) * Math.PI / 180;
  const dLng = (destination.lng - origin.lng) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(origin.lat * Math.PI / 180) * Math.cos(destination.lat * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  const horizontal = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const altDiff = Math.abs((destination.alt || 0) - (origin.alt || 0)) / 1000;
  const equivalentDistance = horizontal + altDiff * 0.5;
  return { horizontal, altDiff, equivalent: Math.round(equivalentDistance * 100) / 100 };
}

function calculateEnvironmentFactor(environment, droneTempRange) {
  let factor = 1.0;
  const risks = [];

  const temp = environment.temperature;
  if (droneTempRange) {
    if (temp < droneTempRange.min || temp > droneTempRange.max) {
      return { factor: Infinity, risks: ['温度超出飞行器工作范围，无法执行任务'] };
    }
  }
  if (temp > 35 || temp < 0) {
    factor += 0.15;
    risks.push('温度偏离 ΔT=0.15');
  }

  const humidity = environment.humidity;
  if (humidity > 95) {
    factor += 0.25;
    risks.push('湿度>95% ΔH=0.25');
  } else if (humidity > 85) {
    factor += 0.1;
    risks.push('湿度>85% ΔH=0.10');
  }

  switch (environment.weather) {
    case '小雨': factor += 0.10; risks.push('小雨 +0.10'); break;
    case '大雨': factor += 0.25; risks.push('大雨 +0.25'); break;
    case '雪': factor += 0.30; risks.push('雪 +0.30'); break;
    case '雾': factor += 0.20; risks.push('雾 +0.20'); break;
    case '雷暴': return { factor: Infinity, risks: ['雷暴天气，无法执行任务'] }; break;
    default: break;
  }

  switch (environment.emiLevel) {
    case '低': factor += 0.05; risks.push('电磁干扰低 +0.05'); break;
    case '中': factor += 0.15; risks.push('电磁干扰中 +0.15'); break;
    case '高':
      factor += 0.30;
      factor *= 1.05;
      risks.push('电磁干扰高 +0.30 + 5%准备金');
      break;
    default: break;
  }

  return { factor: Math.round(factor * 10000) / 10000, risks };
}

function calculateUrgencyFactor(expectedTime, theoreticalFastest, droneCruiseSpeed, equivalentDistance) {
  if (expectedTime <= 0 || expectedTime >= theoreticalFastest) {
    return { factor: 1.0, isUrgent: false, rejectReason: null };
  }

  const minPossibleTime = theoreticalFastest * 0.6;
  if (expectedTime < minPossibleTime) {
    return {
      factor: null,
      isUrgent: true,
      rejectReason: `期望时间 ${expectedTime}h 小于理论最快时间的60% (${minPossibleTime.toFixed(2)}h)，超出物理极限，无法承接`
    };
  }

  const urgencyFactor = 0.8;
  const factor = 1 + (theoreticalFastest - expectedTime) * urgencyFactor;
  return { factor: Math.round(factor * 10000) / 10000, isUrgent: true, rejectReason: null };
}

function calculateBilling({
  cargoWeight,
  equivalentDistance,
  expectedTime,
  droneCruiseSpeed,
  environment,
  droneTempRange
}) {
  const BASE_FEE = 50.00;
  const WEIGHT_RATE = 8.00;
  const DISTANCE_RATE = 3.00;

  const baseFee = BASE_FEE;
  const weightCost = Math.round(cargoWeight * WEIGHT_RATE * 100) / 100;
  const distanceCost = Math.round(equivalentDistance * DISTANCE_RATE * 100) / 100;
  const subtotal = Math.round((baseFee + weightCost + distanceCost) * 100) / 100;

  const theoreticalFastest = equivalentDistance / droneCruiseSpeed;

  const urgency = calculateUrgencyFactor(expectedTime, theoreticalFastest, droneCruiseSpeed, equivalentDistance);
  if (urgency.rejectReason) {
    return { success: false, rejectReason: urgency.rejectReason, detail: { baseFee, weightCost, distanceCost, subtotal, theoreticalFastest } };
  }

  const env = calculateEnvironmentFactor(environment, droneTempRange);
  if (env.factor === Infinity) {
    return { success: false, rejectReason: env.risks[0], detail: { baseFee, weightCost, distanceCost, subtotal, theoreticalFastest, urgencyFactor: urgency.factor, envRisks: env.risks } };
  }

  const total = Math.round(subtotal * urgency.factor * env.factor * 100) / 100;

  return {
    success: true,
    detail: {
      baseFee,
      weightCost,
      distanceCost,
      subtotal,
      urgencyFactor: urgency.factor,
      envFactor: env.factor,
      envRisks: env.risks,
      total,
      theoreticalFastest: Math.round(theoreticalFastest * 100) / 100
    }
  };
}

module.exports = { calculatePlanDistance, calculateBilling, calculateEnvironmentFactor, calculateUrgencyFactor };
