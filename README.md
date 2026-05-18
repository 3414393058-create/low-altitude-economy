# 低空飞行器运输调度与计费模拟平台

> 基于 Web 的城市低空无人机物流调度、计费与飞行模拟仿真平台 | v1.1.0

## 项目简介

本平台是一个**全栈 Web 仿真系统**，模拟低空无人机（UAV）在城市空域的货物运输调度与智能计费。所有飞行器均为虚拟实体，不连接任何真实硬件。平台集成了**AI 自然语言调度**、多维度智能计费算法、物理级飞行仿真引擎和实时遥测监控，适用于低空经济场景的演示、教学与算法验证。

### ✨ v1.1.0 新增：AI 智能调度模块

通过与 AI 自然语言对话即可完成复杂的飞行调度任务。支持任意 OpenAI 兼容 API（DeepSeek / OpenAI / Ollama 等），后端注入不可绕过的 System Prompt 与硬约束校验，AI 只负责意图理解，所有数值计算由确定性算法完成。

## 功能特性

### AI 智能调度 (NEW)
- 自然语言创建运输任务，AI 自动分配飞行器、查询天气、计算费用
- 重物拆分运输：单件超重货物自动拆分为多机协同，后端贪心算法独占拆分
- 任务生命周期管理：进度查询、异常告警、取消任务
- 多轮对话管理：新建对话、历史切换、localStorage 持久化
- 审计日志：完整记录 AI 请求、工具调用、任务执行，支持按类型筛选
- 可插拔 AI 提供商：DeepSeek / OpenAI / Ollama 任意兼容 API 自由切换

### 无人机集群管理
- 14+ 参数维度的无人机实体 CRUD 管理
- 支持搜索、筛选、编辑、删除等操作
- 可视化卡片列表，含状态标签（空闲 / 飞行中 / 充电中 / 已锁定）

### 任务调度与智能计费
- 地图选点设定起止坐标，配置货物重量与期望送达时间
- **6 因子计费模型**：温度偏差、湿度、天气、电磁干扰、风速 + **航线风险因子**
- **Haversine 大圆距离** + 等效距离折算
- 紧急度系数（最高 +80% 加价，最慢 < 60% 理论最快时拒单）
- 两阶段提交：报价单 (quote_id) + 5 分钟有效期 + 乐观锁防竞态
- 计费明细逐项展示，标注参数来源（真实天气 / 模拟覆盖）

### 物理级飞行仿真
- **三阶段飞行模型**：加速爬升 → 巡航 → 减速降落
- **空气动力学模拟**：伯努利空气密度修正、有效空速、Rayleigh 阻力方程
- **推力策略**：起飞最大推力 → 巡航平衡推力 → 降落最小推力
- **逐秒帧积分**：合力 → 加速度 → 速度 → 位移
- **功耗模型**：瞬时功率 = 基础功耗 + 推进功耗，实时剩余电量追踪

### 实时遥测监控
- 双向 Socket.IO 通信，1 Hz 高频推送
- 6 大类遥测参数：位置姿态、运动状态、受力分析、能效、任务进度、环境
- 异常告警：电量不足、风速超限、失速风险，自动推送至 AI 对话

### 地图可视化
- OpenStreetMap 底图 + Leaflet 渲染
- 7 层图层：瓦片、热力图、GeoJSON 叠加、起止标记、轨迹线、无人机动画标记
- 脉冲动画标记区分空闲（绿色）与飞行中（蓝色）
- 点击标记即可打开遥测监控

## 技术栈

| 层级     | 技术                                                 |
| -------- | ---------------------------------------------------- |
| 前端     | React 18 + TypeScript + Vite + Ant Design + Leaflet  |
| 后端     | Node.js + Express + Socket.IO                        |
| 数据库   | MongoDB 7.x（可选，自动降级至内存存储）              |
| AI       | OpenAI 兼容 API（DeepSeek / OpenAI / Ollama 等）     |
| 通信     | REST API + WebSocket（Socket.IO）                    |

## 快速开始

### 环境要求

- Node.js >= 18.x
- npm >= 9.x
- MongoDB（可选，无 MongoDB 时自动使用内存存储 + 3 架预设无人机）
- AI API Key（可选，不填则 AI 功能不可用，其他功能不受影响）

### 安装依赖

```bash
# 后端
cd server
npm install

# 前端
cd client
npm install
```

### 启动服务

```bash
# 终端 1：启动后端（端口 3001）
node server/src/index.js

# 终端 2：启动前端（端口 5173）
cd client
npx vite
```

