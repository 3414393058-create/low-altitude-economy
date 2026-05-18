const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const Drone = require('../models/drone');
const store = require('../store');
const { getAIService } = require('../services/ai');
const { splitCargo } = require('../services/cargo-split');
const { getRouteWeather, calculateRouteRiskFactor } = require('../services/weather');
const { calculatePlanDistance, calculateBilling } = require('../services/billing');
const { startSimulation, stopSimulation, getActiveSimulations } = require('../services/simulation');
const { QuoteStore } = require('../services/quote-store');
const { roundFinite } = require('../services/validation');
const { logExecute, logCancel, query: auditQuery } = require('../services/audit');

const BASE_FEE = 50.00;
const WEIGHT_RATE = 8.00;
const DISTANCE_RATE = 3.00;

let useMem = false;

const quoteStore = new QuoteStore(300000);

const sessionSimParams = new Map();
const sessionDronesCreated = new Map();
const MAX_DRONES_PER_SESSION = 5;

function formatExpiryTime(expiresAt) {
  const d = new Date(expiresAt);
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
}

async function getDrones() {
  try {
    if (useMem) return store.drones;
    const docs = await Drone.find().sort({ createdAt: -1 });
    if (docs.length === 0) throw new Error('empty');
    return docs;
  } catch (e) {
    useMem = true;
    return store.drones;
  }
}

function enrichDroneForAI(drone) {
  const mission = store.missions.find(m => m.droneId === drone.id && m.status === 'in-progress');
  const energyUsed = mission?.simulationState?.accumulatedEnergy || 0;
  return {
    id: drone.id,
    name: drone.name || drone.id,
    model: drone.model || '',
    maxPayload: drone.maxPayload,
    maxRange: drone.maxRange,
    cruiseSpeed: drone.cruiseSpeed,
    batteryCapacity: drone.batteryCapacity,
    hoverPower: drone.hoverPower,
    flightPower: drone.flightPower,
    status: drone.status,
    currentPosition: drone.currentPosition || { lng: 116.40, lat: 39.90, alt: 0 },
    currentBattery: Math.round((drone.batteryCapacity - energyUsed) * 100) / 100,
    currentMissionId: mission ? mission.id : null,
    tempRange: drone.tempRange || { min: -10, max: 45 },
    windResistance: drone.windResistance || 12,
    mass: drone.mass || 5,
    frontalArea: drone.frontalArea || 0.1,
    dragCoefficient: drone.dragCoefficient || 0.3,
    thrustMax: drone.thrustMax || 20,
    supportsCargoSplit: drone.supportsCargoSplit !== false,
  };
}

