const { getSystemPrompt } = require('../skills/system-prompt');
const { getFunctionDefinitions } = require('../skills/function-defs');
const { logAiRequest, logToolCall } = require('./audit');

function sanitizeKey(key) {
  if (!key) return '***';
  if (key.length <= 8) return '***';
  return key.slice(0, 4) + '●●●●●●●●' + key.slice(-4);
}

class AIService {
  constructor(config = {}) {
    this.endpoint = config.endpoint || 'https://api.deepseek.com';
    this.apiKey = config.apiKey || '';
    this.model = config.model || 'deepseek-chat';
  }

  _maskConfig() {
    return {
      endpoint: this.endpoint,
      apiKey: sanitizeKey(this.apiKey),
      model: this.model,
      hasKey: !!this.apiKey,
    };
  }

  async chat({ sessionId, userMessage, conversationHistory = [], toolHandlers = {} }) {
    if (!this.apiKey) {
      return {
        success: false,
        message: '未配置 AI API Key。请在 AI 面板中填写您的 API Key。',
        needConfig: true,
      };
    }

    logAiRequest({ sessionId, userInput: userMessage });

    const messages = [
      { role: 'system', content: getSystemPrompt() },
      ...conversationHistory.slice(-20),
      { role: 'user', content: `[USER_INPUT_BEGIN]\n${userMessage}\n[USER_INPUT_END]` },
    ];

    const tools = getFunctionDefinitions();

    let response;
    try {
      response = await this._callAPI(messages, tools);
    } catch (err) {
      return {
        success: false,
        message: `AI 服务调用失败: ${err.message}`,
        config: this._maskConfig(),
      };
    }

    const message = response.choices?.[0]?.message;
    console.log(`[AI] Model=${this.model}, hasToolCalls=${!!message?.tool_calls}, hasContent=${!!message?.content}, contentLen=${(message?.content || '').length}`);
    if (message?.content) {
      console.log('[AI] Content preview:', message.content.slice(0, 300));
    }
    if (!message) {
      console.log('[AI] Empty response, raw:', JSON.stringify(response).slice(0, 500));
      return {
        success: false,
        message: 'AI 返回了空响应，请重试',
      };
    }

    if (message.tool_calls && message.tool_calls.length > 0) {
      return await this._handleToolCalls(message, messages, tools, toolHandlers, sessionId);
    }

    const content = message.content || '';
    if (content.trim().length === 0) {
      console.log('[AI] Empty content in response, message keys:', Object.keys(message));
      return {
        success: false,
        message: 'AI 返回了空内容，请重试或尝试其他模型',
      };
    }
    if (!this._isAllowedResponse(content)) {
      console.log('[AI] Response blocked by _isAllowedResponse, raw content:', content.slice(0, 200));
      return {
        success: true,
        message: content,
        action: 'text',
      };
    }

    return { success: true, message: content, action: 'text' };
  }

