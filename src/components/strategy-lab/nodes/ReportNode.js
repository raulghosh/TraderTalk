'use client';
import { memo, useCallback } from 'react';
import { FileBarChart } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const INPUTS = [{ id: 'portfolio', type: 'portfolio', label: 'Portfolio' }];

const AVAILABLE_METRICS = [
    { key: 'sharpe',         label: 'Sharpe Ratio' },
    { key: 'sortino',        label: 'Sortino Ratio' },
    { key: 'max_drawdown',   label: 'Max Drawdown' },
    { key: 'calmar',         label: 'Calmar Ratio' },
    { key: 'win_rate',       label: 'Win Rate' },
    { key: 'profit_factor',  label: 'Profit Factor' },
    { key: 'total_return',   label: 'Total Return' },
    { key: 'cagr',           label: 'CAGR' },
    { key: 'avg_trade_pnl',  label: 'Avg Trade P&L' },
    { key: 'max_consec_loss',label: 'Max Consec. Losses' },
    { key: 'expectancy',     label: 'Expectancy' },
    { key: 'recovery_factor',label: 'Recovery Factor' },
];

const DEFAULT_SELECTED = ['sharpe', 'max_drawdown', 'win_rate', 'total_return', 'profit_factor', 'cagr'];

function ReportNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    const selectedMetrics = data.metrics || DEFAULT_SELECTED;

    const toggleMetric = (key) => {
        const next = selectedMetrics.includes(key)
            ? selectedMetrics.filter((m) => m !== key)
            : [...selectedMetrics, key];
        set('metrics', next);
    };

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={FileBarChart}
            label="Report"
            accentColor="#06b6d4"
            inputs={INPUTS}
        >
            <div className="strategy-node__field">
                <label style={{ marginBottom: 4 }}>Metrics</label>
                <div className="strategy-node__checkbox-grid">
                    {AVAILABLE_METRICS.map((m) => (
                        <label key={m.key} className="strategy-node__checkbox-label">
                            <input
                                type="checkbox"
                                checked={selectedMetrics.includes(m.key)}
                                onChange={() => toggleMetric(m.key)}
                            />
                            <span>{m.label}</span>
                        </label>
                    ))}
                </div>
            </div>

            <div className="strategy-node__field">
                <label className="strategy-node__checkbox-label">
                    <input
                        type="checkbox"
                        checked={data.showEquityCurve !== false}
                        onChange={(e) => set('showEquityCurve', e.target.checked)}
                    />
                    <span>Equity Curve Chart</span>
                </label>
            </div>

            <div className="strategy-node__field">
                <label className="strategy-node__checkbox-label">
                    <input
                        type="checkbox"
                        checked={data.showTradeLog !== false}
                        onChange={(e) => set('showTradeLog', e.target.checked)}
                    />
                    <span>Trade Log Table</span>
                </label>
            </div>
        </BaseNode>
    );
}

export default memo(ReportNode);
