'use client';
import { useMemo } from 'react';
import useWorkflowStore from '@/lib/workflowStore';
import {
    Database, TrendingUp, GitBranch, LogIn, LogOut,
    Scale, ShieldAlert, Briefcase, FileBarChart, Settings2,
} from 'lucide-react';

const TYPE_META = {
    data_source:      { label: 'Data Source',      icon: Database,     color: '#3b82f6' },
    indicator:        { label: 'Indicator',         icon: TrendingUp,   color: '#f59e0b' },
    condition:        { label: 'Condition',         icon: GitBranch,    color: '#10b981' },
    entry_rule:       { label: 'Entry Rule',        icon: LogIn,        color: '#ef4444' },
    exit_rule:        { label: 'Exit Rule',         icon: LogOut,       color: '#f97316' },
    position_sizing:  { label: 'Position Sizing',   icon: Scale,        color: '#f97316' },
    risk_management:  { label: 'Risk Management',   icon: ShieldAlert,  color: '#ef4444' },
    portfolio:        { label: 'Portfolio',          icon: Briefcase,    color: '#8b5cf6' },
    report:           { label: 'Report',             icon: FileBarChart, color: '#06b6d4' },
};

/**
 * PropertiesPanel — shows details for the currently-selected node.
 * When no node is selected, displays a hint.
 */
export default function PropertiesPanel() {
    const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
    const nodes = useWorkflowStore((s) => s.nodes);
    const updateNodeData = useWorkflowStore((s) => s.updateNodeData);

    const node = useMemo(
        () => nodes.find((n) => n.id === selectedNodeId),
        [nodes, selectedNodeId],
    );

    const panelStyle = { width: 240, minWidth: 240, background: 'var(--bg-secondary)', borderLeft: '1px solid var(--border-subtle)', overflowY: 'auto', padding: 16, flexShrink: 0 };

    if (!node) {
        return (
            <div className="properties-panel" style={panelStyle}>
                <div className="properties-panel__empty">
                    <Settings2 size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                    <p>Select a node to view its properties</p>
                </div>
            </div>
        );
    }

    const meta = TYPE_META[node.type] || { label: node.type, icon: Settings2, color: '#94a3b8' };
    const Icon = meta.icon;
    const data = node.data || {};

    return (
        <div className="properties-panel" style={panelStyle}>
            {/* Header */}
            <div className="properties-panel__header">
                <Icon size={16} style={{ color: meta.color, flexShrink: 0 }} />
                <span className="properties-panel__type" style={{ color: meta.color }}>
                    {meta.label}
                </span>
            </div>

            {/* Node ID */}
            <div className="properties-panel__section">
                <div className="properties-panel__field">
                    <label>Node ID</label>
                    <div className="properties-panel__value-mono">{node.id}</div>
                </div>
            </div>

            {/* Custom label */}
            <div className="properties-panel__section">
                <div className="properties-panel__field">
                    <label>Label</label>
                    <input
                        type="text"
                        value={data.label || ''}
                        onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
                        className="strategy-node__input"
                        placeholder="Custom label"
                    />
                </div>
            </div>

            {/* Node notes */}
            <div className="properties-panel__section">
                <div className="properties-panel__field">
                    <label>Notes</label>
                    <textarea
                        value={data.notes || ''}
                        onChange={(e) => updateNodeData(node.id, { notes: e.target.value })}
                        className="strategy-node__input"
                        rows={3}
                        placeholder="Add notes about this node…"
                        style={{ resize: 'vertical', fontFamily: 'var(--font-sans)' }}
                    />
                </div>
            </div>

            {/* Data dump for debugging */}
            <div className="properties-panel__section">
                <div className="properties-panel__field">
                    <label>Configuration (JSON)</label>
                    <pre className="properties-panel__json">
                        {JSON.stringify(data, null, 2)}
                    </pre>
                </div>
            </div>
        </div>
    );
}
