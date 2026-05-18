import { useState } from 'react';
import { List, Card, Tag, Button, Modal, Form, Input, InputNumber, Select, Space, Popconfirm, Empty, Tooltip } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, ThunderboltOutlined } from '@ant-design/icons';
import type { Drone } from '../../types';
import { api } from '../../api';

interface Props {
  drones: Drone[];
  selectedDrone: Drone | null;
  onSelect: (drone: Drone) => void;
  onSaved: () => void;
  telemetryMap: Map<string, any>;
  onMonitorDrone: (id: string) => void;
}

const statusMap: Record<string, { color: string; text: string }> = {
  'idle': { color: 'green', text: '待命' },
  'in-flight': { color: 'blue', text: '飞行中' },
  'charging': { color: 'orange', text: '充电中' },
  'reserved': { color: 'purple', text: '已锁定' },
};

export function DronePanel({ drones, selectedDrone, onSelect, onSaved, telemetryMap, onMonitorDrone }: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDrone, setEditingDrone] = useState<Drone | null>(null);
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const handleAdd = () => {
    setEditingDrone(null);
    form.resetFields();
    form.setFieldsValue({
      id: '',
      name: '',
      model: '',
      maxPayload: 10,
      cruiseSpeed: 50,
      maxRange: 40,
      batteryCapacity: 400,
      hoverPower: 300,
      flightPower: 450,
      windResistance: 12,
      mass: 8,
      frontalArea: 0.12,
      dragCoefficient: 0.3,
      thrustMax: 20,
      currentPosition: { lng: 116.40, lat: 39.90, alt: 0 },
      tempMin: -10,
      tempMax: 45,
    });
    setModalOpen(true);
  };

  const handleEdit = (drone: Drone) => {
    setEditingDrone(drone);
    form.setFieldsValue({
      id: drone.id,
      name: drone.name,
      model: drone.model,
      maxPayload: drone.maxPayload,
      cruiseSpeed: drone.cruiseSpeed,
      maxRange: drone.maxRange,
      batteryCapacity: drone.batteryCapacity,
      hoverPower: drone.hoverPower,
      flightPower: drone.flightPower,
      windResistance: drone.windResistance,
      mass: drone.mass,
      frontalArea: drone.frontalArea,
      dragCoefficient: drone.dragCoefficient,
      thrustMax: drone.thrustMax,
      lng: drone.currentPosition.lng,
      lat: drone.currentPosition.lat,
      alt: drone.currentPosition.alt,
      tempMin: drone.tempRange.min,
      tempMax: drone.tempRange.max,
    });
    setModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    try { await api.deleteDrone(id); onSaved(); } catch { /* */ }
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const droneData = {
        ...(editingDrone ? {} : {}),
        id: values.id || undefined,
        name: values.name,
        model: values.model,
        maxPayload: values.maxPayload,
        cruiseSpeed: values.cruiseSpeed,
        maxRange: values.maxRange,
        batteryCapacity: values.batteryCapacity,
        hoverPower: values.hoverPower,
        flightPower: values.flightPower,
        windResistance: values.windResistance,
        mass: values.mass,
        frontalArea: values.frontalArea,
        dragCoefficient: values.dragCoefficient,
        thrustMax: values.thrustMax,
        currentPosition: { lng: values.lng, lat: values.lat, alt: values.alt || 0 },
        tempRange: { min: values.tempMin, max: values.tempMax },
      };

      if (editingDrone) {
        await api.updateDrone(editingDrone.id, droneData);
      } else {
        await api.createDrone(droneData);
      }
      setModalOpen(false);
      onSaved();
    } catch (err: any) {
      if (err.message) { /* form validation error */ }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
        <span style={{ fontWeight: 600, fontSize: 14 }}>飞行器列表 ({drones.length})</span>
        <Button type="primary" size="small" icon={<PlusOutlined />} onClick={handleAdd}>新增</Button>
      </div>
      {drones.length === 0 ? (
        <Empty description="暂无飞行器" />
      ) : (
        <List
          dataSource={drones}
          renderItem={(drone) => {
            const tel = telemetryMap.get(drone.id);
            const isActive = drone.status === 'in-flight';
            return (
              <Card
                size="small"
                key={drone.id}
                style={{
                  marginBottom: 8,
                  cursor: 'pointer',
                  borderColor: selectedDrone?.id === drone.id ? '#1890ff' : undefined,
                  background: isActive ? '#e6f7ff' : '#fff',
                }}
                onClick={() => onSelect(drone)}
                title={
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{drone.name}</span>
                    <Tag color={statusMap[drone.status]?.color || 'default'}>
                      {statusMap[drone.status]?.text || drone.status}
                    </Tag>
                  </div>
                }
                extra={
                  <Space size={4}>
                    {isActive && (
                      <Tooltip title="实时监控">
                        <Button size="small" type="link" icon={<EyeOutlined />}
                          onClick={(e) => { e.stopPropagation(); onMonitorDrone(drone.id); }} />
                      </Tooltip>
                    )}
                    <Button size="small" type="link" icon={<EditOutlined />}
                      onClick={(e) => { e.stopPropagation(); handleEdit(drone); }} />
                    <Popconfirm title="确认删除？" onConfirm={(e) => { e?.stopPropagation(); handleDelete(drone.id); }}
                      onCancel={(e) => e?.stopPropagation()}>
                      <Button size="small" type="link" danger icon={<DeleteOutlined />}
                        onClick={(e) => e.stopPropagation()} />
                    </Popconfirm>
                  </Space>
                }
              >
                <div style={{ fontSize: 12, color: '#666' }}>
                  <div>{drone.model} · 载重 {drone.maxPayload}kg · 航程 {drone.maxRange}km</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                    <span>📍 {drone.currentPosition?.lng?.toFixed(2) ?? '—'}, {drone.currentPosition?.lat?.toFixed(2) ?? '—'}</span>
                    <span><ThunderboltOutlined /> {tel ? `${tel.power.batteryRemaining}%` : '100%'}</span>
                  </div>
                </div>
              </Card>
            );
          }}
        />
      )}
      <Modal
        title={editingDrone ? `编辑 ${editingDrone.name}` : '新增飞行器'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        confirmLoading={saving}
        width={640}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" size="small">
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item label="名称/编号" name="id" rules={[{ required: true, message: '必填' }]} style={{ width: 160 }}>
              <Input placeholder="UAV-001" />
            </Form.Item>
            <Form.Item label="显示名" name="name" rules={[{ required: true, message: '必填' }]} style={{ width: 160 }}>
              <Input placeholder="UAV-001" />
            </Form.Item>
            <Form.Item label="型号" name="model" rules={[{ required: true, message: '必填' }]} style={{ width: 160 }}>
              <Input placeholder="HeavyLift X6" />
            </Form.Item>
          </Space>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item label="最大载重 (kg)" name="maxPayload" rules={[{ required: true }]} style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="巡航速度 (km/h)" name="cruiseSpeed" rules={[{ required: true }]} style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="最大航程 (km)" name="maxRange" rules={[{ required: true }]} style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="电池容量 (Wh)" name="batteryCapacity" rules={[{ required: true }]} style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item label="悬停功耗 (W)" name="hoverPower" rules={[{ required: true }]} style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="飞行功耗 (W)" name="flightPower" rules={[{ required: true }]} style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="抗风等级 (m/s)" name="windResistance" rules={[{ required: true }]} style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="自重 (kg)" name="mass" style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item label="迎风面积 (m²)" name="frontalArea" style={{ width: 140 }}>
              <InputNumber min={0} step={0.01} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="阻力系数" name="dragCoefficient" style={{ width: 140 }}>
              <InputNumber min={0} step={0.01} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="最大推力 (N)" name="thrustMax" style={{ width: 140 }}>
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>当前位置</div>
          <Space size={16}>
            <Form.Item label="经度" name="lng" style={{ width: 170 }}>
              <InputNumber min={-180} max={180} step={0.0001} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="纬度" name="lat" style={{ width: 170 }}>
              <InputNumber min={-90} max={90} step={0.0001} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="高度 (m)" name="alt" style={{ width: 170 }}>
              <InputNumber min={0} max={5000} style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <div style={{ fontWeight: 600, fontSize: 13, margin: '12px 0 8px' }}>工作温度范围 (°C)</div>
          <Space size={16}>
            <Form.Item label="最低" name="tempMin" style={{ width: 140 }}>
              <InputNumber style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="最高" name="tempMax" style={{ width: 140 }}>
              <InputNumber style={{ width: '100%' }} />
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </div>
  );
}
