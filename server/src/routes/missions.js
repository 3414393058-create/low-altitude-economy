const express = require('express');
const router = express.Router();
const Mission = require('../models/mission');
const Drone = require('../models/drone');
const { calculatePlanDistance, calculateBilling } = require('../services/billing');
const { startSimulation, pauseSimulation, resumeSimulation, resetSimulation, stopSimulation, getActiveSimulations } = require('../services/simulation');
const store = require('../store');

let useMem = false;

async function getMissions() {
  try {
    if (useMem) return store.missions;
    const docs = await Mission.find().sort({ createdAt: -1 });
    if (docs.length === 0) throw new Error('empty');
    return docs;
  } catch (e) {
    useMem = true;
    return store.missions;
  }
}

async function getDroneById(droneId) {
  try {
    if (useMem) {
      return store.drones.find(d => d.id === droneId) || null;
    }
    return await Drone.findOne({ id: droneId });
  } catch (e) {
    return store.drones.find(d => d.id === droneId) || null;
  }
}

router.get('/', async (req, res) => {
  try {
    const missions = await getMissions();
    res.json(missions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    if (useMem) {
      const m = store.missions.find(m => m.id === req.params.id);
      if (!m) return res.status(404).json({ error: '任务不存在' });
      return res.json(m);
    }
    const mission = await Mission.findOne({ id: req.params.id });
    if (!mission) return res.status(404).json({ error: '任务不存在' });
    res.json(mission);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/calculate', async (req, res) => {
  try {
    const { cargoWeight, origin, destination, requiredTime, droneId, environment } = req.body;

    if (!cargoWeight || !origin || !destination || !droneId) {
      return res.status(400).json({ error: '缺少必要参数：货物质量、起终点、飞行器' });
    }

    const drone = await getDroneById(droneId);
    if (!drone) return res.status(404).json({ error: '飞行器不存在' });

    if (cargoWeight > drone.maxPayload) {
      return res.status(400).json({ error: `货物质量 ${cargoWeight}kg 超过飞行器最大载重 ${drone.maxPayload}kg` });
    }

    const distance = calculatePlanDistance(origin, destination);

    const result = calculateBilling({
      cargoWeight,
      equivalentDistance: distance.equivalent,
      expectedTime: requiredTime || 0,
      droneCruiseSpeed: drone.cruiseSpeed,
      environment: environment || { temperature: 25, humidity: 50, weather: '晴', emiLevel: '无', windSpeed: 0 },
      droneTempRange: drone.tempRange || { min: -10, max: 45 }
    });

    res.json({
      ...result,
      planDistance: distance,
      equivalentDistance: distance.equivalent
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { cargoWeight, origin, destination, requiredTime, droneId, environment } = req.body;

    const drone = await getDroneById(droneId);
    if (!drone) return res.status(404).json({ error: '飞行器不存在' });

    if (drone.status !== 'idle') {
      return res.status(400).json({ error: '该飞行器当前不可用' });
    }

    if (cargoWeight > drone.maxPayload) {
      return res.status(400).json({ error: `货物超重` });
    }

    const distance = calculatePlanDistance(origin, destination);
    const env = environment || { temperature: 25, humidity: 50, weather: '晴', emiLevel: '无', windSpeed: 0, windDirection: 0 };

    const billing = calculateBilling({
      cargoWeight,
      equivalentDistance: distance.equivalent,
      expectedTime: requiredTime || 0,
      droneCruiseSpeed: drone.cruiseSpeed,
      environment: env,
      droneTempRange: drone.tempRange || { min: -10, max: 45 }
    });

    if (!billing.success) {
      return res.status(400).json({ error: billing.rejectReason });
    }

    const missionData = {
      id: `MISS-${Date.now()}`,
      droneId,
      cargoWeight,
      origin,
      destination,
      planDistance: distance.equivalent,
      requiredTime: requiredTime || 0,
      environment: env,
      costDetail: {
        base: billing.detail.baseFee,
        weightCost: billing.detail.weightCost,
        distanceCost: billing.detail.distanceCost,
        urgencyFactor: billing.detail.urgencyFactor,
        envFactor: billing.detail.envFactor,
        total: billing.detail.total
      },
      status: 'pending',
      flightPath: []
    };

    if (useMem) {
      store.missions.push(missionData);
      return res.status(201).json(missionData);
    }

    const mission = new Mission(missionData);
    await mission.save();
    res.status(201).json(mission);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/start', async (req, res) => {
  try {
    const mission = useMem
      ? store.missions.find(m => m.id === req.params.id)
      : await Mission.findOne({ id: req.params.id });

    if (!mission) return res.status(404).json({ error: '任务不存在' });

    const drone = await getDroneById(mission.droneId);
    if (!drone) return res.status(404).json({ error: '飞行器不存在' });

    const io = req.app.get('io');
    const result = startSimulation(drone, mission, io);

    if (!result.success) return res.status(400).json(result);

    if (!useMem) {
      await Drone.findOneAndUpdate({ id: drone.id }, { status: 'in-flight' });
      await Mission.findOneAndUpdate({ id: mission.id }, { status: 'in-progress', simulationState: mission.simulationState });
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/pause', async (req, res) => {
  try {
    const result = pauseSimulation(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/resume', async (req, res) => {
  try {
    const mission = useMem
      ? store.missions.find(m => m.id === req.params.id)
      : await Mission.findOne({ id: req.params.id });

    if (!mission) return res.status(404).json({ error: '任务不存在' });

    const drone = await getDroneById(mission.droneId);
    if (!drone) return res.status(404).json({ error: '飞行器不存在' });

    const io = req.app.get('io');
    const result = resumeSimulation(req.params.id, drone, mission, io);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/reset', async (req, res) => {
  try {
    const mission = useMem
      ? store.missions.find(m => m.id === req.params.id)
      : await Mission.findOne({ id: req.params.id });

    if (!mission) return res.status(404).json({ error: '任务不存在' });

    const drone = await getDroneById(mission.droneId);
    const io = req.app.get('io');
    const result = resetSimulation(req.params.id, drone, mission, io);

    if (!useMem) {
      await Drone.findOneAndUpdate({ id: drone?.id }, { status: 'idle' });
      await Mission.findOneAndUpdate({ id: mission.id }, { status: 'pending', simulationState: null, flightPath: [] });
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/active/list', (req, res) => {
  res.json(getActiveSimulations());
});

router.delete('/:id', async (req, res) => {
  try {
    const mission = useMem
      ? store.missions.find(m => m.id === req.params.id)
      : await Mission.findOne({ id: req.params.id });

    if (!mission) return res.status(404).json({ error: '任务不存在' });

    const { activeSimulations } = require('../services/simulation');
    const sim = activeSimulations.get(req.params.id);
    if (sim) {
      clearInterval(sim.intervalId);
      activeSimulations.delete(req.params.id);
    }

    const drone = await getDroneById(mission.droneId);
    if (drone) {
      if (useMem) {
        const idx = store.drones.findIndex(d => d.id === drone.id);
        if (idx !== -1) { store.drones[idx].status = 'idle'; store.drones[idx].currentPosition = { ...mission.origin }; }
      } else {
        await Drone.findOneAndUpdate({ id: drone.id }, { status: 'idle' });
      }
    }

    if (useMem) {
      const idx = store.missions.findIndex(m => m.id === req.params.id);
      if (idx !== -1) store.missions.splice(idx, 1);
    } else {
      await Mission.findOneAndDelete({ id: req.params.id });
    }

    const io = req.app.get('io');
    if (io) io.emit('simulation:stopped', { droneId: drone?.id, missionId: mission.id });

    res.json({ message: '已删除' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
