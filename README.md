# 低空飞行器运输调度与计费模拟平台

> 基于 Web 的城市低空无人机物流调度、计费与飞行模拟仿真平台

## 项目简介

本平台是一个**全栈 Web 仿真系统**，模拟低空无人机（UAV）在城市空域的货物运输调度与智能计费。所有飞行器均为虚拟实体，不连接任何真实硬件。平台集成了多维度智能计费算法、物理级飞行仿真引擎和实时遥测监控，适用于低空经济场景的演示、教学与算法验证。

## 功能特性

### 无人机集群管理
- 14+ 参数维度的无人机实体 CRUD 管理
- 支持搜索、筛选、编辑、删除等操作
- 可视化卡片列表，含状态标签（空闲 / 飞行中 / 充电中）

### 任务调度与智能计费
- 地图选点设定起止坐标，配置货物重量与期望送达时间
- **5 因子环境风险评估**：温度偏差、湿度、天气、电磁干扰、风速
- **Haversine 大圆距离** + 等效距离折算
- 紧急度系数（最高 +80% 加价，最慢 < 60% 理论最快时拒单）
- 计费明细逐项展示

### 物理级飞行仿真
- **三阶段飞行模型**：加速爬升 → 巡航 → 减速降落
- **空气动力学模拟**：伯努利空气密度修正、有效空速（地速 + 逆风分量）、Rayleigh 阻力方程（F ∝ v²）、侧风作用力
- **推力策略**：起飞最大推力 → 巡航平衡推力 → 降落最小推力
- **逐秒帧积分**：合力 → 加速度 → 速度 → 位移
- **功耗模型**：瞬时功率 = 基础功耗 + 推进功耗，实时剩余电量追踪

### 实时遥测监控
- 双向 Socket.IO 通信，1 Hz 高频推送
- 6 大类遥测参数：位置姿态、运动状态、受力分析、能效、任务进度、环境
- 侧滑抽屉实时展示，含可视化进度条与力分析柱状图

### 地图可视化
- OpenStreetMap 底图 + Leaflet 渲染
- 7 层图层：瓦片、热力图、GeoJSON 叠加、起止标记、轨迹线（已飞蓝色实线 / 剩余橙色虚线）、无人机动画标记
- 脉冲动画标记区分空闲（绿色）与飞行中（蓝色）
- 点击标记即可打开遥测监控

## 技术栈

| 层级     | 技术                                                 |
| -------- | ---------------------------------------------------- |
| 前端     | React 18 + TypeScript + Vite + Ant Design + Leaflet  |
| 后端     | Node.js + Express + Socket.IO                        |
| 数据库   | MongoDB 7.x（可选，自动降级至内存存储）              |
| 通信     | REST API + WebSocket（Socket.IO）                    |

## 快速开始

### 环境要求

- Node.js >= 18.x
- npm >= 9.x
- MongoDB（可选，无 MongoDB 时自动使用内存存储 + 3 架预设无人机）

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
│   │   └── services/           # 核心服务
│   │       ├── billing.js      # 计费算法
│   │       ├── physics.js      # 物理引擎
│   │       └── simulation.js   # 仿真调度器
│   └── package.json
└── README.md
```

## API 接口

| 方法   | 端点                     | 说明                 |
| ------ | ------------------------ | -------------------- |
| GET    | `/api/drones`            | 获取所有无人机       |
| GET    | `/api/drones/:id`        | 获取单个无人机       |
| POST   | `/api/drones`            | 创建无人机           |
| PUT    | `/api/drones/:id`        | 更新无人机           |
| DELETE | `/api/drones/:id`        | 删除无人机           |
| GET    | `/api/missions`          | 获取所有任务         |
| POST   | `/api/missions/calculate`| 预估费用             |
| POST   | `/api/missions`          | 创建任务             |
| POST   | `/api/missions/:id/start`| 开始仿真             |
| POST   | `/api/missions/:id/pause`| 暂停仿真             |
| POST   | `/api/missions/:id/resume`| 恢复仿真            |
| POST   | `/api/missions/:id/reset`| 重置仿真             |

### WebSocket 事件

| 方向          | 事件                  | 说明                   |
| ------------- | --------------------- | ---------------------- |
| Server→Client | `telemetry`           | 1 Hz 遥测数据推送      |
| Server→Client | `simulation:stopped`  | 仿真终止通知           |

## 计费模型

```
总费用 = (50 + 货物重量×8 + 等效距离×3) × 紧急度系数 × 环境系数
```

- **等效距离** = Haversine 水平距离 + 高度差 × 0.5
- **紧急度系数**：基于期望送达时间与实际能力比值，最高 1.8x
- **环境系数**：综合温度偏离度、湿度、天气类别、电磁干扰等级、风速 5 项因子
- 超出温度范围或遇雷暴天气自动拒单

## 仿真引擎

三阶段飞行模型逐秒积分：

1. **加速爬升段**（< 100m & < 0.95×巡航速度）：最大推力
2. **巡航段**：平衡推力（= 重力分量 + 阻力 - 风阻）
3. **减速降落段**（> 总距 - 100m）：最小推力

空气动力学使用 Rayleigh 阻力方程（F_drag = 0.5 × ρ × A × C_d × v²），结合伯努利原理对空气密度进行温度与海拔修正。
