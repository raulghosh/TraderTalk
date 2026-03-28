'use client';
import { memo, useCallback } from 'react';
import { LogOut } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const INPUTS  = [
    { id: 'trigger', type: 'trigger', label: 'Trigger Signal' },
    { id: 'position', type: 'order', label: 'Position' },
];
const OUTPUTS = [{ id: 'order', type: 'order', label: 'Exit Order' }];

const EXIT_TYPES = [
    { value: 'signal',         label: 'Signal-Based' },
    { value: 'stop_loss',      label: 'Stop Loss' },
    { value: 'take_profit',    label: 'Take Profit' },
    { value: 'trailing_stop',  label: 'Trailing Stop' },
    { value: 'time_based',     label: 'Time-Based (bars)' },
];

function ExitRuleNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    const exitType = data.exitType || 'signal';

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={LogOut}
            label="Exit Rule"
            accentColor="#f97316"
            inputs={INPUTS}
            outputs={OUTPUTS}
        >
            <div className="strategy-node__field">
                <label>Exit Type</label>
                <select
                    value={exitType}
                    onChange={(e) => set('exitType', e.target.value)}
                    className="strategy-node__input"
                >
                    {EXIT_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                </select>
            </div>

            {(exitType === 'stop_loss' || exitType === 'trailing_stop') && (
                <div className="strategy-node__field">
                    <label>Stop % from entry</label>
                    <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={data.stopPct ?? 2}
                        onChange={(e) => set('stopPct', parseFloat(e.target.value) || 0)}
                        className="strategy-node__input"
                    />
                </div>
            )}

            {exitType === 'take_profit' && (
                <div className="strategy-node__field">
                    <label>Profit target %</label>
                    <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={data.profitPct ?? 5}
                        onChange={(e) => set('profitPct', parseFloat(e.target.value) || 0)}
                        className="strategy-node__input"
                    />
                </div>
            )}

            {exitType === 'time_based' && (
                <div className="strategy-node__field">
                    <label>Max bars in trade</label>
                    <input
                        type="number"
                        min={1}
                        value={data.maxBars ?? 20}
                        onChange={(e) => set('maxBars', parseInt(e.target.value, 10) || 1)}
                        className="strategy-node__input"
                    />
                </div>
            )}
        </BaseNode>
    );
}

export default memo(ExitRuleNode);