启动后访问 **http://localhost:5173** 即可使用。

### 使用 AI 功能

1. 点击左侧 **AI 助手** Tab
2. 展开 **API 配置**，填写你的 AI 服务信息：
   - API 地址（默认 `https://api.deepseek.com`）
   - API Key
   - 模型名（如 `deepseek-chat`）
3. 同意使用须知后即可开始对话调度

### 端口说明

| 服务     | 端口  | 说明                    |
| -------- | ----- | ----------------------- |
| 前端界面 | 5173  | Vite 开发服务器         |
| 后端 API | 3001  | Express REST + WebSocket |
| MongoDB  | 27017 | 数据库（可选）          |

前端通过 Vite 代理将 `/api` 和 `/socket.io` 请求转发至后端 3001 端口。

## 项目结构

```
low-altitude economy/
├── client/                     # React 前端
│   ├── src/
│   │   ├── main.tsx            # 入口
│   │   ├── App.tsx             # 主布局 + 状态管理
│   │   ├── types/index.ts      # TypeScript 类型定义
│   │   ├── api/index.ts        # REST API 客户端
│   │   ├── hooks/useSocket.ts  # WebSocket Hook
│   │   └── components/
│   │       ├── DronePanel/     # 无人机管理面板
│   │       ├── MissionPanel/   # 任务创建与计费
│   │       ├── AIPanel/        # AI 助手对话面板 (v1.1)
│   │       ├── LeafletMap/     # 地图可视化
│   │       ├── ControlBar/     # 仿真控制栏
│   │       ├── MonitorDrawer/  # 遥测监控抽屉
│   │       └── CostModal/      # 费用明细弹窗
│   ├── package.json
│   └── vite.config.ts
├── server/                     # Node.js 后端
│   ├── src/
│   │   ├── index.js            # 服务入口 + 种子数据
│   │   ├── db.js               # MongoDB 连接（含内存降级）
│   │   ├── store.js            # 内存共享数据存储
│   │   ├── models/             # Mongoose 数据模型
│   │   ├── routes/             # REST API 路由
│   │   │   ├── drones.js       # 飞行器 CRUD
│   │   │   ├── missions.js     # 任务 API + 模拟控制
│   │   │   └── ai.js           # AI 对话 + 确认 + 审计查询 (v1.1)
│   │   ├── services/           # 核心服务
│   │   │   ├── billing.js      # 计费算法
│   │   │   ├── physics.js      # 物理引擎
│   │   │   ├── simulation.js   # 仿真调度器 + 异常检测
│   │   │   ├── ai.js           # AI 抽象层 (OpenAI 兼容) (v1.1)
│   │   │   ├── cargo-split.js  # 重物拆分算法 (v1.1)
│   │   │   ├── weather.js      # 航线天气服务 (v1.1)
│   │   │   ├── quote-store.js  # 两阶段提交 (v1.1)
│   │   │   ├── validation.js   # 三层数值校验 (v1.1)
│   │   │   └── audit.js        # 审计日志 (v1.1)
│   │   └── skills/             # AI 约束定义 (v1.1)
│   │       ├── system-prompt.js
│   │       └── function-defs.js
│   └── package.json
├── 项目技术说明书.txt
└── README.md
```

## API 接口

### 飞行器管理

| 方法   | 端点                     | 说明                 |
| ------ | ------------------------ | -------------------- |
| GET    | `/api/drones`            | 获取所有无人机       |
| GET    | `/api/drones/:id`        | 获取单个无人机       |
| POST   | `/api/drones`            | 创建无人机           |
| PUT    | `/api/drones/:id`        | 更新无人机           |
| DELETE | `/api/drones/:id`        | 删除无人机           |

### 任务管理

| 方法   | 端点                     | 说明                 |
| ------ | ------------------------ | -------------------- |
| GET    | `/api/missions`          | 获取所有任务         |
| POST   | `/api/missions/calculate`| 预估费用             |
| POST   | `/api/missions`          | 创建任务             |
| POST   | `/api/missions/:id/start`| 开始仿真             |
| POST   | `/api/missions/:id/pause`| 暂停仿真             |
| POST   | `/api/missions/:id/resume`| 恢复仿真            |
| POST   | `/api/missions/:id/reset`| 重置仿真             |

### AI 调度 (v1.1)

