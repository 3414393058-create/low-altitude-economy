import { useState, useEffect, useCallback, useMemo, Component } from 'react';
import { Layout, message, Typography } from 'antd';
import { DronePanel } from './components/DronePanel';
import { MissionPanel } from './components/MissionPanel';
import { AIPanel } from './components/AIPanel';
import { LeafletMap } from './components/LeafletMap';
import { ControlBar } from './components/ControlBar';
import { MonitorDrawer } from './components/MonitorDrawer';
import { useSocket } from './hooks/useSocket';
import { api } from './api';
import type { Drone, Mission, Telemetry, Position, AlertEvent } from './types';
import './App.css';

const { Text } = Typography;
const { Sider, Content, Footer } = Layout;

class ErrorBoundary extends Component<{ children: React.ReactNode }, { hasError: boolean; error: string }> {
  state = { hasError: false, error: '' };
  static getDerivedStateFromError(err: Error) { return { hasError: true, error: err.message }; }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 40, textAlign: 'center' }}>
          <h3>组件渲染错误</h3>
          <Text type="danger">{this.state.error}</Text>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [drones, setDrones] = useState<Drone[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [selectedDrone, setSelectedDrone] = useState<Drone | null>(null);
  const [selectedMission, setSelectedMission] = useState<Mission | null>(null);
  const [telemetryMap, setTelemetryMap] = useState<Map<string, Telemetry>>(new Map());
  const [monitorDroneId, setMonitorDroneId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'drones' | 'mission' | 'ai'>('drones');
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [activeMissions, setActiveMissions] = useState<Set<string>>(new Set());
  const [startPoint, setStartPoint] = useState<Position | null>(null);
  const [endPoint, setEndPoint] = useState<Position | null>(null);
  const [mapMode, setMapMode] = useState<'view' | 'pick-start' | 'pick-end'>('view');
  const [speedMultiplier, setSpeedMultiplier] = useState(1);

  const loadDrones = useCallback(async () => {
    try {
      const data = await api.getDrones();
      if (Array.isArray(data) && data.length > 0) {
        setDrones(data);
      } else {
        throw new Error('empty');
      }
    } catch (err: any) {
      console.error('Failed to load drones:', err);
      message.warning(`无法加载飞行器数据，使用本地默认数据`);
      setDrones(getDefaultDrones());
    }
  }, []);

  const loadMissions = useCallback(async () => {
    try {
      const data = await api.getMissions();
      setMissions(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Failed to load missions:', err);
    }
  }, []);

  useEffect(() => { loadDrones(); loadMissions(); }, [loadDrones, loadMissions]);

  const handleTelemetry = useCallback((data: Telemetry) => {
    setTelemetryMap(prev => {
      const next = new Map(prev);
      next.set(data.droneId, data);
      return next;
    });
  }, []);

  const handleAlert = useCallback((data: AlertEvent) => {
    setAlerts(prev => [...prev.slice(-49), data]);
  }, []);

  useSocket({
    onTelemetry: handleTelemetry,
    onAlert: handleAlert,
  });

  const handleSelectDrone = (drone: Drone) => {
    setSelectedDrone(drone);
  };

  const handleDroneSaved = () => {
    loadDrones();
  };

  const handleMissionCreated = (mission: Mission) => {
    loadMissions();
    setActiveTab('drones');
  };

  const handleStartSimulation = async (missionId: string) => {
    try {
      await api.startMission(missionId);
      setActiveMissions(prev => new Set(prev).add(missionId));
      message.success('模拟已启动');
      loadMissions();
    } catch (err: any) {
      message.error(err.message || '启动失败');
    }
  };

  const handlePause = async () => {
    for (const id of activeMissions) {
      try { await api.pauseMission(id); } catch { /* */ }
    }
    message.info('模拟已暂停');
  };

  const handleResume = async () => {
    for (const id of activeMissions) {
      try { await api.resumeMission(id); } catch { /* */ }
    }
    message.info('模拟已恢复');
  };

  const handleReset = async () => {
    for (const id of activeMissions) {
      try { await api.resetMission(id); } catch { /* */ }
    }
    setActiveMissions(new Set());
    setTelemetryMap(new Map());
    message.info('模拟已重置');
    loadDrones();
    loadMissions();
  };

  const handleMapClick = (pos: Position) => {
    if (mapMode === 'pick-start') {
      setStartPoint(pos);
      setMapMode('view');
      setActiveTab('mission');
    } else if (mapMode === 'pick-end') {
      setEndPoint(pos);
      setMapMode('view');
      setActiveTab('mission');
    }
  };

  const handleDroneMarkerClick = (droneId: string) => {
    setMonitorDroneId(droneId);
  };

  const monitorTelemetry = monitorDroneId ? telemetryMap.get(monitorDroneId) : null;
  const monitorDrone = monitorDroneId ? drones.find(d => d.id === monitorDroneId) : null;

  const runningMission = monitorDroneId
    ? missions.find(m => m.droneId === monitorDroneId && m.status === 'in-progress')
    : null;

  const missionTelemetryMap = useMemo(() => {
    const map = new Map<string, Telemetry>();
    telemetryMap.forEach((t) => {
      map.set(t.missionId, t);
    });
    return map;
  }, [telemetryMap]);

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Layout.Header className="app-header">
        <span style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
          🚁 低空飞行器运输调度与计费模拟平台
        </span>
      </Layout.Header>
      <Layout style={{ flex: 1, overflow: 'hidden' }}>
        <Sider width={340} className="app-sider" theme="light">
          <div className="sider-tabs">
            <button
              className={`sider-tab ${activeTab === 'drones' ? 'active' : ''}`}
              onClick={() => setActiveTab('drones')}
            >
              飞行器管理
            </button>
            <button
              className={`sider-tab ${activeTab === 'mission' ? 'active' : ''}`}
              onClick={() => setActiveTab('mission')}
            >
              任务创建
            </button>
            <button
              className={`sider-tab ${activeTab === 'ai' ? 'active' : ''}`}
              onClick={() => setActiveTab('ai')}
            >
              AI 助手
            </button>
          </div>
          <div className="sider-content">
            <div style={{ display: activeTab === 'drones' ? 'flex' : 'none', flexDirection: 'column', height: '100%' }}>
              <DronePanel
                drones={drones}
                selectedDrone={selectedDrone}
                onSelect={handleSelectDrone}
                onSaved={handleDroneSaved}
                telemetryMap={telemetryMap}
                onMonitorDrone={setMonitorDroneId}
              />
            </div>
            <div style={{ display: activeTab === 'mission' ? 'flex' : 'none', flexDirection: 'column', height: '100%' }}>
              <MissionPanel
                drones={drones}
                startPoint={startPoint}
                endPoint={endPoint}
                onSetMapMode={setMapMode}
                onStartPointChange={setStartPoint}
                onEndPointChange={setEndPoint}
                onMissionCreated={handleMissionCreated}
                onStartSimulation={handleStartSimulation}
                onMissionDeleted={() => { loadDrones(); loadMissions(); }}
                missions={missions}
              />
            </div>
            <div style={{ display: activeTab === 'ai' ? 'flex' : 'none', flexDirection: 'column', height: '100%' }}>
              <AIPanel
                alerts={alerts}
                onMissionCreated={() => { loadDrones(); loadMissions(); }}
              />
            </div>
          </div>
        </Sider>
        <Content className="map-container">
          <ErrorBoundary>
            <LeafletMap
              drones={drones}
              missions={missions}
              telemetryMap={telemetryMap}
              startPoint={startPoint}
              endPoint={endPoint}
              mapMode={mapMode}
              onMapClick={handleMapClick}
              onDroneClick={handleDroneMarkerClick}
              missionsTelemetry={missionTelemetryMap}
            />
          </ErrorBoundary>
        </Content>
      </Layout>
      <Footer className="control-bar-footer">
        <ControlBar
          onPause={handlePause}
          onResume={handleResume}
          onReset={handleReset}
          activeCount={activeMissions.size}
          speedMultiplier={speedMultiplier}
          onSpeedChange={setSpeedMultiplier}
        />
      </Footer>
      <MonitorDrawer
        open={!!monitorDroneId}
        drone={monitorDrone || null}
        telemetry={monitorTelemetry || null}
        mission={runningMission || null}
        onClose={() => setMonitorDroneId(null)}
      />
    </Layout>
  );
}

function getDefaultDrones(): Drone[] {
  return [
    {
      id: 'UAV-001',
      name: 'UAV-001',
      model: 'HeavyLift X6',
      maxPayload: 15,
      cruiseSpeed: 60,
      maxRange: 50,
      batteryCapacity: 500,
      hoverPower: 350,
      flightPower: 500,
      status: 'idle',
      currentPosition: { lng: 116.3974, lat: 39.9087, alt: 0 },
      windResistance: 12,
      tempRange: { min: -10, max: 45 },
      mass: 8,
      frontalArea: 0.12,
      dragCoefficient: 0.3,
      thrustMax: 20,
    },
    {
      id: 'UAV-002',
      name: 'UAV-002',
      model: 'Scout Mini',
      maxPayload: 5,
      cruiseSpeed: 40,
      maxRange: 30,
      batteryCapacity: 300,
      hoverPower: 200,
      flightPower: 300,
      status: 'idle',
      currentPosition: { lng: 116.4200, lat: 39.9200, alt: 0 },
      windResistance: 10,
      tempRange: { min: -5, max: 40 },
      mass: 3,
      frontalArea: 0.06,
      dragCoefficient: 0.25,
      thrustMax: 8,
    },
    {
      id: 'UAV-003',
      name: 'UAV-003',
      model: 'CargoPro Z',
      maxPayload: 25,
      cruiseSpeed: 55,
      maxRange: 80,
      batteryCapacity: 800,
      hoverPower: 500,
      flightPower: 700,
      status: 'idle',
      currentPosition: { lng: 116.3800, lat: 39.8800, alt: 0 },
      windResistance: 15,
      tempRange: { min: -15, max: 50 },
      mass: 18,
      frontalArea: 0.22,
      dragCoefficient: 0.35,
      thrustMax: 40,
    },
  ];
}
