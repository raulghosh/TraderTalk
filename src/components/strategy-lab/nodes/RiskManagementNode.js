'use client';
import { memo, useCallback } from 'react';
import { ShieldAlert } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const INPUTS  = [{ id: 'portfolio', type: 'portfolio', label: 'Portfolio' }];
const OUTPUTS = [{ id: 'portfolio', type: 'portfolio', label: 'Portfolio (filtered)' }];

function RiskManagementNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={ShieldAlert}
            label="Risk Management"
            accentColor="#ef4444"
            inputs={INPUTS}
            outputs={OUTPUTS}
        >
            <div className="strategy-node__field">
                <label>Max Drawdown %</label>
                <input
                    type="number"
                    step="0.5"
                    min={1}
                    max={100}
                    value={data.maxDrawdown ?? 20}
                    onChange={(e) => set('maxDrawdown', parseFloat(e.target.value) || 1)}
                    className="strategy-node__input"
                />
            </div>

            <div className="strategy-node__field">
                <label>Max Position % of portfolio</label>
                <input
                    type="number"
                    step="1"
                    min={1}
                    max={100}
                    value={data.maxPositionPct ?? 25}
                    onChange={(e) => set('maxPositionPct', parseFloat(e.target.value) || 1)}
                    className="strategy-node__input"
                />
            </div>

            <div className="strategy-node__field">
                <label>Max Open Positions</label>
                <input
                    type="number"
                    min={1}
                    value={data.maxOpenPositions ?? 10}
                    onChange={(e) => set('maxOpenPositions', parseInt(e.target.value, 10) || 1)}
                    className="strategy-node__input"
                />
            </div>

            <div className="strategy-node__field">
                <label>Max Daily Loss %</label>
                <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    value={data.maxDailyLoss ?? 3}
                    onChange={(e) => set('maxDailyLoss', parseFloat(e.target.value) || 0)}
                    className="strategy-node__input"
                />
            </div>
        </BaseNode>
    );
}

export default memo(RiskManagementNode);
