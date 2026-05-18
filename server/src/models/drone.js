const mongoose = require('mongoose');

const droneSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  model: { type: String, required: true },
  maxPayload: { type: Number, required: true },
  cruiseSpeed: { type: Number, required: true },
  maxRange: { type: Number, required: true },
  batteryCapacity: { type: Number, required: true },
  hoverPower: { type: Number, required: true },
  flightPower: { type: Number, required: true },
  status: {
    type: String,
    enum: ['idle', 'in-flight', 'charging', 'reserved'],
    default: 'idle'
  },
  currentPosition: {
    lng: { type: Number, required: true },
    lat: { type: Number, required: true },
    alt: { type: Number, default: 0 }
  },
  windResistance: { type: Number, required: true },
  tempRange: {
    min: { type: Number, required: true },
    max: { type: Number, required: true }
  },
  mass: { type: Number, default: 8 },
  frontalArea: { type: Number, default: 0.12 },
  dragCoefficient: { type: Number, default: 0.3 },
  thrustMax: { type: Number, default: 20 },
  supportsCargoSplit: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

const Drone = mongoose.model('Drone', droneSchema);

module.exports = Drone;
