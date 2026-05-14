import { Drawer, Descriptions, Progress, Statistic, Tag, Row, Col, Divider } from 'antd';
import { ThunderboltOutlined, EnvironmentOutlined, DashboardOutlined } from '@ant-design/icons';
import type { Drone, Mission, Telemetry } from '../../types';

interface Props {
  open: boolean;
  drone: Drone | null;
  telemetry: Telemetry | null;
  mission: Mission | null;
  onClose: () => void;
}

const phaseMap: Record<string, { color: string; text: string }> = {
  takeoff: { color: 'orange', text: '起飞爬升' },
  cruise: { color: 'blue', text: '巡航中' },
  landing: { color: 'purple', text: '降落中' },
  completed: { color: 'green', text: '已完成' },
};

function ForceBar({ label, value, maxForce, color }: { label: string; value: number; maxForce: number; color: string }) {
  const pct = maxForce > 0 ? Math.min(100, Math.abs(value) / maxForce * 100) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6, fontSize: 12 }}>
      <span style={{ width: 80, color: '#666' }}>{label}</span>
      <div style={{ flex: 1, background: '#f0f0f0', borderRadius: 4, height: 10, margin: '0 8px' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 4, transition: 'width 0.3s' }} />
      </div>
      <span style={{ width: 70, textAlign: 'right', fontFamily: 'monospace' }}>
        {value >= 0 ? '+' : ''}{value.toFixed(1)} N
      </span>
    </div>
  );
}

