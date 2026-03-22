'use client';
import { memo, useCallback } from 'react';
import { TrendingUp } from 'lucide-react';
import BaseNode from './BaseNode';
import useWorkflowStore from '@/lib/workflowStore';

const INPUTS  = [{ id: 'data', type: 'data', label: 'OHLCV Data' }];
const OUTPUTS = [{ id: 'signal', type: 'signal', label: 'Signal' }];

const INDICATOR_TYPES = [
    { value: 'SMA',   label: 'SMA (Simple Moving Avg)',     params: ['period'] },
    { value: 'EMA',   label: 'EMA (Exponential Moving Avg)', params: ['period'] },
    { value: 'RSI',   label: 'RSI (Relative Strength)',     params: ['period'] },
    { value: 'MACD',  label: 'MACD',                         params: ['fastPeriod', 'slowPeriod', 'signalPeriod'] },
    { value: 'BB',    label: 'Bollinger Bands',              params: ['period', 'stdDev'] },
    { value: 'ATR',   label: 'ATR (Avg True Range)',         params: ['period'] },
    { value: 'VWAP',  label: 'VWAP',                         params: [] },
    { value: 'STOCH', label: 'Stochastic Oscillator',        params: ['kPeriod', 'dPeriod'] },
];

const PARAM_DEFAULTS = {
    period: 20,
    fastPeriod: 12,
    slowPeriod: 26,
    signalPeriod: 9,
    stdDev: 2,
    kPeriod: 14,
    dPeriod: 3,
};

const PARAM_LABELS = {
    period: 'Period',
    fastPeriod: 'Fast Period',
    slowPeriod: 'Slow Period',
    signalPeriod: 'Signal Period',
    stdDev: 'Std Dev',
    kPeriod: '%K Period',
    dPeriod: '%D Period',
};

const SOURCE_OPTIONS = [
    { value: 'close', label: 'Close' },
    { value: 'open', label: 'Open' },
    { value: 'high', label: 'High' },
    { value: 'low', label: 'Low' },
    { value: 'hl2', label: 'HL/2' },
    { value: 'hlc3', label: 'HLC/3' },
];

function IndicatorNode({ id, data, selected }) {
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
    const set = useCallback((key, val) => updateNodeData(id, { [key]: val }), [id, updateNodeData]);

    const indType = data.indicator || 'SMA';
    const indDef = INDICATOR_TYPES.find((t) => t.value === indType) || INDICATOR_TYPES[0];

    return (
        <BaseNode
            id={id}
            selected={selected}
            icon={TrendingUp}
            label="Indicator"
            accentColor="#f59e0b"
            inputs={INPUTS}
            outputs={OUTPUTS}
        >
            <div className="strategy-node__field">
                <label>Type</label>
                <select
                    value={indType}
                    onChange={(e) => set('indicator', e.target.value)}
                    className="strategy-node__input"
                >
                    {INDICATOR_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                </select>
            </div>

            <div className="strategy-node__field">
                <label>Source</label>
                <select
                    value={data.source || 'close'}
                    onChange={(e) => set('source', e.target.value)}
                    className="strategy-node__input"
                >
                    {SOURCE_OPTIONS.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                </select>
            </div>

            {indDef.params.map((param) => (
                <div className="strategy-node__field" key={param}>
                    <label>{PARAM_LABELS[param] || param}</label>
                    <input
                        type="number"
                        min={1}
                        value={data[param] ?? PARAM_DEFAULTS[param] ?? 14}
                        onChange={(e) => set(param, parseInt(e.target.value, 10) || 1)}
                        className="strategy-node__input"
                    />
                </div>
            ))}
        </BaseNode>
    );
}

export default memo(IndicatorNode);
