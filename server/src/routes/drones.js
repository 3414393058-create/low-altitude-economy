const express = require('express');
const router = express.Router();
const Drone = require('../models/drone');
const { v4: uuidv4 } = require('uuid');
const store = require('../store');

let useMem = false;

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

router.get('/', async (req, res) => {
  try {
    const drones = await getDrones();
    res.json(drones);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    if (useMem) {
      const drone = store.drones.find(d => d.id === req.params.id);
      if (!drone) return res.status(404).json({ error: '飞行器不存在' });
      return res.json(drone);
    }
    const drone = await Drone.findOne({ id: req.params.id });
    if (!drone) return res.status(404).json({ error: '飞行器不存在' });
    res.json(drone);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const droneData = {
      id: req.body.id || `UAV-${Date.now()}`,
      name: req.body.name,
      model: req.body.model,
      maxPayload: req.body.maxPayload,
      cruiseSpeed: req.body.cruiseSpeed,
      maxRange: req.body.maxRange,
      batteryCapacity: req.body.batteryCapacity,
      hoverPower: req.body.hoverPower,
      flightPower: req.body.flightPower,
      status: 'idle',
      currentPosition: req.body.currentPosition || { lng: 116.40, lat: 39.90, alt: 0 },
      windResistance: req.body.windResistance || 12,
      tempRange: req.body.tempRange || { min: -10, max: 45 },
      mass: req.body.mass || 8,
      frontalArea: req.body.frontalArea || 0.12,
      dragCoefficient: req.body.dragCoefficient || 0.3,
      thrustMax: req.body.thrustMax || 20
    };

    if (useMem) {
      store.drones.push(droneData);
      return res.status(201).json(droneData);
    }

    const drone = new Drone(droneData);
    await drone.save();
    res.status(201).json(drone);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ error: '飞行器ID已存在' });
    }
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    if (useMem) {
      const idx = store.drones.findIndex(d => d.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: '飞行器不存在' });
      store.drones[idx] = { ...store.drones[idx], ...req.body, id: req.params.id };
      return res.json(store.drones[idx]);
    }
    const drone = await Drone.findOneAndUpdate(
      { id: req.params.id },
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!drone) return res.status(404).json({ error: '飞行器不存在' });
    res.json(drone);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    if (useMem) {
      const idx = store.drones.findIndex(d => d.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: '飞行器不存在' });
      store.drones.splice(idx, 1);
      return res.json({ message: '已删除' });
    }
    const drone = await Drone.findOneAndDelete({ id: req.params.id });
    if (!drone) return res.status(404).json({ error: '飞行器不存在' });
    res.json({ message: '已删除' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