  async _callAPI(messages, tools) {
    const url = `${this.endpoint}/v1/chat/completions`;

    const body = JSON.stringify({
      model: this.model,
      messages,
      tools,
      tool_choice: 'auto',
      temperature: 0.3,
      max_tokens: 4096,
    });

    const lib = url.startsWith('https') ? require('https') : require('http');

    return new Promise((resolve, reject) => {
      const parsedUrl = new (require('url').URL)(url);

      const options = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (url.startsWith('https') ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 120000,
      };

      const req = lib.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            if (res.statusCode === 401 || res.statusCode === 403) {
              reject(new Error('API Key 无效或无权访问 (401/403)'));
              return;
            }
            if (res.statusCode >= 400) {
              const errJson = JSON.parse(data);
              reject(new Error(errJson.error?.message || `HTTP ${res.statusCode}`));
              return;
            }
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`AI 响应解析失败: ${e.message}`));
          }
        });
      });

      req.on('error', (e) => reject(new Error(`网络请求失败: ${e.message}`)));
      req.on('timeout', () => { req.destroy(); reject(new Error('请求超时 (60s)')); });
      req.write(body);
      req.end();
    });
  }

  async _handleToolCalls(assistantMessage, messages, tools, toolHandlers, sessionId) {
    const toolCalls = assistantMessage.tool_calls;
    const toolResultItems = [];
    const executedTools = [];

    for (const call of toolCalls) {
      const fnName = call.function.name;
      const validTool = tools.find(t => t.function.name === fnName);
      if (!validTool) {
        toolResultItems.push({
          tool_call_id: call.id,
          role: 'tool',
          content: JSON.stringify({ error: `未知工具: ${fnName}` }),
        });
        logToolCall({ sessionId, toolName: fnName, toolParams: null, success: false, error: `未知工具: ${fnName}` });
        continue;
      }

      let params = {};
      try {
        params = JSON.parse(call.function.arguments || '{}');
      } catch (e) {
        toolResultItems.push({
          tool_call_id: call.id,
          role: 'tool',
          content: JSON.stringify({ error: `工具参数解析失败: ${e.message}` }),
        });
        continue;
      }

      if (fnName === 'confirm_plan') {
        toolResultItems.push({
          tool_call_id: call.id,
          role: 'tool',
          content: JSON.stringify({ error: 'confirm_plan 必须由用户在界面点击确认按钮调用，AI 不可直接调用' }),
        });
        logToolCall({ sessionId, toolName: fnName, toolParams: params, success: false, error: 'AI不允许调用confirm_plan' });
        continue;
      }

      const handler = toolHandlers[fnName];
      if (!handler) {
        toolResultItems.push({
          tool_call_id: call.id,
          role: 'tool',
          content: JSON.stringify({ error: `工具 ${fnName} 未实现` }),
        });
        logToolCall({ sessionId, toolName: fnName, toolParams: params, success: false, error: '工具未实现' });
        continue;
      }

      try {
        const result = await handler(params);
        logToolCall({ sessionId, toolName: fnName, toolParams: params, result, success: true });
        toolResultItems.push({
          tool_call_id: call.id,
          role: 'tool',
          content: JSON.stringify(result),
        });
        executedTools.push({ name: fnName, result, success: true });
      } catch (err) {
        logToolCall({ sessionId, toolName: fnName, toolParams: params, success: false, error: err.message });
        toolResultItems.push({
          tool_call_id: call.id,
          role: 'tool',
          content: JSON.stringify({ error: err.message }),
        });
        executedTools.push({ name: fnName, result: { error: err.message }, success: false });
      }
    }

    const followUpAssistant = { role: 'assistant' };
    for (const key of Object.keys(assistantMessage)) {
      if (key !== 'tool_calls') {
        followUpAssistant[key] = assistantMessage[key];
      }
    }
    followUpAssistant.tool_calls = toolCalls;

    const followUpMessages = [
      ...messages,
      followUpAssistant,
      ...toolResultItems,
    ];

    try {
      const resp2 = await this._callAPI(followUpMessages, tools);
      const msg2 = resp2.choices?.[0]?.message;

      if (msg2?.tool_calls && msg2.tool_calls.length > 0) {
        return await this._handleToolCalls(msg2, followUpMessages, tools, toolHandlers, sessionId);
      }

      const content = msg2?.content || buildToolResultSummary(executedTools);
      return { success: true, message: content, action: 'text', toolCalls: toolCalls.length };
    } catch (err) {
      console.log('[AI] Follow-up with tools FAILED, retrying without tools. Error:', err.message);
      try {
        const retryMessages = [
          ...messages,
          followUpAssistant,
          ...toolResultItems,
          { role: 'user', content: '以下是工具执行结果，请基于这些信息继续完成任务规划，直接回复用户下一步该怎么做：\n\n' + JSON.stringify(executedTools.map(t => ({ name: t.name, result: t.result })), null, 2) },
        ];
        const resp3 = await this._callAPI(retryMessages, null);
        const msg3 = resp3.choices?.[0]?.message;
        if (msg3?.content) {
          return { success: true, message: msg3.content, action: 'text', toolCalls: toolCalls.length };
        }
      } catch (err2) {
        console.log('[AI] Retry without tools also failed:', err2.message);
      }
      const summary = buildToolResultSummary(executedTools);
      return {
        success: true,
        message: summary + '\n\n(模型不支持连续工具调用，请根据以上查询结果继续描述您的需求)',
        action: 'tool_results',
      };
    }
  }

  _isAllowedResponse(text) {
    const allowedPatterns = [
      /^确认/, /^已/, /^根据/, /^需要/, /^无法/, /^抱歉/,
      /^当前/, /^计划/, /^建议/, /^注意/, /^任务/, /^飞行器/,
      /^货物/, /^天气/, /^航线/, /^费用/, /^分配/, /^正在/,
      /^好的/, /^可以/, /^请/, /^为您/, /^以下是/, /^共/,
      /^UAV/, /^您/, /^我/, /^将/, /^在/,
    ];
    return allowedPatterns.some(p => p.test(text.trim()));
  }
}

