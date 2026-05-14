const mongoose = require('mongoose');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/low_altitude_economy';

async function connectDB() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('[DB] MongoDB connected:', MONGO_URI);
  } catch (err) {
    console.error('[DB] MongoDB connection failed:', err.message);
    console.log('[DB] Running without database - using in-memory storage');
  }
}

module.exports = { connectDB, mongoose };
