import { Space, Button, Select, Tag } from 'antd';
import { PlayCircleOutlined, PauseCircleOutlined, ReloadOutlined, ThunderboltOutlined } from '@ant-design/icons';

interface Props {
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  activeCount: number;
  speedMultiplier: number;
  onSpeedChange: (speed: number) => void;
}

export function ControlBar({ onPause, onResume, onReset, activeCount, speedMultiplier, onSpeedChange }: Props) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 16px', height: '100%', fontSize: 13,
    }}>
      <Space size={12}>
        <Button icon={<PlayCircleOutlined />} size="small" onClick={onResume} type="primary">
          开始
        </Button>
        <Button icon={<PauseCircleOutlined />} size="small" onClick={onPause}>
          暂停
        </Button>
        <Button icon={<ReloadOutlined />} size="small" onClick={onReset} danger>
          重置
        </Button>
        <Tag color={activeCount > 0 ? 'blue' : 'default'}>
          <ThunderboltOutlined /> 模拟中: {activeCount} 架
        </Tag>
      </Space>

      <Space size={8}>
        <span style={{ color: '#666' }}>模拟倍速:</span>
        <Select
          size="small"
          value={speedMultiplier}
          onChange={onSpeedChange}
          style={{ width: 70 }}
          options={[
            { value: 1, label: '1x' },
            { value: 2, label: '2x' },
            { value: 5, label: '5x' },
            { value: 10, label: '10x' },
          ]}
        />
      </Space>
    </div>
  );
}
