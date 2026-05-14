const mongoose = require('mongoose');

const costDetailSchema = new mongoose.Schema({
  base: Number,
  weightCost: Number,
  distanceCost: Number,
  urgencyFactor: Number,
  envFactor: Number,
  total: Number
}, { _id: false });

const missionSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  droneId: { type: String, required: true },
  cargoWeight: { type: Number, required: true },
  origin: {
    lng: { type: Number, required: true },
    lat: { type: Number, required: true },
    alt: { type: Number, default: 0 }
  },
  destination: {
    lng: { type: Number, required: true },
    lat: { type: Number, required: true },
    alt: { type: Number, default: 0 }
  },
  planDistance: { type: Number, required: true },
  requiredTime: { type: Number, default: 0 },
  environment: {
    temperature: { type: Number, default: 25 },
    humidity: { type: Number, default: 50 },
    weather: {
      type: String,
      enum: ['晴', '小雨', '大雨', '雪', '雾', '雷暴'],
      default: '晴'
    },
    emiLevel: {
      type: String,
      enum: ['无', '低', '中', '高'],
      default: '无'
    },
    windSpeed: { type: Number, default: 0 },
    windDirection: { type: Number, default: 0 }
  },
  costDetail: costDetailSchema,
  status: {
    type: String,
    enum: ['pending', 'in-progress', 'completed', 'cancelled'],
    default: 'pending'
  },
  flightPath: [{
    lng: Number,
    lat: Number,
    alt: Number,
    timestamp: Number
  }],
  simulationState: {
    phase: { type: String, enum: ['takeoff', 'cruise', 'landing', 'completed'] },
    elapsedTime: { type: Number, default: 0 },
    totalDistance: { type: Number, default: 0 },
    flownDistance: { type: Number, default: 0 },
    remainingDistance: { type: Number, default: 0 },
    currentPosition: { lng: Number, lat: Number, alt: Number },
    heading: { type: Number, default: 0 },
    velocity: { type: Number, default: 0 },
    acceleration: { type: Number, default: 0 },
    batteryRemaining: { type: Number, default: 100 },
    accumulatedEnergy: { type: Number, default: 0 }
  },
  createdAt: { type: Date, default: Date.now }
});

const Mission = mongoose.model('Mission', missionSchema);

module.exports = Mission;