function buildToolHandlers(req) {
  const sessionId = req.headers['x-session-id'] || 'default';

  return {
    list_drones: async () => {
      const drones = await getDrones();
      return drones.map(enrichDroneForAI);
    },

    create_drone: async (params) => {
      const count = sessionDronesCreated.get(sessionId) || 0;
      if (count >= MAX_DRONES_PER_SESSION) {
        return { error: `本次会话已创建 ${count} 架飞行器（上限 ${MAX_DRONES_PER_SESSION} 架），请先使用现有飞行器或开启新对话` };
      }
      const id = `UAV-${String(Date.now()).slice(-6)}`;
      const droneData = {
        id,
        name: id,
        model: params.model || 'Custom',
        maxPayload: params.maxPayload || 10,
        cruiseSpeed: params.cruiseSpeed || 50,
        maxRange: params.maxRange || 40,
        batteryCapacity: params.batteryCapacity || 500,
        hoverPower: params.hoverPower || 300,
        flightPower: params.flightPower || 500,
        windResistance: params.windResistance || 12,
        mass: params.mass || 6,
        frontalArea: params.frontalArea || 0.1,
        dragCoefficient: params.dragCoefficient || 0.3,
        thrustMax: params.thrustMax || 20,
        status: 'idle',
        currentPosition: { lng: 116.40, lat: 39.90, alt: 0 },
        tempRange: { min: -10, max: 45 },
        supportsCargoSplit: true,
      };

      if (useMem) {
        store.drones.push(droneData);
      } else {
        const drone = new Drone(droneData);
        await drone.save();
      }
      sessionDronesCreated.set(sessionId, (sessionDronesCreated.get(sessionId) || 0) + 1);
      return { success: true, drone: enrichDroneForAI(droneData), message: `飞行器 ${id} 已创建` };
    },

    get_route_weather: async (params) => {
      const origin = params.origin;
      const destination = params.destination;
      if (!origin || !destination) {
        return { error: '缺少起终点坐标' };
      }
      const weather = await getRouteWeather(origin, destination);
      return weather;
    },

    calculate_distance: async (params) => {
      const origin = params.origin;
      const destination = params.destination;
      if (!origin || !destination) {
        return { error: '缺少起终点坐标' };
      }
      return calculatePlanDistance(origin, destination);
    },

    split_cargo: async (params) => {
      const totalWeight = params.totalWeight;
      const origin = params.origin;
      const destination = params.destination;
      if (!totalWeight || !origin || !destination) {
        return { error: '缺少必要参数: totalWeight, origin, destination' };
      }

      const allDrones = await getDrones();
      const availableDrones = allDrones.map(d => enrichDroneForAI(d));

      const result = splitCargo({ totalWeight, origin, destination, availableDrones });

      if (!result.success) {
        const existingCount = allDrones.filter(d => d.status === 'idle').length;
        const needed = Math.ceil(totalWeight / 15);
        if (existingCount < needed) {
          return {
            success: false,
            reason: result.reason,
            suggestion: `当前仅有 ${existingCount} 架空闲飞行器，预估需要约 ${needed} 架。是否需要我自动创建 ${needed - existingCount} 架新飞行器？`,
            needMoreDrones: needed - existingCount,
          };
        }
        return result;
      }

      return result;
    },

    calculate_billing: async (params) => {
      const drone = (await getDrones()).find(d => d.id === params.droneId);
      if (!drone) return { error: `飞行器 ${params.droneId} 不存在` };

      const distance = calculatePlanDistance(params.origin, params.destination);

      const sessionParams = sessionSimParams.get(sessionId) || {};
      const environment = params.environment || {
        temperature: sessionParams.temperature || 25,
        humidity: sessionParams.humidity || 50,
        weather: sessionParams.weather || '晴',
        emiLevel: sessionParams.emiLevel || '无',
        windSpeed: sessionParams.windSpeed || 0,
        windDirection: 0,
      };

      const result = calculateBilling({
        cargoWeight: params.cargoWeight,
        equivalentDistance: distance.equivalent,
        expectedTime: params.requiredTime || 0,
        droneCruiseSpeed: drone.cruiseSpeed,
        environment,
        droneTempRange: drone.tempRange || { min: -10, max: 45 },
      });

      result.planDistance = distance;
      result.equivalentDistance = distance.equivalent;

      return result;
    },

    propose_plan: async (params) => {
      const tasks = params.tasks || [];
      if (tasks.length === 0) return { error: '任务列表为空' };

      const droneIds = [];
      let totalCost = 0;

      for (const task of tasks) {
        const drone = (await getDrones()).find(d => d.id === task.droneId);
        if (!drone) return { error: `飞行器 ${task.droneId} 不存在` };

        if (drone.status !== 'idle') {
          return { error: `飞行器 ${task.droneId} 当前状态为 ${drone.status}，不可用` };
        }

        const distance = calculatePlanDistance(task.origin, task.destination);
        const sessionParams = sessionSimParams.get(sessionId) || {};
        const env = {
          temperature: sessionParams.temperature || 25,
          humidity: sessionParams.humidity || 50,
          weather: sessionParams.weather || '晴',
          emiLevel: sessionParams.emiLevel || '无',
          windSpeed: sessionParams.windSpeed || 0,
          windDirection: 0,
        };

        const billing = calculateBilling({
          cargoWeight: task.cargoWeight,
          equivalentDistance: distance.equivalent,
          expectedTime: task.requiredTime || 0,
          droneCruiseSpeed: drone.cruiseSpeed,
          environment: env,
          droneTempRange: drone.tempRange || { min: -10, max: 45 },
        });

        if (!billing.success) return { error: billing.rejectReason };

        droneIds.push(task.droneId);
        totalCost += billing.detail.total;

        task.costDetail = billing.detail;
        task.planDistance = distance.equivalent;
      }

      for (const droneId of droneIds) {
        const idx = store.drones.findIndex(d => d.id === droneId);
        if (idx !== -1) store.drones[idx].status = 'reserved';
        if (!useMem) {
          await Drone.findOneAndUpdate({ id: droneId }, { status: 'reserved' });
        }
      }

      const weather = await getRouteWeather(tasks[0].origin, tasks[0].destination);

      const quote = quoteStore.create(
        {
          totalWeight: tasks.reduce((s, t) => s + t.cargoWeight, 0),
          origin: tasks[0].origin,
          destination: tasks[0].destination,
          requiredTime: tasks[0].requiredTime || 0,
        },
        {
          droneIds,
          taskCount: tasks.length,
          costTotal: roundFinite(totalCost),
          weatherDescription: weather.summary,
          tasks: tasks.map(t => ({
            droneId: t.droneId,
            cargoWeight: t.cargoWeight,
            cost: t.costDetail.total,
            planDistance: t.planDistance,
          })),
        }
      );

      return {
        success: true,
        quoteId: quote.quoteId,
        expiresIn: 300,
        expiresAt: new Date(quote.expiresAt).toISOString(),
        plan: {
          droneIds,
          taskCount: tasks.length,
          costTotal: roundFinite(totalCost),
          tasks: tasks.map(t => ({
            droneId: t.droneId,
            cargoWeight: t.cargoWeight,
            planDistance: t.planDistance,
            costDetail: t.costDetail,
          })),
          weather,
        },
        message: `【重要】报价单已生成: ${quote.quoteId}\n有效期: 5分钟 (截止 ${formatExpiryTime(quote.expiresAt)})\n请点击界面按钮确认执行。`,
      };
    },

    get_mission_status: async (params) => {
      const mission = store.missions.find(m => m.id === params.missionId);
      if (!mission) return { error: `任务 ${params.missionId} 不存在` };

      const drone = store.drones.find(d => d.id === mission.droneId);
      const sim = mission.simulationState;

      return {
        missionId: mission.id,
        droneId: mission.droneId,
        status: mission.status,
        progress: sim ? Math.round((sim.flownDistance / (mission.planDistance * 1000)) * 10000) / 100 : 0,
        flownDistance: sim ? roundFinite(sim.flownDistance / 1000) : 0,
        remainingDistance: sim ? roundFinite(sim.remainingDistance) : mission.planDistance,
        eta: sim ? new Date(Date.now() + (sim.remainingDistance * 1000 / (sim.velocity || 1)) * 1000).toISOString() : null,
        elapsedTime: sim ? sim.elapsedTime : 0,
        batteryRemaining: sim ? sim.batteryRemaining : (drone ? 100 : 0),
        currentPosition: sim ? sim.currentPosition : mission.origin,
        currentVelocity: sim ? roundFinite(sim.velocity * 3.6) : 0,
        phase: sim ? sim.phase : 'pending',
        costDetail: mission.costDetail,
        alerts: [],
      };
    },

    list_missions: async (params) => {
      let missions = store.missions;
      if (params.status) {
        missions = missions.filter(m => m.status === params.status);
      }
      return missions.map(m => ({
        id: m.id,
        droneId: m.droneId,
        cargoWeight: m.cargoWeight,
        status: m.status,
        planDistance: m.planDistance,
        costDetail: m.costDetail,
        createdAt: m.createdAt,
      }));
    },

    cancel_mission: async (params) => {
      const mission = store.missions.find(m => m.id === params.missionId);
      if (!mission) return { error: `任务 ${params.missionId} 不存在` };

      const drone = store.drones.find(d => d.id === mission.droneId);
      const io = req.app.get('io');
      stopSimulation(params.missionId, drone, mission, io, true);

      logCancel({ sessionId, missionId: mission.id, droneId: mission.droneId, reason: params.reason });

      return { success: true, message: `任务 ${params.missionId} 已取消，飞行器 ${mission.droneId} 已释放，已消耗费用不退。` };
    },

    set_simulation_params: async (params) => {
      const existing = sessionSimParams.get(sessionId) || {};
      if (params.temperature !== undefined) existing.temperature = params.temperature;
      if (params.windSpeed !== undefined) existing.windSpeed = params.windSpeed;
      if (params.weather !== undefined) existing.weather = params.weather;
      if (params.emiLevel !== undefined) existing.emiLevel = params.emiLevel;
      if (params.humidity !== undefined) existing.humidity = params.humidity;
      sessionSimParams.set(sessionId, existing);
      return { success: true, message: '模拟参数已更新', params: existing };
    },

    reset_simulation_params: async () => {
      sessionSimParams.delete(sessionId);
      return { success: true, message: '模拟参数已恢复为真实天气' };
    },
  };
}

