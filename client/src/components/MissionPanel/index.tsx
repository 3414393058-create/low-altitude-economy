import { useState } from 'react';
import { Form, Select, InputNumber, Button, Card, Divider, Tag, message, Space } from 'antd';
import { SendOutlined, CalculatorOutlined, EnvironmentOutlined, CloseOutlined } from '@ant-design/icons';
import type { Drone, Mission, Position, Environment } from '../../types';
import { api } from '../../api';
import { CostModal } from '../CostModal';

interface Props {
  drones: Drone[];
  startPoint: Position | null;
  endPoint: Position | null;
  onSetMapMode: (mode: 'view' | 'pick-start' | 'pick-end') => void;
  onStartPointChange: (p: Position | null) => void;
  onEndPointChange: (p: Position | null) => void;
  onMissionCreated: (mission: Mission) => void;
  onStartSimulation: (missionId: string) => void;
  onMissionDeleted: () => void;
  missions: Mission[];
}

const weatherOptions = ['晴', '小雨', '大雨', '雪', '雾', '雷暴'];
const emiOptions = ['无', '低', '中', '高'];

export function MissionPanel({
  drones, startPoint, endPoint, onSetMapMode, onStartPointChange,
  onEndPointChange, onMissionCreated, onStartSimulation, onMissionDeleted, missions,
}: Props) {
  const [form] = Form.useForm();
  const [billingResult, setBillingResult] = useState<any>(null);
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [pendingMission, setPendingMission] = useState<any>(null);
  const [calculating, setCalculating] = useState(false);

  const activeMissionDroneIds = new Set(
    missions.filter(m => m.status === 'pending' || m.status === 'in-progress').map(m => m.droneId)
  );
  const availableDrones = drones.filter(d => d.status === 'idle' && !activeMissionDroneIds.has(d.id));

  const handleCalculate = async () => {
    try {
      const values = await form.validateFields();
      if (!startPoint || !endPoint) {
        message.warning('请在地图上点选起点和终点');
        return;
      }
      setCalculating(true);
      const env: Environment = {
        temperature: values.temperature ?? 25,
        humidity: values.humidity ?? 50,
        weather: values.weather ?? '晴',
        emiLevel: values.emiLevel ?? '无',
        windSpeed: values.windSpeed ?? 0,
        windDirection: values.windDirection ?? 0,
      };
      const result = await api.calculateBilling({
        droneId: values.droneId,
        cargoWeight: values.cargoWeight,
        origin: startPoint,
        destination: endPoint,
        requiredTime: values.requiredTime || 0,
        environment: env,
      });
      setBillingResult(result);
      setPendingMission({
        droneId: values.droneId,
        cargoWeight: values.cargoWeight,
        origin: startPoint,
        destination: endPoint,
        requiredTime: values.requiredTime || 0,
        environment: env,
      });
      setCostModalOpen(true);
    } catch (err: any) {
      message.error(err.message || '计费计算失败');
    } finally {
      setCalculating(false);
    }
  };

  const handleConfirmMission = async () => {
    if (!pendingMission) return;
    try {
      const mission = await api.createMission(pendingMission);
      setCostModalOpen(false);
      message.success('任务创建成功');
      onMissionCreated(mission);
      form.resetFields();
    } catch (err: any) {
      message.error(err.message || '创建失败');
    }
  };

  const handleStartMission = async (missionId: string) => {
    onStartSimulation(missionId);
  };

  const handleDeleteMission = async (missionId: string) => {
    try {
      await api.deleteMission(missionId);
      message.success('任务已删除');
      onMissionDeleted();
    } catch (err: any) {
      message.error(err.message || '删除失败');
    }
  };

  const handleRandomEnv = () => {
    const scenarios = [
      { temperature: 25, humidity: 50, weather: '晴', emiLevel: '无', windSpeed: 3, windDirection: 90 },
      { temperature: 38, humidity: 70, weather: '晴', emiLevel: '低', windSpeed: 5, windDirection: 180 },
      { temperature: -2, humidity: 90, weather: '雾', emiLevel: '中', windSpeed: 2, windDirection: 270 },
      { temperature: 30, humidity: 60, weather: '小雨', emiLevel: '无', windSpeed: 8, windDirection: 45 },
      { temperature: 15, humidity: 45, weather: '大雨', emiLevel: '高', windSpeed: 10, windDirection: 135 },
    ];
    const s = scenarios[Math.floor(Math.random() * scenarios.length)];
    form.setFieldsValue(s);
  };

  return (
    <div>
      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 12 }}>创建运输任务</div>
      <Form form={form} layout="vertical" size="small" initialValues={{
        temperature: 25, humidity: 50, weather: '晴', emiLevel: '无', windSpeed: 3, windDirection: 90
      }}>
        <Form.Item label="选择飞行器" name="droneId" rules={[{ required: true, message: '请选择飞行器' }]}>
          <Select placeholder="选择一架待命飞行器">
            {availableDrones.map(d => (
              <Select.Option key={d.id} value={d.id}>
                {d.name} ({d.model}, 载重{d.maxPayload}kg)
              </Select.Option>
            ))}
          </Select>
        </Form.Item>

        <Space style={{ width: '100%' }} size={12}>
          <Form.Item label="货物质量 (kg)" name="cargoWeight" rules={[{ required: true, message: '必填' }]} style={{ flex: 1 }}>
            <InputNumber min={0.1} step={0.5} style={{ width: '100%' }} placeholder="0.0" />
          </Form.Item>
          <Form.Item label="期望时间 (h)" name="requiredTime" style={{ flex: 1 }}>
            <InputNumber min={0} step={0.1} style={{ width: '100%' }} placeholder="可选" />
          </Form.Item>
        </Space>

        <Divider style={{ margin: '8px 0' }} />

        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>起终点设置</div>
        <Space direction="vertical" style={{ width: '100%' }} size={8}>
          <Button icon={<EnvironmentOutlined />} size="small"
            type={startPoint ? 'default' : 'primary'}
            onClick={() => onSetMapMode('pick-start')} block>
            {startPoint ? `起点: ${startPoint.lng.toFixed(4)}, ${startPoint.lat.toFixed(4)}` : '在地图上点选起点'}
          </Button>
          {startPoint && (
            <Button size="small" danger onClick={() => onStartPointChange(null)}>清除起点</Button>
          )}
          <Button icon={<EnvironmentOutlined />} size="small"
            type={endPoint ? 'default' : 'primary'}
            onClick={() => onSetMapMode('pick-end')} block>
            {endPoint ? `终点: ${endPoint.lng.toFixed(4)}, ${endPoint.lat.toFixed(4)}` : '在地图上点选终点'}
          </Button>
          {endPoint && (
            <Button size="small" danger onClick={() => onEndPointChange(null)}>清除终点</Button>
          )}
        </Space>

        <Divider style={{ margin: '8px 0' }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontWeight: 600, fontSize: 13 }}>环境参数</span>
          <Button size="small" onClick={handleRandomEnv}>🎲 随机生成</Button>
        </div>
        <Space style={{ width: '100%' }} size={8} wrap>
          <Form.Item label="温度 (°C)" name="temperature" style={{ width: 80 }}>
            <InputNumber style={{ width: '100%' }} size="small" />
          </Form.Item>
          <Form.Item label="湿度 (%)" name="humidity" style={{ width: 80 }}>
            <InputNumber min={0} max={100} style={{ width: '100%' }} size="small" />
          </Form.Item>
          <Form.Item label="天气" name="weather" style={{ width: 80 }}>
            <Select size="small">{weatherOptions.map(w => <Select.Option key={w} value={w}>{w}</Select.Option>)}</Select>
          </Form.Item>
          <Form.Item label="电磁干扰" name="emiLevel" style={{ width: 90 }}>
            <Select size="small">{emiOptions.map(e => <Select.Option key={e} value={e}>{e}</Select.Option>)}</Select>
          </Form.Item>
          <Form.Item label="风速 (m/s)" name="windSpeed" style={{ width: 85 }}>
            <InputNumber min={0} style={{ width: '100%' }} size="small" />
          </Form.Item>
          <Form.Item label="风向 (°)" name="windDirection" style={{ width: 85 }}>
            <InputNumber min={0} max={360} style={{ width: '100%' }} size="small" />
          </Form.Item>
        </Space>

        <Button type="primary" icon={<CalculatorOutlined />} block size="large"
          onClick={handleCalculate} loading={calculating} style={{ marginTop: 12 }}>
          计算费用
        </Button>
      </Form>

      <Divider style={{ margin: '12px 0 8px' }} />
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>历史任务</div>
      {missions.length === 0 ? (
        <div style={{ color: '#999', fontSize: 12 }}>暂无任务记录</div>
      ) : (
        missions.map(m => (
          <Card key={m.id} size="small" style={{ marginBottom: 6 }}
            extra={<Button size="small" type="text" danger icon={<CloseOutlined />} onClick={() => handleDeleteMission(m.id)} />}
          >
            <div style={{ fontSize: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{m.droneId}</span>
                <Tag color={m.status === 'completed' ? 'green' : m.status === 'in-progress' ? 'blue' : 'default'}>
                  {m.status === 'completed' ? '已完成' : m.status === 'in-progress' ? '进行中' : '待执行'}
                </Tag>
              </div>
              <div style={{ color: '#666', marginTop: 2 }}>
                {m.planDistance?.toFixed(1)}km · ¥{m.costDetail?.total?.toFixed(2) || '—'}
                {m.status === 'pending' && (
                  <Button size="small" type="link" onClick={() => handleStartMission(m.id)}>派遣</Button>
                )}
              </div>
            </div>
          </Card>
        ))
      )}

      <CostModal
        open={costModalOpen}
        result={billingResult}
        onCancel={() => setCostModalOpen(false)}
        onConfirm={handleConfirmMission}
      />
    </div>
  );
}