| 方法   | 端点                     | 说明                 |
| ------ | ------------------------ | -------------------- |
| POST   | `/api/ai/chat`           | AI 对话              |
| POST   | `/api/ai/confirm`        | 确认并执行报价单     |
| POST   | `/api/ai/config`         | 验证 AI API 配置     |
| GET    | `/api/ai/audit`          | 审计日志查询         |

### WebSocket 事件

| 方向          | 事件                  | 说明                   |
| ------------- | --------------------- | ---------------------- |
| Server→Client | `telemetry`           | 1 Hz 遥测数据推送      |
| Server→Client | `simulation:stopped`  | 仿真终止通知           |
| Server→Client | `simulation:completed`| 任务完成通知 (v1.1)    |
| Server→Client | `simulation:cancelled`| 任务取消通知 (v1.1)    |
| Server→Client | `simulation:alert`    | 飞行异常告警 (v1.1)    |

## 计费模型

```
总费用 = (50 + 货物重量×8 + 等效距离×3) × 紧急度系数 × 环境系数 × 航线风险系数
```

- **等效距离** = Haversine 水平距离 + 高度差 × 0.5
- **紧急度系数**：基于期望送达时间与实际能力比值，最高 1.8x
- **环境系数**：综合温度偏离度、湿度、天气类别、电磁干扰等级、风速 5 项因子
- **航线风险系数** (v1.1 新增)：5 点航线采样天气评级，低/中/高 → 1.0/1.1/1.3x
- 超出温度范围或遇雷暴天气自动拒单

## AI 模块架构

```
用户 (自然语言)
  → AIPanel (前端)
    → POST /api/ai/chat
      → ai.js (OpenAI 兼容抽象层)
        → 用户自选 AI (DeepSeek/OpenAI/Ollama)
          → 后端注入: System Prompt + Function Defs (不可绕过)
            → 工具调用 → 三层校验层 → 确定性算法
              → 返回结果 → AI 总结 → 展示给用户
```

### AI 可调用工具（12 个）

| 工具 | 说明 |
|------|------|
| `list_drones` | 获取全量飞行器画像（含电量、任务、拆分能力） |
| `create_drone` | 创建新飞行器（每会话上限 5 架） |
| `get_route_weather` | 5 点航线天气采样 + 风险评级 |
| `calculate_distance` | Haversine 大圆距离计算 |
| `split_cargo` | 重物多机拆分（后端独占算法） |
| `calculate_billing` | 费用计算（后端独占） |
| `propose_plan` | 生成报价单 (quote_id, 5 分钟有效期) |
| `confirm_plan` | 确认执行（仅前端按钮调用，AI 不可触达） |
| `get_mission_status` | 任务实时状态查询 |
| `list_missions` | 任务列表（按状态筛选） |
| `cancel_mission` | 取消任务 + 释放飞行器 |
| `set/reset_simulation_params` | 模拟环境参数覆盖 |

### AI 安全边界

- 三层数值校验：合法性 → 同源性重算 → 精度修复
- 零信任执行：confirm 时完全重拉天气、飞行器状态，不信 AI 上下文
- 两阶段提交：propose_plan (锁定资源) → confirm_plan (验证后原子执行)
- 乐观锁：飞行器 `reserved` 状态 + 15s TTL 自动回收
- System Prompt 前置 + 用户输入分隔符，防 prompt injection
- 输出白名单，非物流请求自动拒绝

## 仿真引擎

三阶段飞行模型逐秒积分：

1. **加速爬升段**（< 100m & < 0.95×巡航速度）：最大推力
2. **巡航段**：平衡推力（= 重力分量 + 阻力 - 风阻）
3. **减速降落段**（> 总距 - 100m）：最小推力

空气动力学使用 Rayleigh 阻力方程（F_drag = 0.5 × ρ × A × C_d × v²），结合伯努利原理对空气密度进行温度与海拔修正。

## 默认演示数据

系统内置 3 架虚拟飞行器 (无需数据库):

- UAV-001  HeavyLift X6  载重 15kg  巡航 60km/h  航程 50km
- UAV-002  Scout Mini     载重  5kg  巡航 40km/h  航程 30km
- UAV-003  CargoPro Z     载重 25kg  巡航 55km/h  航程 80km

默认位置: 北京市中心区域 (39.90°N, 116.40°E)

## 许可证

MIT License - 详见 LICENSE 文件。

> ⚠️ 免责声明：本平台为本地部署仿真教学工具，不连接任何真实飞行器硬件。用户的 AI API Key 及 Token 费用由用户自理。用户自行承担其 AI 做出的所有调度决策后果。