router.post('/config', async (req, res) => {
  const { endpoint, apiKey, model } = req.body;
  if (!apiKey) {
    return res.json({ success: false, error: 'API Key 不能为空' });
  }
  const { AIService } = require('../services/ai');
  const testAi = new AIService({ endpoint: endpoint || 'https://api.deepseek.com', apiKey, model: model || 'deepseek-chat' });
  try {
    const testResult = await testAi.chat({
      sessionId: 'config-test',
      userMessage: 'ping',
      conversationHistory: [],
    });
    if (testResult.success || testResult.needConfig) {
      res.json({ success: true, message: `AI 服务连接成功 (${model || 'deepseek-chat'}@${endpoint || 'deepseek'})`, config: { endpoint: endpoint || 'https://api.deepseek.com', hasApiKey: true, model: model || 'deepseek-chat' } });
    } else {
      res.json({ success: false, error: testResult.message || '连接失败' });
    }
  } catch (err) {
    res.json({ success: false, error: `AI 连接失败: ${err.message}` });
  }
});

router.post('/chat', async (req, res) => {
  try {
    const { sessionId: clientSid, message, history, config } = req.body;

    if (!message) {
      return res.status(400).json({ error: '缺少消息内容' });
    }

    const sessionId = clientSid || uuidv4();
    const ai = getAIService(config || {});
    const toolHandlers = buildToolHandlers(req);

    const result = await ai.chat({
      sessionId,
      userMessage: message,
      conversationHistory: history || [],
      toolHandlers,
    });

    res.json({ ...result, sessionId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/confirm', async (req, res) => {
  try {
    const { quoteId, sessionId } = req.body;

    if (!quoteId) {
      return res.status(400).json({ error: '缺少 quoteId' });
    }

    const quote = quoteStore.get(quoteId);
    if (!quote) {
      return res.status(400).json({ error: '报价单不存在或已过期' });
    }

    const drones = await getDrones();

    for (const droneId of quote.summary.droneIds) {
      const drone = drones.find(d => d.id === droneId);
      if (!drone) {
        return res.status(400).json({ error: `飞行器 ${droneId} 不存在` });
      }
      if (drone.status !== 'idle' && drone.status !== 'reserved') {
        return res.status(400).json({ error: `飞行器 ${droneId} 当前不可用 (${drone.status})，请重新规划` });
      }
    }

    const weather = await getRouteWeather(
      quote.intent.origin,
      quote.intent.destination
    );

    const routeRisk = calculateRouteRiskFactor(weather.riskLevel);
    if (!routeRisk.allowed) {
      return res.status(400).json({ error: `当前航线天气无法执行: ${weather.summary}` });
    }

    const createdMissions = [];

    for (const task of quote.summary.tasks) {
      const env = {
        temperature: weather.samples[0].temperature,
        humidity: weather.samples[0].humidity,
        weather: weather.samples[0].weather,
        emiLevel: '无',
        windSpeed: weather.samples[0].windSpeed,
        windDirection: weather.samples[0].windDirection || 0,
      };

      const missionData = {
        id: `MISS-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        droneId: task.droneId,
        cargoWeight: task.cargoWeight,
        origin: quote.intent.origin,
        destination: quote.intent.destination,
        planDistance: task.planDistance || 0,
        requiredTime: quote.intent.requiredTime || 0,
        environment: env,
        costDetail: {
          base: BASE_FEE,
          weightCost: roundFinite(task.cargoWeight * WEIGHT_RATE),
          distanceCost: roundFinite((task.planDistance || 0) * DISTANCE_RATE),
          urgencyFactor: 1.0,
          envFactor: routeRisk.factor,
          total: task.cost || 0,
        },
        status: 'pending',
        flightPath: [],
      };

      if (useMem) {
        store.missions.push(missionData);
      } else {
        const Mission = require('../models/mission');
        const m = new Mission(missionData);
        await m.save();
      }

      const droneIdx = store.drones.findIndex(d => d.id === task.droneId);
      if (droneIdx !== -1) store.drones[droneIdx].status = 'in-flight';
      if (!useMem) {
        await Drone.findOneAndUpdate({ id: task.droneId }, { status: 'in-flight' });
      }

      const io = req.app.get('io');
      if (io) {
        const drone = store.drones[droneIdx] || drones.find(d => d.id === task.droneId);
        startSimulation(drone, missionData, io);
      }

      createdMissions.push(missionData);
    }

    quoteStore.delete(quoteId);

    logExecute({
      sessionId: sessionId || 'default',
      quoteId,
      tasks: quote.summary.tasks.map(t => ({
        droneId: t.droneId,
        costDetail: { total: t.cost || 0 },
      })),
      results: createdMissions,
      diff: null,
    });

    res.json({
      success: true,
      message: `已成功创建并启动 ${createdMissions.length} 个运输任务`,
      missions: createdMissions.map(m => ({
        id: m.id,
        droneId: m.droneId,
        cargoWeight: m.cargoWeight,
        status: m.status,
        costTotal: m.costDetail.total,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/audit', (req, res) => {
  const { sessionId, missionId, droneId, type } = req.query;
  const results = auditQuery({ sessionId, missionId, droneId, type });
  res.json(results);
});

router.get('/quotes', (req, res) => {
  res.json({ count: quoteStore.size() });
});

module.exports = router;
