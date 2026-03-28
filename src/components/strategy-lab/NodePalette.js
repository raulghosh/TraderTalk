'use client';
import { useCallback } from 'react';
import {
    Database, TrendingUp, GitBranch, LogIn, LogOut,
    Scale, ShieldAlert, Briefcase, FileBarChart,
} from 'lucide-react';

/**
 * Palette definition — grouped by category.
 * `type` must match the keys in NODE_TYPES (nodes/index.js).
 */
const PALETTE = [
    {
        category: 'Data',
        items: [
            { type: 'data_source', label: 'Data Source', icon: Database, color: '#3b82f6', description: 'Historical OHLCV data' },
        ],
    },
    {
        category: 'Indicators',
        items: [
            { type: 'indicator', label: 'Indicator', icon: TrendingUp, color: '#f59e0b', description: 'SMA, EMA, RSI, MACD, BB…' },
        ],
    },
    {
        category: 'Logic',
        items: [
            { type: 'condition', label: 'Condition', icon: GitBranch, color: '#10b981', description: 'Crossover, threshold, AND/OR' },
        ],
    },
    {
        category: 'Orders',
        items: [
            { type: 'entry_rule', label: 'Entry Rule', icon: LogIn, color: '#ef4444', description: 'Market, limit, stop entry' },
            { type: 'exit_rule', label: 'Exit Rule', icon: LogOut, color: '#f97316', description: 'Stop loss, take profit, trailing' },
            { type: 'position_sizing', label: 'Position Sizing', icon: Scale, color: '#f97316', description: 'Fixed, % equity, Kelly…' },
        ],
    },
    {
        category: 'Risk & Portfolio',
        items: [
            { type: 'risk_management', label: 'Risk Mgmt', icon: ShieldAlert, color: '#ef4444', description: 'Drawdown, position limits' },
            { type: 'portfolio', label: 'Portfolio', icon: Briefcase, color: '#8b5cf6', description: 'Capital, benchmark, commissions' },
        ],
    },
    {
        category: 'Output',
        items: [
            { type: 'report', label: 'Report', icon: FileBarChart, color: '#06b6d4', description: 'Metrics, equity curve, trade log' },
        ],
    },
];

/**
 * NodePalette — left sidebar with draggable node items.
 * Drag a node onto the ReactFlow canvas to add it.
 */
export default function NodePalette() {
    const onDragStart = useCallback((e, nodeType) => {
        e.dataTransfer.setData('application/reactflow-type', nodeType);
        e.dataTransfer.effectAllowed = 'move';
    }, []);

    return (
        <div className="node-palette" style={{ width: 210, minWidth: 210, background: 'var(--bg-secondary)', borderRight: '1px solid var(--border-subtle)', overflowY: 'auto', flexShrink: 0 }}>
            <div className="node-palette__title">Nodes</div>
            {PALETTE.map((group) => (
                <div key={group.category} className="node-palette__group">
                    <div className="node-palette__category">{group.category}</div>
                    {group.items.map((item) => {
                        const Icon = item.icon;
                        return (
                            <div
                                key={item.type}
                                className="node-palette__item"
                                draggable
                                onDragStart={(e) => onDragStart(e, item.type)}
                                title={item.description}
                            >
                                <div className="node-palette__icon" style={{ color: item.color }}>
                                    <Icon size={16} />
                                </div>
                                <div className="node-palette__label">
                                    <span className="node-palette__name">{item.label}</span>
                                    <span className="node-palette__desc">{item.description}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

export { PALETTE };
