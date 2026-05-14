import { Modal, Table, Tag, Descriptions } from 'antd';

interface Props {
  open: boolean;
  result: any;
  onCancel: () => void;
  onConfirm: () => void;
}

export function CostModal({ open, result, onCancel, onConfirm }: Props) {
  if (!result) return null;

  const { detail, planDistance, success, rejectReason } = result;
  if (!success) {
    return (
      <Modal title="费用计算失败" open={open} onCancel={onCancel} footer={null}>
        <p style={{ color: '#cf1322' }}>{rejectReason}</p>
        {detail && (
          <Descriptions size="small" column={1} style={{ marginTop: 12 }}>
            <Descriptions.Item label="基础调度费">¥{detail.baseFee.toFixed(2)}</Descriptions.Item>
            <Descriptions.Item label="重量费">¥{detail.weightCost.toFixed(2)}</Descriptions.Item>
            <Descriptions.Item label="距离费">¥{detail.distanceCost.toFixed(2)}</Descriptions.Item>
            <Descriptions.Item label="理论最快时间">{detail.theoreticalFastest}h</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    );
  }

  const columns = [
    { title: '费用项', dataIndex: 'label', key: 'label' },
    { title: '金额/系数', dataIndex: 'value', key: 'value', render: (v: any) => <span style={{ fontFamily: 'monospace' }}>{v}</span> },
  ];

  const dataSource = [
    { key: '1', label: '基础调度费', value: `¥${detail.baseFee.toFixed(2)}` },
    { key: '2', label: '重量费', value: `¥${detail.weightCost.toFixed(2)}` },
    { key: '3', label: '距离费', value: `¥${detail.distanceCost.toFixed(2)}` },
    { key: '4', label: '小计', value: `¥${detail.subtotal.toFixed(2)}` },
    { key: '5', label: '等效距离', value: `${detail.equivalentDistance || planDistance?.equivalent?.toFixed(2) || '—'} km` },
    { key: '6', label: '理论最快时间', value: `${detail.theoreticalFastest}h` },
    { key: '7', label: '时效系数', value: `×${detail.urgencyFactor.toFixed(4)}` },
    { key: '8', label: '环境风险系数', value: `×${detail.envFactor.toFixed(4)}` },
    ...(detail.envRisks || []).map((r: string, i: number) => ({
      key: `env-${i}`, label: '  └ 风险项', value: <Tag color="orange">{r}</Tag>,
    })),
    { key: '99', label: <span style={{ fontWeight: 700, fontSize: 15 }}>总计</span>,
      value: <span style={{ fontWeight: 700, fontSize: 16, color: '#cf1322' }}>¥{detail.total.toFixed(2)}</span> },
  ];

  return (
    <Modal
      title="费用明细"
      open={open}
      onCancel={onCancel}
      onOk={onConfirm}
      okText="确认派遣"
      cancelText="取消"
      width={500}
    >
      <Table
        columns={columns}
        dataSource={dataSource}
        pagination={false}
        size="small"
        showHeader={false}
      />
    </Modal>
  );
}
