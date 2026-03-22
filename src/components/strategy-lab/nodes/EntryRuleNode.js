'use client';
import { memo, useCallback } from 'react';
import { LogIn } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const INPUTS  = [{ id: 'trigger', type: 'trigger', label: 'Trigger' }];
const OUTPUTS = [{ id: 'order', type: 'order', label: 'Order' }];

const ORDER_TYPES = [
    { value: 'market', label: 'Market Order' },
    { value: 'limit',  label: 'Limit Order' },
    { value: 'stop',   label: 'Stop Order' },
];

const DIRECTIONS = [
    { value: 'long',  label: 'Long (Buy)' },
    { value: 'short', label: 'Short (Sell)' },
];

function EntryRuleNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    const orderType = data.orderType || 'market';
    const needsPrice = orderType === 'limit' || orderType === 'stop';

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={LogIn}
            label="Entry Rule"
            accentColor="#ef4444"
            inputs={INPUTS}
            outputs={OUTPUTS}
        >
            <div className="strategy-node__field">
                <label>Direction</label>
                <select
                    value={data.direction || 'long'}
                    onChange={(e) => set('direction', e.target.value)}
                    className="strategy-node__input"
                >
                    {DIRECTIONS.map((d) => (
                        <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                </select>
            </div>
            <div className="strategy-node__field">
                <label>Order Type</label>
                <select
                    value={orderType}
                    onChange={(e) => set('orderType', e.target.value)}
                    className="strategy-node__input"
                >
                    {ORDER_TYPES.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                </select>
            </div>
            {needsPrice && (
                <div className="strategy-node__field">
                    <label>Price Offset (%)</label>
                    <input
                        type="number"
                        step="0.01"
                        value={data.priceOffset ?? 0}
                        onChange={(e) => set('priceOffset', parseFloat(e.target.value) || 0)}
                        className="strategy-node__input"
                        placeholder="e.g. -0.5 for 0.5% below"
                    />
                </div>
            )}
        </BaseNode>
    );
}

export default memo(EntryRuleNode);
