const fs = require('fs');
const path = require('path');

const MAX_MEMORY = 500;
const MAX_FILE_DAYS = 7;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const ring = [];
let ringIndex = 0;

const LOG_DIR = path.join(__dirname, '..', '..', 'logs');

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

function cleanupOldLogs() {
  try {
    ensureLogDir();
    const files = fs.readdirSync(LOG_DIR).filter(f => f.startsWith('audit-') && f.endsWith('.log'));
    const cutoff = Date.now() - MAX_FILE_DAYS * 24 * 60 * 60 * 1000;

    for (const file of files) {
      const filePath = path.join(LOG_DIR, file);
      const stat = fs.statSync(filePath);
      if (stat.mtimeMs < cutoff) {
        fs.unlinkSync(filePath);
      }
    }
  } catch (e) {
  }
}

function getTodayLogFile() {
  ensureLogDir();
  const dateStr = new Date().toISOString().slice(0, 10);
  return path.join(LOG_DIR, `audit-${dateStr}.log`);
}

function appendToFile(entry) {
  try {
    ensureLogDir();
    let filePath = getTodayLogFile();
    if (fs.existsSync(filePath) && fs.statSync(filePath).size >= MAX_FILE_SIZE) {
      const timestamp = Date.now();
      filePath = path.join(LOG_DIR, `audit-${new Date().toISOString().slice(0, 10)}-${timestamp}.log`);
    }
    const line = JSON.stringify(entry) + '\n';
    fs.appendFileSync(filePath, line, 'utf-8');
  } catch (e) {
  }
}

function write(entry) {
  ring[ringIndex % MAX_MEMORY] = entry;
  ringIndex++;

  if (entry.type === 'error' || entry.type === 'execute' || entry.type === 'cancel') {
    appendToFile(entry);
  }
}

function query({ sessionId, missionId, droneId, type, startTime, endTime }) {
  const results = [];
  for (let i = 0; i < ring.length; i++) {
    const entry = ring[i];
    if (!entry) continue;
    if (sessionId && entry.sessionId !== sessionId) continue;
    if (missionId && (!entry.missionId || entry.missionId !== missionId)) continue;
    if (droneId) {
      const affected = entry.affectedEntities || {};
      const drones = affected.drones || [];
      if (!drones.includes(droneId) && entry.droneId !== droneId) continue;
    }
    if (type && entry.type !== type) continue;
    if (startTime && entry.timestamp < startTime) continue;
    if (endTime && entry.timestamp > endTime) continue;
    results.push(entry);
  }
  return results;
}

function logAiRequest({ sessionId, userInput }) {
  const entry = {
    type: 'ai_request',
    sessionId,
    timestamp: Date.now(),
    userInput: userInput ? userInput.slice(0, 500) : '',
  };
  write(entry);
}

function logToolCall({ sessionId, toolName, toolParams, result, success, error }) {
  const entry = {
    type: 'tool_call',
    sessionId,
    timestamp: Date.now(),
    toolName,
    toolParams: sanitizeParams(toolParams),
    success: !!success,
    resultSummary: success ? summarizeResult(result) : undefined,
    error: error || undefined,
  };
  write(entry);
}

function logExecute({ sessionId, quoteId, tasks, results, diff }) {
  const entry = {
    type: 'execute',
    sessionId,
    timestamp: Date.now(),
    quoteId,
    affectedEntities: {
      drones: tasks.map(t => t.droneId),
      missions: results ? results.map(r => r.id) : [],
      quoteId,
    },
    costTotal: tasks.reduce((s, t) => s + (t.costDetail?.total || 0), 0),
    diff: diff || null,
    success: !diff,
  };
  write(entry);
}

function logAlert({ droneId, missionId, alertType, severity, message }) {
  const entry = {
    type: 'alert',
    droneId,
    missionId,
    timestamp: Date.now(),
    alertType,
    severity,
    message,
  };
  write(entry);
}

function logCancel({ sessionId, missionId, droneId, reason }) {
  const entry = {
    type: 'cancel',
    sessionId,
    missionId,
    droneId,
    timestamp: Date.now(),
    reason: reason || '用户取消',
  };
  write(entry);
}

function sanitizeParams(params) {
  if (!params) return null;
  const safe = {};
  for (const [key, value] of Object.entries(params)) {
    if (key.toLowerCase().includes('key') || key.toLowerCase().includes('token') || key.toLowerCase().includes('secret')) {
      safe[key] = '***';
    } else if (value === null || value === undefined) {
      safe[key] = value;
    } else if (typeof value === 'string' && value.length > 200) {
      safe[key] = value.slice(0, 200) + '...';
    } else if (typeof value === 'object') {
      safe[key] = '[object]';
    } else {
      safe[key] = value;
    }
  }
  return safe;
}

function summarizeResult(result) {
  if (result === null || result === undefined) return null;
  if (typeof result === 'string') return result.slice(0, 100);
  if (Array.isArray(result)) return `array[${result.length}]`;
  if (typeof result === 'object') {
    if (result.success !== undefined) return `success=${result.success}`;
    return 'object';
  }
  return String(result).slice(0, 100);
}

cleanupOldLogs();

module.exports = {
  write,
  query,
  logAiRequest,
  logToolCall,
  logExecute,
  logAlert,
  logCancel,
};
