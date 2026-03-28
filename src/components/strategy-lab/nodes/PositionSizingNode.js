'use client';
import { memo, useCallback } from 'react';
import { Scale } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const INPUTS  = [{ id: 'order', type: 'order', label: 'Order' }];
const OUTPUTS = [{ id: 'sized_order', type: 'sized_order', label: 'Sized Order' }];

const METHODS = [
    { value: 'fixed_qty',      label: 'Fixed Quantity' },
    { value: 'fixed_dollar',   label: 'Fixed Dollar Amount' },
    { value: 'pct_equity',     label: '% of Equity' },
    { value: 'risk_based',     label: 'Risk-Based (% risk per trade)' },
    { value: 'kelly',          label: 'Kelly Criterion' },
];

function PositionSizingNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    const method = data.method || 'fixed_qty';

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={Scale}
            label="Position Sizing"
            accentColor="#f97316"
            inputs={INPUTS}
            outputs={OUTPUTS}
        >
            <div className="strategy-node__field">
                <label>Method</label>
                <select
                    value={method}
                    onChange={(e) => set('method', e.target.value)}
                    className="strategy-node__input"
                >
                    {METHODS.map((m) => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                </select>
            </div>

            {method === 'fixed_qty' && (
                <div className="strategy-node__field">
                    <label>Quantity</label>
                    <input
                        type="number"
                        min={1}
                        value={data.quantity ?? 100}
                        onChange={(e) => set('quantity', parseInt(e.target.value, 10) || 1)}
                        className="strategy-node__input"
                    />
                </div>
            )}

            {method === 'fixed_dollar' && (
                <div className="strategy-node__field">
                    <label>Dollar Amount</label>
                    <input
                        type="number"
                        min={1}
                        value={data.dollarAmount ?? 10000}
                        onChange={(e) => set('dollarAmount', parseFloat(e.target.value) || 1)}
                        className="strategy-node__input"
                        placeholder="10000"
                    />
                </div>
            )}

            {method === 'pct_equity' && (
                <div className="strategy-node__field">
                    <label>% of Equity</label>
                    <input
                        type="number"
                        step="0.5"
                        min={0.1}
                        max={100}
                        value={data.pctEquity ?? 10}
                        onChange={(e) => set('pctEquity', parseFloat(e.target.value) || 1)}
                        className="strategy-node__input"
                    />
                </div>
            )}

            {method === 'risk_based' && (
                <div className="strategy-node__field">
                    <label>Risk % per trade</label>
                    <input
                        type="number"
                        step="0.1"
                        min={0.1}
                        max={20}
                        value={data.riskPct ?? 1}
                        onChange={(e) => set('riskPct', parseFloat(e.target.value) || 0.1)}
                        className="strategy-node__input"
                    />
                </div>
            )}

            {method === 'kelly' && (
                <div className="strategy-node__hint">
                    Optimal sizing calculated from historical win rate and payoff ratio.
                </div>
            )}
        </BaseNode>
    );
}

export default memo(PositionSizingNode);
