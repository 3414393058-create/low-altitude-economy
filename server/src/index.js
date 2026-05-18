const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');

const { connectDB } = require('./db');
const dronesRouter = require('./routes/drones');
const missionsRouter = require('./routes/missions');
const aiRouter = require('./routes/ai');
const store = require('./store');

function seedDefaultDrones() {
  if (store.drones.length === 0) {
    store.drones.push(
      {
        id: 'UAV-001', name: 'UAV-001', model: 'HeavyLift X6',
        maxPayload: 15, cruiseSpeed: 60, maxRange: 50,
        batteryCapacity: 500, hoverPower: 350, flightPower: 500,
        status: 'idle', currentPosition: { lng: 116.3974, lat: 39.9087, alt: 0 },
        windResistance: 12, tempRange: { min: -10, max: 45 },
        mass: 8, frontalArea: 0.12, dragCoefficient: 0.3, thrustMax: 20,
        supportsCargoSplit: true,
      },
      {
        id: 'UAV-002', name: 'UAV-002', model: 'Scout Mini',
        maxPayload: 5, cruiseSpeed: 40, maxRange: 30,
        batteryCapacity: 300, hoverPower: 200, flightPower: 300,
        status: 'idle', currentPosition: { lng: 116.4200, lat: 39.9200, alt: 0 },
        windResistance: 10, tempRange: { min: -5, max: 40 },
        mass: 3, frontalArea: 0.06, dragCoefficient: 0.25, thrustMax: 8,
        supportsCargoSplit: true,
      },
      {
        id: 'UAV-003', name: 'UAV-003', model: 'CargoPro Z',
        maxPayload: 25, cruiseSpeed: 55, maxRange: 80,
        batteryCapacity: 800, hoverPower: 500, flightPower: 700,
        status: 'idle', currentPosition: { lng: 116.3800, lat: 39.8800, alt: 0 },
        windResistance: 15, tempRange: { min: -15, max: 50 },
        mass: 18, frontalArea: 0.22, dragCoefficient: 0.35, thrustMax: 40,
        supportsCargoSplit: true,
      },
    );
    console.log('[DB] Seeded 3 default drones into memory');
  }
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json());
app.set('io', io);

app.use('/api/drones', dronesRouter);
app.use('/api/missions', missionsRouter);
app.use('/api/ai', aiRouter);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

io.on('connection', (socket) => {
  console.log('[Socket.IO] Client connected:', socket.id);
  socket.on('disconnect', () => {
    console.log('[Socket.IO] Client disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3001;

async function start() {
  await connectDB();
  seedDefaultDrones();
  server.listen(PORT, () => {
    console.log(`[Server] Running on http://localhost:${PORT}`);
    console.log(`[Server] API: http://localhost:${PORT}/api`);
    console.log(`[Server] Socket.IO: ws://localhost:${PORT}`);
  });
}

start();
