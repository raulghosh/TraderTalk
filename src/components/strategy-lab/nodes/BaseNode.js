'use client';
import { memo, useCallback } from 'react';
import { Handle, Position } from '@xyflow/react';
import { X } from 'lucide-react';
import useWorkflowStore from '@/lib/workflowStore';

/**
 * Handle type colours — used to visually distinguish connection types.
 */
const HANDLE_COLORS = {
    data:       '#3b82f6',   // blue
    signal:     '#f59e0b',   // amber
    trigger:    '#10b981',   // green
    order:      '#ef4444',   // red
    sized_order:'#f97316',   // orange
    portfolio:  '#8b5cf6',   // purple
    any:        '#94a3b8',   // slate
};

function handleColor(type) {
    return HANDLE_COLORS[type] || HANDLE_COLORS.any;
}

/**
 * BaseNode — shared visual wrapper for every node type in the workflow canvas.
 *
 * Props:
 *   id          — ReactFlow node id
 *   selected    — whether the node is currently selected
 *   icon        — Lucide icon component
 *   label       — display name (short)
 *   accentColor — hex colour string for the title bar accent
 *   inputs      — [{ id, type, label }]   handles on the left
 *   outputs     — [{ id, type, label }]   handles on the right
 *   children    — body content (form fields rendered by concrete node)
 */
function BaseNode({ id, selected, icon: Icon, label, accentColor = '#6366f1', inputs = [], outputs = [], children }) {
    const removeNode = useWorkflowStore((s) => s.removeNode);

    const onDelete = useCallback((e) => {
        e.stopPropagation();
        removeNode(id);
    }, [id, removeNode]);

    return (
        <div
            className={`strategy-node ${selected ? 'strategy-node--selected' : ''}`}
            style={{ '--node-accent': accentColor }}
        >
            {/* ── Title bar ──────────────────────────────────────── */}
            <div className="strategy-node__header">
                <div className="strategy-node__title">
                    {Icon && <Icon size={14} style={{ color: accentColor, flexShrink: 0 }} />}
                    <span>{label}</span>
                </div>
                <button className="strategy-node__delete" onClick={onDelete} title="Delete node">
                    <X size={12} />
                </button>
            </div>

            {/* ── Body (children from concrete node type) ─────── */}
            <div className="strategy-node__body">
                {children}
            </div>

            {/* ── Input handles (left) ───────────────────────── */}
            {inputs.map((h, i) => (
                <Handle
                    key={`in-${h.id}`}
                    type="target"
                    position={Position.Left}
                    id={h.id}
                    style={{
                        top: `${30 + ((i + 1) / (inputs.length + 1)) * 70}%`,
                        background: handleColor(h.type),
                        width: 10,
                        height: 10,
                        border: '2px solid var(--bg-primary)',
                    }}
                    title={h.label || h.id}
                />
            ))}

            {/* ── Output handles (right) ─────────────────────── */}
            {outputs.map((h, i) => (
                <Handle
                    key={`out-${h.id}`}
                    type="source"
                    position={Position.Right}
                    id={h.id}
                    style={{
                        top: `${30 + ((i + 1) / (outputs.length + 1)) * 70}%`,
                        background: handleColor(h.type),
                        width: 10,
                        height: 10,
                        border: '2px solid var(--bg-primary)',
                    }}
                    title={h.label || h.id}
                />
            ))}
        </div>
    );
}

export default memo(BaseNode);
