const FUNCTION_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'list_drones',
      description: '获取所有飞行器的完整信息，包括能力参数、当前状态、位置、电量、是否可参与重物拆分。每次做分配决策前必须调用。',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_drone',
      description: '创建新的飞行器实体。当现有飞行器不足以完成任务时使用。',
      parameters: {
        type: 'object',
        properties: {
          model: { type: 'string', description: '飞行器型号，如 HeavyLift X6' },
          maxPayload: { type: 'number', description: '最大载重 (kg)' },
          cruiseSpeed: { type: 'number', description: '巡航速度 (km/h)' },
          maxRange: { type: 'number', description: '最大航程 (km)' },
          batteryCapacity: { type: 'number', description: '电池容量 (Wh)' },
          hoverPower: { type: 'number', description: '悬停功耗 (W)' },
          flightPower: { type: 'number', description: '飞行功耗 (W)' },
          mass: { type: 'number', description: '飞行器自重 (kg)' },
          windResistance: { type: 'number', description: '抗风等级 (m/s)' },
        },
        required: ['model', 'maxPayload', 'cruiseSpeed', 'maxRange'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_route_weather',
      description: '获取航线沿途天气，返回5个采样点的天气数据和综合风险评级。创建任务前必须调用。',
      parameters: {
        type: 'object',
        properties: {
          origin: { type: 'object', description: '起点 {lng, lat}', properties: { lng: { type: 'number' }, lat: { type: 'number' } }, required: ['lng', 'lat'] },
          destination: { type: 'object', description: '终点 {lng, lat}', properties: { lng: { type: 'number' }, lat: { type: 'number' } }, required: ['lng', 'lat'] },
        },
        required: ['origin', 'destination'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_distance',
      description: '计算两点之间的 Haversine 大圆距离和等效距离。',
      parameters: {
        type: 'object',
        properties: {
          origin: { type: 'object', description: '起点 {lng, lat, alt}或{lat, lng}', required: ['lng', 'lat'] },
          destination: { type: 'object', description: '终点', required: ['lng', 'lat'] },
        },
        required: ['origin', 'destination'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'split_cargo',
      description: '将超重货物自动拆分给多架飞行器协同运输。AI 只需传入总重量和起终点，后端算法负责拆分。',
      parameters: {
        type: 'object',
        properties: {
          totalWeight: { type: 'number', description: '货物总重量 (kg)' },
          origin: { type: 'object', description: '起点 {lng, lat}', required: ['lng', 'lat'] },
          destination: { type: 'object', description: '终点 {lng, lat}', required: ['lng', 'lat'] },
        },
        required: ['totalWeight', 'origin', 'destination'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_billing',
      description: '计算单次运输任务的预估费用，后端计费引擎负责所有数值计算。',
      parameters: {
        type: 'object',
        properties: {
          droneId: { type: 'string', description: '飞行器 ID' },
          cargoWeight: { type: 'number', description: '货物重量 (kg)' },
          origin: { type: 'object', description: '起点 {lng, lat, alt}或{lat, lng}' },
          destination: { type: 'object', description: '终点' },
          requiredTime: { type: 'number', description: '期望送达时间 (小时)' },
          environment: { type: 'object', description: '环境参数（可选，不传则使用真实天气）' },
        },
        required: ['droneId', 'cargoWeight', 'origin', 'destination'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_plan',
      description: '生成报价单（quote_id），包含完整任务计划、费用明细、天气风险。用户确认后会执行。',
      parameters: {
        type: 'object',
        properties: {
          tasks: {
            type: 'array',
            description: '任务列表',
            items: {
              type: 'object',
              properties: {
                droneId: { type: 'string' },
                cargoWeight: { type: 'number' },
                origin: { type: 'object' },
                destination: { type: 'object' },
                requiredTime: { type: 'number' },
              },
              required: ['droneId', 'cargoWeight', 'origin', 'destination'],
            },
          },
        },
        required: ['tasks'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_mission_status',
      description: '查询单个任务的实时状态（进度、位置、电量、ETA、异常告警）。',
      parameters: {
        type: 'object',
        properties: {
          missionId: { type: 'string', description: '任务 ID' },
        },
        required: ['missionId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_missions',
      description: '列出所有任务，可按状态筛选。',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', description: '任务状态: pending | in-progress | completed | cancelled' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'cancel_mission',
      description: '取消任务，停止模拟并释放飞行器。已消耗费用不退。',
      parameters: {
        type: 'object',
        properties: {
          missionId: { type: 'string', description: '任务 ID' },
          reason: { type: 'string', description: '取消原因（可选）' },
        },
        required: ['missionId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_simulation_params',
      description: '设定模拟环境参数（覆盖真实天气），用于测试极端场景。仅影响当前会话。',
      parameters: {
        type: 'object',
        properties: {
          temperature: { type: 'number', description: '温度 (°C), -60~70' },
          windSpeed: { type: 'number', description: '风速 (m/s), 0~50' },
          weather: { type: 'string', description: '天气类型: 晴|小雨|大雨|雪|雾|雷暴' },
          emiLevel: { type: 'string', description: '电磁干扰: 无|低|中|高' },
          humidity: { type: 'number', description: '湿度 (%), 0~100' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reset_simulation_params',
      description: '清除模拟覆盖参数，恢复为真实天气数据。',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
];

function getFunctionDefinitions() {
  return FUNCTION_DEFINITIONS;
}

module.exports = { getFunctionDefinitions, FUNCTION_DEFINITIONS };
