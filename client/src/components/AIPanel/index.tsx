import { useState, useEffect, useRef, useCallback } from 'react';
import { Input, Button, Space, Typography, Collapse, message as antMsg, Tag, Dropdown, Modal, Table, Select } from 'antd';
import { SendOutlined, RobotOutlined, UserOutlined, SettingOutlined, CheckCircleOutlined, CloseCircleOutlined, WarningOutlined, PlusOutlined, HistoryOutlined, DeleteOutlined, FileTextOutlined } from '@ant-design/icons';
import type { AIMessage, AIConfig, AlertEvent } from '../../types';
import { api } from '../../api';
import './AIPanel.css';

const { TextArea } = Input;
const { Text } = Typography;

const DISCLAIMER_KEY = 'ai_disclaimer_accepted';
const STORAGE_CONFIG_KEY = 'ai_config';
const STORAGE_CONVOS_KEY = 'ai_conversations';

interface Conversation {
  id: string;
  title: string;
  messages: AIMessage[];
  createdAt: number;
  updatedAt: number;
}

interface Props {
  alerts: AlertEvent[];
  onMissionCreated?: () => void;
}

function generateId() {
  return `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadConfig(): AIConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveConfig(config: AIConfig) {
  localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
}

function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_CONVOS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveConversations(convos: Conversation[]) {
  try {
    const arr = convos.slice(-20);
    localStorage.setItem(STORAGE_CONVOS_KEY, JSON.stringify(arr));
  } catch { }
}

export function AIPanel({ alerts, onMissionCreated }: Props) {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeConvId, setActiveConvId] = useState<string>(() => {
    const saved = loadConversations();
    return saved.length > 0 ? saved[saved.length - 1].id : '';
  });

  const activeConv = conversations.find(c => c.id === activeConvId);
  const messages = activeConv ? activeConv.messages : [];

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(() => {
    return localStorage.getItem(DISCLAIMER_KEY) !== 'true';
  });

  const [config, setConfig] = useState<AIConfig>(() => {
    return loadConfig() || { endpoint: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat' };
  });

  const [configOpen, setConfigOpen] = useState(!loadConfig()?.apiKey);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logData, setLogData] = useState<any[]>([]);
  const [logType, setLogType] = useState<string>('');
  const [logLoading, setLogLoading] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<any>(null);
  const lastAlertRef = useRef<string>('');

  const persistConvos = useCallback((convos: Conversation[]) => {
    setConversations(convos);
    saveConversations(convos);
  }, []);

  const updateMessages = useCallback((newMessages: AIMessage[]) => {
    setConversations(prev => {
      const next = prev.map(c => {
        if (c.id !== activeConvId) return c;
        return { ...c, messages: newMessages, updatedAt: Date.now(), title: getConversationTitle(newMessages) };
      });
      if (!next.find(c => c.id === activeConvId)) {
        const newConv: Conversation = {
          id: activeConvId,
          title: getConversationTitle(newMessages),
          messages: newMessages,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        next.push(newConv);
      }
      saveConversations(next);
      return next;
    });
  }, [activeConvId]);

  const handleNewConversation = () => {
    const newId = generateId();
    const newConv: Conversation = {
      id: newId,
      title: '新对话',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const next = [...conversations, newConv];
    persistConvos(next);
    setActiveConvId(newId);
    setInput('');
  };

  const handleDeleteConversation = (convId: string) => {
    const next = conversations.filter(c => c.id !== convId);
    persistConvos(next);
    if (convId === activeConvId) {
      setActiveConvId(next.length > 0 ? next[next.length - 1].id : generateId());
    }
  };

  const handleSwitchConversation = (convId: string) => {
    setActiveConvId(convId);
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!loading) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [loading]);

  useEffect(() => {
    if (alerts.length > 0) {
      const latestAlert = alerts[alerts.length - 1];
      const alertKey = `${latestAlert.type}-${latestAlert.timestamp}`;
      if (alertKey !== lastAlertRef.current) {
        lastAlertRef.current = alertKey;
        const alertMsg: AIMessage = {
          id: `alert-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ 异常告警: ${latestAlert.message}`,
          timestamp: Date.now(),
        };
        setConversations(prev => {
          const next = prev.map(c => {
            if (c.id !== activeConvId) return c;
            return { ...c, messages: [...c.messages, alertMsg], updatedAt: Date.now() };
          });
          saveConversations(next);
          return next;
        });
      }
    }
  }, [alerts, activeConvId]);

  const acceptDisclaimer = () => {
    localStorage.setItem(DISCLAIMER_KEY, 'true');
    setShowDisclaimer(false);
    if (!activeConvId || !conversations.find(c => c.id === activeConvId)) {
      handleNewConversation();
    }
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || loading) return;

    if (!activeConvId || !conversations.find(c => c.id === activeConvId)) {
      handleNewConversation();
      setTimeout(() => {
        setInput(text);
      }, 50);
      return;
    }

    const userMsg: AIMessage = { id: `u-${Date.now()}`, role: 'user', content: text, timestamp: Date.now() };
    const newMessages = [...messages, userMsg];
    updateMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const history = newMessages.map(m => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

      const response = await api.aiChat({
        sessionId: activeConvId,
        message: text,
        history,
        config: config.apiKey ? config : undefined,
      });

      const assistantMsg: AIMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: response.message,
        timestamp: Date.now(),
      };

      if (response.message && /Q-\d+-[a-f0-9]+/.test(response.message)) {
        const quoteMatch = response.message.match(/Q-\d+-[a-f0-9]+/);
        if (quoteMatch) {
          assistantMsg.quoteId = quoteMatch[0];
        }
      }

      const finalMessages = [...newMessages, assistantMsg];
      updateMessages(finalMessages);
    } catch (err: any) {
      const errMsg: AIMessage = {
        id: `e-${Date.now()}`,
        role: 'assistant',
        content: `出错了: ${err.message}`,
        timestamp: Date.now(),
      };
      updateMessages([...newMessages, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (quoteId: string) => {
    if (!quoteId) return;
    setLoading(true);
    try {
      const result = await api.aiConfirm({ quoteId, sessionId: activeConvId });
      const msg: AIMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: `✅ ${result.message || '任务已启动'}`,
        timestamp: Date.now(),
      };
      updateMessages([...messages, msg]);
      onMissionCreated?.();
    } catch (err: any) {
      const errMsg: AIMessage = {
        id: `e-${Date.now()}`,
        role: 'assistant',
        content: `确认失败: ${err.message}`,
        timestamp: Date.now(),
      };
      updateMessages([...messages, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSaveConfig = () => {
    try {
      saveConfig(config);
      setConfigOpen(false);
      antMsg.success('AI 配置已保存');
    } catch {
      antMsg.error('保存配置失败，请检查浏览器存储空间');
    }
  };

  const handleOpenLogs = async () => {
    setLogModalOpen(true);
    setLogLoading(true);
    try {
      const url = logType ? `/api/ai/audit?type=${logType}` : '/api/ai/audit';
      const res = await fetch(url);
      const data = await res.json();
      setLogData(data);
    } catch {
      setLogData([]);
    } finally {
      setLogLoading(false);
    }
  };

  const handleLogTypeChange = async (value: string) => {
    setLogType(value);
    setLogLoading(true);
    try {
      const url = value ? `/api/ai/audit?type=${value}` : '/api/ai/audit';
      const res = await fetch(url);
      const data = await res.json();
      setLogData(data);
    } catch {
      setLogData([]);
    } finally {
      setLogLoading(false);
    }
  };

  const maskKey = (key: string) => {
    if (!key) return '(未设置)';
    return key.slice(0, 4) + '●●●●●●●●' + key.slice(-4);
  };

  const historyMenuItems = conversations
    .filter(c => c.id !== activeConvId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 10)
    .map(c => ({
      key: c.id,
      label: (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {c.title}
          </span>
          <DeleteOutlined
            onClick={(e) => {
              e.stopPropagation();
              handleDeleteConversation(c.id);
            }}
            style={{ color: '#ff4d4f', fontSize: 12 }}
          />
        </div>
      ),
      onClick: () => handleSwitchConversation(c.id),
    }));

  if (showDisclaimer) {
    return (
      <div className="ai-disclaimer">
        <div className="ai-disclaimer-box">
          <h4><WarningOutlined /> 使用须知</h4>
          <ul>
            <li>您自行提供的 AI API Key，Token 费用自理</li>
            <li>您的 AI 做出的调度决策，执行后果由您承担</li>
            <li>本平台为仿真工具，不对任何真实飞行任务负责</li>
            <li>严禁用于违法违规场景</li>
          </ul>
          <Space style={{ marginTop: 12 }}>
            <Button type="primary" onClick={acceptDisclaimer}>我已阅读并同意</Button>
          </Space>
        </div>
      </div>
    );
  }

  return (
    <div className="ai-panel">
      <Collapse
        activeKey={configOpen ? ['config'] : []}
        onChange={(keys) => setConfigOpen(keys.includes('config'))}
        size="small"
        style={{ marginBottom: 8, flexShrink: 0 }}
        items={[{
          key: 'config',
          label: <span><SettingOutlined /> API 配置 {config.apiKey ? `(${maskKey(config.apiKey)})` : '(未设置)'}</span>,
          children: (
            <div className="ai-config-form">
              <div className="ai-config-item">
                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 2 }}>API 地址</Text>
                <Input
                  size="small"
                  value={config.endpoint}
                  onChange={e => setConfig({ ...config, endpoint: e.target.value })}
                  placeholder="https://api.deepseek.com"
                />
              </div>
              <div className="ai-config-item">
                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 2 }}>API Key</Text>
                <Input.Password
                  size="small"
                  value={config.apiKey}
                  onChange={e => setConfig({ ...config, apiKey: e.target.value })}
                  placeholder="sk-..."
                />
              </div>
              <div className="ai-config-item">
                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 2 }}>模型</Text>
                <Input
                  size="small"
                  value={config.model}
                  onChange={e => setConfig({ ...config, model: e.target.value })}
                  placeholder="deepseek-chat"
                />
              </div>
              <Button type="primary" size="small" onClick={handleSaveConfig} style={{ marginTop: 4 }}>
                保存配置
              </Button>
            </div>
          ),
        }]}
      />

      <div className="ai-toolbar">
        <span className="ai-conv-title">{activeConv?.title || '新对话'}</span>
        <Space size={4}>
          <Button size="small" icon={<FileTextOutlined />} onClick={handleOpenLogs}>日志</Button>
          <Dropdown menu={{ items: historyMenuItems }} trigger={['click']} placement="bottomRight">
            <Button size="small" icon={<HistoryOutlined />} disabled={historyMenuItems.length === 0}>
              历史
            </Button>
          </Dropdown>
          <Button size="small" icon={<PlusOutlined />} onClick={handleNewConversation}>
            新建
          </Button>
        </Space>
      </div>

      <div className="ai-chat-area">
        {messages.length === 0 && (
          <div className="ai-empty">
            <RobotOutlined style={{ fontSize: 40, color: '#bbb' }} />
            <p>AI 物流调度助手</p>
            <Text type="secondary" style={{ fontSize: 12 }}>
              试试说："帮我把80kg货物从国贸运到中关村"
            </Text>
          </div>
        )}

        {messages.map(msg => (
          <div key={msg.id} className={`ai-msg ${msg.role}`}>
            <div className="ai-msg-icon">
              {msg.role === 'user' ? <UserOutlined /> : <RobotOutlined />}
            </div>
            <div className="ai-msg-content">
              <div className="ai-msg-text">
                {renderMessageContent(msg.content)}
              </div>
              {msg.quoteId && (
                <Space style={{ marginTop: 8 }}>
                  <Button
                    type="primary"
                    size="small"
                    icon={<CheckCircleOutlined />}
                    onClick={() => handleConfirm(msg.quoteId!)}
                    loading={loading}
                  >
                    确认执行
                  </Button>
                  <Button
                    size="small"
                    icon={<CloseCircleOutlined />}
                    onClick={() => {
                      const updatedMsgs = messages.filter(m => m.id !== msg.id);
                      updatedMsgs.push({
                        id: `a-${Date.now()}`, role: 'assistant',
                        content: '已取消执行计划。', timestamp: Date.now(),
                      });
                      updateMessages(updatedMsgs);
                    }}
                  >
                    取消
                  </Button>
                </Space>
              )}
              <div className="ai-msg-time">
                {new Date(msg.timestamp).toLocaleTimeString()}
              </div>
            </div>
          </div>
        ))}

        {loading && (
          <div className="ai-msg assistant">
            <div className="ai-msg-icon"><RobotOutlined /></div>
            <div className="ai-msg-content">
              <div className="ai-msg-loading">思考中...</div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="ai-input-area">
        <TextArea
          ref={inputRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="输入物流需求，如：把80kg货物从国贸运到中关村"
          rows={2}
          disabled={loading}
        />
        <Button
          type="primary"
          icon={<SendOutlined />}
          onClick={handleSend}
          loading={loading}
          disabled={!input.trim()}
          style={{ marginTop: 4, width: '100%' }}
        >
          发送 (Enter)
        </Button>
      </div>

      <Modal
        title="审计日志"
        open={logModalOpen}
        onCancel={() => setLogModalOpen(false)}
        width={680}
        footer={null}
        destroyOnClose
      >
        <Space style={{ marginBottom: 12 }}>
          <Select
            value={logType}
            onChange={handleLogTypeChange as any}
            allowClear
            placeholder="全部类型"
            size="small"
            style={{ width: 130 }}
            options={[
              { label: '全部', value: '' },
              { label: 'AI请求', value: 'ai_request' },
              { label: '工具调用', value: 'tool_call' },
              { label: '任务执行', value: 'execute' },
              { label: '异常告警', value: 'alert' },
              { label: '取消', value: 'cancel' },
            ]}
          />
          <Text type="secondary" style={{ fontSize: 12 }}>共 {logData.length} 条 (最近500条)</Text>
        </Space>
        <Table
          dataSource={logData}
          rowKey={(r: any) => r.id || r.timestamp || Math.random()}
          loading={logLoading}
          size="small"
          pagination={{ pageSize: 20, size: 'small' }}
          columns={[
            {
              title: '时间',
              dataIndex: 'timestamp',
              width: 160,
              render: (v: number) => v ? new Date(v).toLocaleString() : '-',
            },
            {
              title: '类型',
              dataIndex: 'type',
              width: 80,
              render: (v: string) => {
                const colors: Record<string, string> = {
                  ai_request: 'blue', tool_call: 'green', execute: 'orange', alert: 'red', cancel: 'default',
                };
                return <Tag color={colors[v] || 'default'}>{v}</Tag>;
              },
            },
            {
              title: '详情',
              dataIndex: 'toolName',
              render: (_: any, r: any) => {
                if (r.type === 'ai_request') return <Text type="secondary" style={{ fontSize: 12 }}>{r.userInput}</Text>;
                if (r.type === 'tool_call') return <Text style={{ fontSize: 12 }}>{r.toolName} {r.success ? '✅' : '❌'} {r.error || ''}</Text>;
                if (r.type === 'execute' || r.type === 'cancel') {
                  const drones = r.affectedEntities?.drones?.join(', ') || '';
                  const missions = r.affectedEntities?.missions?.join(', ') || '';
                  return <Text style={{ fontSize: 12 }}>{drones ? `飞行器: ${drones}` : ''} {missions ? `任务: ${missions}` : ''} {r.costTotal ? `费用: ¥${r.costTotal}` : ''}</Text>;
                }
                if (r.type === 'alert') return <Text style={{ fontSize: 12 }}>{r.alertType}: {r.message}</Text>;
                return '-';
              },
            },
          ]}
        />
      </Modal>
    </div>
  );
}

function getConversationTitle(messages: AIMessage[]): string {
  const firstUser = messages.find(m => m.role === 'user');
  if (!firstUser) return '新对话';
  const text = firstUser.content.replace(/\n/g, ' ').trim();
  return text.length > 20 ? text.slice(0, 20) + '...' : text;
}

function renderMessageContent(content: string) {
  const lines = content.split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    const elements = parts.map((part, j) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={j}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={j}>{part.slice(1, -1)}</code>;
      }
      return <span key={j}>{part}</span>;
    });
    return <div key={i}>{elements}</div>;
  });
}
