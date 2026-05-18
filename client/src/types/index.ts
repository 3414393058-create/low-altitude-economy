export interface Position {
  lng: number;
  lat: number;
  alt: number;
}

export interface TempRange {
  min: number;
  max: number;
}

export interface Drone {
  id: string;
  name: string;
  model: string;
  maxPayload: number;
  cruiseSpeed: number;
  maxRange: number;
  batteryCapacity: number;
  hoverPower: number;
  flightPower: number;
  status: 'idle' | 'in-flight' | 'charging' | 'reserved';
  currentPosition: Position;
  windResistance: number;
  tempRange: TempRange;
  mass: number;
  frontalArea: number;
  dragCoefficient: number;
  thrustMax: number;
  supportsCargoSplit?: boolean;
  currentBattery?: number;
  currentMissionId?: string;
  createdAt?: string;
}

export interface Environment {
  temperature: number;
  humidity: number;
  weather: string;
  emiLevel: string;
  windSpeed: number;
  windDirection: number;
}

export interface CostDetail {
  base: number;
  weightCost: number;
  distanceCost: number;
  urgencyFactor: number;
  envFactor: number;
  total: number;
}

export interface SimulationState {
  phase: 'takeoff' | 'cruise' | 'landing' | 'completed';
  elapsedTime: number;
  totalDistance: number;
  flownDistance: number;
  remainingDistance: number;
  currentPosition: Position;
  heading: number;
  velocity: number;
  acceleration: number;
  batteryRemaining: number;
  accumulatedEnergy: number;
}

export interface Mission {
  id: string;
  droneId: string;
  cargoWeight: number;
  origin: Position;
  destination: Position;
  planDistance: number;
  requiredTime: number;
  environment: Environment;
  costDetail: CostDetail;
  status: 'pending' | 'in-progress' | 'completed' | 'cancelled';
  flightPath: Position[];
  simulationState?: SimulationState;
  createdAt?: string;
}

export interface Telemetry {
  type: string;
  droneId: string;
  missionId: string;
  timestamp: number;
  phase: string;
  position: Position;
  heading: number;
  velocity: number;
  velocityMS: number;
  acceleration: number;
  forces: {
    thrust: number;
    drag: number;
    windResistance: number;
    gravityComponent: number;
    net: number;
    dragYawTorque: number;
    effectiveAirSpeed: number;
    yawRate: number;
  };
  power: {
    instantaneous: number;
    batteryRemaining: number;
    batteryWh: number;
    remainingFlightTime: number;
  };
  mission: {
    progress: number;
    flownDistance: number;
    remainingDistance: number;
    totalDistance: number;
    eta: string;
    cargoWeight: number;
  };
  environment: Environment;
}

export interface AIConfig {
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  quoteId?: string;
  plan?: any;
}

export interface ChatResponse {
  success: boolean;
  message: string;
  action?: 'text' | 'tool_results';
  sessionId: string;
  needConfig?: boolean;
  config?: { endpoint: string; apiKey: string; model: string; hasKey: boolean };
}

export interface AlertEvent {
  droneId: string;
  missionId: string;
  timestamp: number;
  type: string;
  severity: 'warning' | 'error';
  message: string;
}
