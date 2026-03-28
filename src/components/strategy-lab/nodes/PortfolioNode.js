'use client';
import { memo, useCallback } from 'react';
import { Briefcase } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const INPUTS  = [{ id: 'sized_order', type: 'sized_order', label: 'Sized Orders' }];
const OUTPUTS = [{ id: 'portfolio', type: 'portfolio', label: 'Portfolio' }];

const REBALANCE_OPTIONS = [
    { value: 'none',    label: 'No Rebalance' },
    { value: 'daily',   label: 'Daily' },
    { value: 'weekly',  label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
];

function PortfolioNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={Briefcase}
            label="Portfolio"
            accentColor="#8b5cf6"
            inputs={INPUTS}
            outputs={OUTPUTS}
        >
            <div className="strategy-node__field">
                <label>Initial Capital ($)</label>
                <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={data.initialCapital ?? 100000}
                    onChange={(e) => set('initialCapital', parseFloat(e.target.value) || 100000)}
                    className="strategy-node__input"
                />
            </div>

            <div className="strategy-node__field">
                <label>Benchmark</label>
                <input
                    type="text"
                    value={data.benchmark || ''}
                    onChange={(e) => set('benchmark', e.target.value.toUpperCase())}
                    placeholder="SPY"
                    className="strategy-node__input"
                />
            </div>

            <div className="strategy-node__field">
                <label>Commission per trade ($)</label>
                <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={data.commission ?? 0}
                    onChange={(e) => set('commission', parseFloat(e.target.value) || 0)}
                    className="strategy-node__input"
                />
            </div>

            <div className="strategy-node__field">
                <label>Slippage %</label>
                <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={data.slippage ?? 0.1}
                    onChange={(e) => set('slippage', parseFloat(e.target.value) || 0)}
                    className="strategy-node__input"
                />
            </div>

            <div className="strategy-node__field">
                <label>Rebalance</label>
                <select
                    value={data.rebalance || 'none'}
                    onChange={(e) => set('rebalance', e.target.value)}
                    className="strategy-node__input"
                >
                    {REBALANCE_OPTIONS.map((r) => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                </select>
            </div>
        </BaseNode>
    );
}

export default memo(PortfolioNode);
