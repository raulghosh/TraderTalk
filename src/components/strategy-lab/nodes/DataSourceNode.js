'use client';
import { memo, useCallback } from 'react';
import { Database } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const OUTPUTS = [{ id: 'data', type: 'data', label: 'OHLCV Data' }];

const TIMEFRAMES = [
    { value: '1d', label: 'Daily' },
    { value: '1h', label: '1 Hour' },
    { value: '4h', label: '4 Hour' },
    { value: '15m', label: '15 Min' },
    { value: '5m', label: '5 Min' },
    { value: '1w', label: 'Weekly' },
];

function DataSourceNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);

    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={Database}
            label="Data Source"
            accentColor="#3b82f6"
            outputs={OUTPUTS}
        >
            <div className="strategy-node__field">
                <label>Symbol</label>
                <input
                    type="text"
                    value={data.symbol || ''}
                    onChange={(e) => set('symbol', e.target.value.toUpperCase())}
                    placeholder="SPY"
                    className="strategy-node__input"
                />
            </div>
            <div className="strategy-node__field">
                <label>Timeframe</label>
                <select
                    value={data.timeframe || '1d'}
                    onChange={(e) => set('timeframe', e.target.value)}
                    className="strategy-node__input"
                >
                    {TIMEFRAMES.map((tf) => (
                        <option key={tf.value} value={tf.value}>{tf.label}</option>
                    ))}
                </select>
            </div>
            <div className="strategy-node__row">
                <div className="strategy-node__field" style={{ flex: 1 }}>
                    <label>Start</label>
                    <input
                        type="date"
                        value={data.startDate || ''}
                        onChange={(e) => set('startDate', e.target.value)}
                        className="strategy-node__input"
                    />
                </div>
                <div className="strategy-node__field" style={{ flex: 1 }}>
                    <label>End</label>
                    <input
                        type="date"
                        value={data.endDate || ''}
                        onChange={(e) => set('endDate', e.target.value)}
                        className="strategy-node__input"
                    />
                </div>
            </div>
        </BaseNode>
    );
}

export default memo(DataSourceNode);