export function MonitorDrawer({ open, drone, telemetry, mission, onClose }: Props) {
  if (!drone) return null;

  const f = telemetry?.forces;
  const p = telemetry?.power;
  const m = telemetry?.mission;
  const maxForce = f ? Math.max(Math.abs(f.thrust), Math.abs(f.drag), Math.abs(f.windResistance), Math.abs(f.net), 1) : 20;

  return (
    <Drawer
      title={`🚁 飞行器实时监控`}
      placement="right"
      width={360}
      open={open}
      onClose={onClose}
    >
      <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>{drone.name}</div>
      <div style={{ color: '#666', fontSize: 12, marginBottom: 8 }}>{drone.model}</div>
      {telemetry && (
        <Tag color={phaseMap[telemetry.phase]?.color || 'default'}>
          {phaseMap[telemetry.phase]?.text || telemetry.phase}
        </Tag>
      )}
      <Divider style={{ margin: '10px 0' }} />

      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>📍 位置与姿态</div>
      <Descriptions size="small" column={2} bordered>
        <Descriptions.Item label="经度">{telemetry?.position.lng.toFixed(4) || drone.currentPosition.lng.toFixed(4)}</Descriptions.Item>
        <Descriptions.Item label="纬度">{telemetry?.position.lat.toFixed(4) || drone.currentPosition.lat.toFixed(4)}</Descriptions.Item>
        <Descriptions.Item label="高度">{telemetry?.position.alt.toFixed(1) || '0'} m</Descriptions.Item>
        <Descriptions.Item label="航向角">{telemetry?.heading.toFixed(1) || '—'}°</Descriptions.Item>
      </Descriptions>

      <Divider style={{ margin: '10px 0' }} />
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>🚀 运动状态</div>
      <Row gutter={12}>
        <Col span={8}>
          <Statistic title="瞬时速度" value={telemetry?.velocity || 0} suffix="km/h" valueStyle={{ fontSize: 20 }} />
        </Col>
        <Col span={8}>
          <Statistic title="加速度" value={telemetry?.acceleration || 0} suffix="m/s²" precision={2} valueStyle={{ fontSize: 20 }} />
        </Col>
        <Col span={8}>
          <Statistic title="飞行阶段" value={telemetry ? (phaseMap[telemetry.phase]?.text || telemetry.phase) : '—'}
            valueStyle={{ fontSize: 16 }} />
        </Col>
      </Row>

      <Divider style={{ margin: '10px 0' }} />
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>💨 受力分析 (N)</div>
      {f ? (
        <div>
          <ForceBar label="推力" value={f.thrust} maxForce={maxForce} color="#52c41a" />
          <ForceBar label="空气阻力" value={-f.drag} maxForce={maxForce} color="#f5222d" />
          <ForceBar label="风力阻力" value={-f.windResistance} maxForce={maxForce} color="#fa8c16" />
          <ForceBar label="重力分量" value={-f.gravityComponent} maxForce={maxForce} color="#722ed1" />
          <Divider style={{ margin: '4px 0' }} dashed />
          <ForceBar label="净力" value={f.net} maxForce={maxForce} color={f.net >= 0 ? '#1890ff' : '#f5222d'} />
        </div>
      ) : (
        <div style={{ color: '#999', fontSize: 12 }}>等待模拟数据...</div>
      )}

      <Divider style={{ margin: '10px 0' }} />
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>⚡ 能效</div>
      <Row gutter={12}>
        <Col span={12}>
          <Statistic title="瞬时功耗" value={p?.instantaneous || 0} suffix="W" precision={0} valueStyle={{ fontSize: 18 }} />
        </Col>
        <Col span={12}>
          <Statistic title="剩余续航" value={p?.remainingFlightTime || 0} suffix="h" precision={2} valueStyle={{ fontSize: 18 }} />
        </Col>
      </Row>
      <div style={{ marginTop: 8 }}>
        <div style={{ fontSize: 12, color: '#666', marginBottom: 2 }}>
          剩余电量 <ThunderboltOutlined />
        </div>
        <Progress
          percent={p?.batteryRemaining || (drone.batteryCapacity > 0 ? 100 : 0)}
          strokeColor={{ '0%': '#52c41a', '50%': '#faad14', '100%': '#f5222d' }}
          format={(pct) => `${pct?.toFixed(1)}%`}
        />
        <div style={{ fontSize: 11, color: '#999' }}>剩余 {p?.batteryWh || drone.batteryCapacity} Wh</div>
      </div>

      <Divider style={{ margin: '10px 0' }} />
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>📦 任务进度</div>
      <Row gutter={12}>
        <Col span={12}>
          <Statistic title="负载" value={m?.cargoWeight || mission?.cargoWeight || 0}
            suffix={`/ ${drone.maxPayload} kg`} valueStyle={{ fontSize: 16 }} />
        </Col>
        <Col span={12}>
          <Statistic title="ETA" value={m?.eta ? new Date(m.eta).toLocaleTimeString() : '—'} valueStyle={{ fontSize: 16 }} />
        </Col>
      </Row>
      <div style={{ marginTop: 8 }}>
        <Progress percent={m?.progress || 0} size="small"
          format={() => `${(m?.flownDistance || 0).toFixed(1)} / ${(m?.totalDistance || 0).toFixed(1)} km`} />
      </div>

      <Divider style={{ margin: '10px 0' }} />
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>🌍 环境</div>
      {telemetry?.environment ? (() => {
        const env = telemetry.environment;
        return (
        <Descriptions size="small" column={2} bordered>
          <Descriptions.Item label="温度">🌡 {env.temperature}°C</Descriptions.Item>
          <Descriptions.Item label="湿度">💧 {env.humidity}%</Descriptions.Item>
          <Descriptions.Item label="天气">{env.weather}</Descriptions.Item>
          <Descriptions.Item label="EMI">{env.emiLevel}</Descriptions.Item>
          <Descriptions.Item label="风速">💨 {env.windSpeed} m/s</Descriptions.Item>
          <Descriptions.Item label="空气密度">{(1.293 * (273.15 / (273.15 + env.temperature))).toFixed(2)} kg/m³</Descriptions.Item>
        </Descriptions>
        );
      })() : (
        <div style={{ color: '#999', fontSize: 12 }}>等待数据...</div>
      )}
    </Drawer>
  );
}