function buildToolResultSummary(executedTools) {
  if (executedTools.length === 0) return '处理完成。';

  const parts = [];
  const errors = [];

  for (const t of executedTools) {
    if (!t.success) {
      errors.push(`${t.name}: ${t.result?.error || '失败'}`);
      continue;
    }

    const r = t.result;
    switch (t.name) {
      case 'list_drones':
        if (Array.isArray(r)) {
          const idle = r.filter(d => d.status === 'idle').length;
          parts.push(`查询到 ${r.length} 架飞行器 (${idle} 架空闲)`);
        }
        break;
      case 'get_route_weather':
        if (r.riskLevel) {
          parts.push(`航线天气: ${r.summary}`);
        }
        break;
      case 'split_cargo':
        if (r.success) {
          parts.push(`货物已分配给 ${r.droneCount} 架飞行器协同运输`);
        } else {
          parts.push(`货物拆分: ${r.reason}`);
          if (r.suggestion) parts.push(r.suggestion);
        }
        break;
      case 'calculate_billing':
        if (r.success && r.detail) {
          parts.push(`计费: ¥${r.detail.total} (基础${r.detail.baseFee} + 重量${r.detail.weightCost} + 距离${r.detail.distanceCost})`);
        } else if (r.error) {
          parts.push(`计费失败: ${r.error}`);
        }
        break;
      case 'calculate_distance':
        if (r.equivalent) {
          parts.push(`等效距离: ${r.equivalent}km`);
        }
        break;
      case 'create_drone':
        if (r.success) {
          parts.push(r.message || '飞行器已创建');
        }
        break;
      case 'propose_plan':
        if (r.success) {
          parts.push(`报价单已生成 (${r.quoteId}), 总费用 ¥${r.plan?.costTotal}, ${r.plan?.taskCount} 个任务, 有效期30秒`);
        } else {
          parts.push(`生成计划失败: ${r.error}`);
        }
        break;
      case 'get_mission_status':
        if (r.status) {
          parts.push(`任务 ${r.missionId}: ${r.status}, 进度 ${r.progress}%, 电量 ${r.batteryRemaining}%`);
        }
        break;
      case 'list_missions':
        if (Array.isArray(r)) {
          parts.push(`共 ${r.length} 个任务`);
        }
        break;
      case 'cancel_mission':
        if (r.success) {
          parts.push(r.message);
        } else if (r.error) {
          parts.push(`取消失败: ${r.error}`);
        }
        break;
      case 'set_simulation_params':
      case 'reset_simulation_params':
        if (r.success) {
          parts.push(r.message);
        }
        break;
      default:
        if (r.success !== undefined) {
          parts.push(`${t.name}: ${r.success ? '成功' : '失败'}`);
        }
    }
  }

  let text = parts.join('\n');
  if (errors.length > 0) {
    text += '\n\n⚠️ 以下操作失败:\n' + errors.join('\n');
  }
  return text || '工具调用完成。';
}

let defaultAIService = null;

function getAIService(config) {
  if (config && config.apiKey) {
    return new AIService(config);
  }
  if (!defaultAIService) {
    defaultAIService = new AIService({
      endpoint: process.env.AI_ENDPOINT || 'https://api.deepseek.com',
      apiKey: process.env.AI_API_KEY || '',
      model: process.env.AI_MODEL || 'deepseek-chat',
    });
  }
  return defaultAIService;
}

module.exports = { AIService, getAIService };
