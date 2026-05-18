const crypto = require('crypto');

const QUOTE_TTL_MS = 300000;
const RESERVE_TTL_MS = 15000;

class QuoteStore {
  constructor(ttlMs = QUOTE_TTL_MS) {
    this.store = new Map();
    this.ttl = ttlMs;
    this.cleanupTimer = setInterval(() => this._cleanup(), 10000);
  }

  _randomHex(len = 4) {
    return crypto.randomBytes(len).toString('hex').slice(0, len);
  }

  create(intent, summary) {
    const quoteId = `Q-${Date.now()}-${this._randomHex(4)}`;
    const now = Date.now();

    const quote = {
      quoteId,
      intent: {
        totalWeight: intent.totalWeight,
        origin: intent.origin,
        destination: intent.destination,
        requiredTime: intent.requiredTime || 0,
        simulationParams: intent.simulationParams || {},
      },
      summary: {
        droneIds: summary.droneIds || [],
        taskCount: summary.taskCount || 0,
        costTotal: summary.costTotal || 0,
        weatherDescription: summary.weatherDescription || '',
        tasks: summary.tasks || [],
      },
      createdAt: now,
      expiresAt: now + this.ttl,
    };

    this.store.set(quoteId, quote);
    return quote;
  }

  get(quoteId) {
    return this.store.get(quoteId) || null;
  }

  validate(quoteId, getDroneStatus) {
    const quote = this.store.get(quoteId);
    if (!quote) {
      return { valid: false, reason: '报价单不存在' };
    }
    if (Date.now() > quote.expiresAt) {
      this.store.delete(quoteId);
      return { valid: false, reason: '报价已过期（超过30秒），请重新询价' };
    }

    if (getDroneStatus) {
      for (const droneId of quote.summary.droneIds) {
        const status = getDroneStatus(droneId);
        if (status !== 'idle' && status !== 'reserved') {
          return { valid: false, reason: `飞行器 ${droneId} 当前不可用 (${status})`, droneId };
        }
        if (status === 'reserved') {
          const drone = getDroneStatus.drone ? getDroneStatus.drone(droneId) : null;
          if (drone && drone.reservedBy !== quoteId) {
            return { valid: false, reason: `飞行器 ${droneId} 被其他报价单锁定`, droneId };
          }
        }
      }
    }

    return { valid: true, quote };
  }

  delete(quoteId) {
    this.store.delete(quoteId);
  }

  _cleanup() {
    const now = Date.now();
    for (const [id, quote] of this.store) {
      if (now > quote.expiresAt) {
        this.store.delete(id);
      }
    }
  }

  destroy() {
    clearInterval(this.cleanupTimer);
    this.store.clear();
  }

  size() {
    return this.store.size;
  }
}

module.exports = { QuoteStore, QUOTE_TTL_MS, RESERVE_TTL_MS };
