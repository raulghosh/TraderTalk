'use client';
import { memo, useCallback } from 'react';
import { GitBranch } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const INPUTS = [
    { id: 'signal_a', type: 'signal', label: 'Signal A' },
    { id: 'signal_b', type: 'signal', label: 'Signal B' },
];
const OUTPUTS = [{ id: 'trigger', type: 'trigger', label: 'Trigger' }];

const CONDITION_TYPES = [
    { value: 'crossover_above', label: 'A crosses above B' },
    { value: 'crossover_below', label: 'A crosses below B' },
    { value: 'a_gt_b',          label: 'A > B' },
    { value: 'a_lt_b',          label: 'A < B' },
    { value: 'a_gt_value',      label: 'A > Value' },
    { value: 'a_lt_value',      label: 'A < Value' },
    { value: 'and',             label: 'A AND B' },
    { value: 'or',              label: 'A OR B' },
    { value: 'not',             label: 'NOT A' },
];

function ConditionNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    const cond = data.condition || 'crossover_above';
    const needsValue = cond === 'a_gt_value' || cond === 'a_lt_value';

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={GitBranch}
            label="Condition"
            accentColor="#10b981"
            inputs={INPUTS}
            outputs={OUTPUTS}
        >
            <div className="strategy-node__field">
                <label>Condition</label>
                <select
                    value={cond}
                    onChange={(e) => set('condition', e.target.value)}
                    className="strategy-node__input"
                >
                    {CONDITION_TYPES.map((c) => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                </select>
            </div>

            {needsValue && (
                <div className="strategy-node__field">
                    <label>Threshold</label>
                    <input
                        type="number"
                        step="any"
                        value={data.threshold ?? 0}
                        onChange={(e) => set('threshold', parseFloat(e.target.value) || 0)}
                        className="strategy-node__input"
                    />
                </div>
            )}
        </BaseNode>
    );
}

export default memo(ConditionNode);
