'use client';
import { X, GripHorizontal } from 'lucide-react';
import { useWorkspace, WIDGET_TYPES } from '@/context/WorkspaceProvider';

export default function WidgetFrame({ widget, children, onDragStart, onResizeStart }) {
    const { dispatch } = useWorkspace();
    const typeDef = WIDGET_TYPES[widget.type] || {};
    const title = `${typeDef.label || widget.type}${widget.config?.symbol ? ` · ${widget.config.symbol}` : ''}`;

    const handleRemove = () => {
        dispatch({ type: 'REMOVE_WIDGET', payload: { widgetId: widget.id } });
    };

    return (
        <div className="widget-frame">
            <div
                className="widget-frame__header widget-drag-handle"
                onMouseDown={onDragStart}
                style={{ cursor: onDragStart ? 'grab' : 'default' }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {onDragStart && (
                        <GripHorizontal size={12} style={{ color: 'var(--text-muted)', opacity: 0.5, flexShrink: 0 }} />
                    )}
                    <span className="widget-frame__title">{title}</span>
                </div>
                <div className="widget-frame__actions">
                    <button className="widget-frame__btn" onClick={handleRemove} title="Remove widget">
                        <X size={12} />
                    </button>
                </div>
            </div>
            <div className="widget-frame__body">
                {children}
            </div>
            {/* Resize handle */}
            {onResizeStart && (
                <div
                    className="widget-resize-handle"
                    onMouseDown={onResizeStart}
                    title="Drag to resize"
                />
            )}
        </div>
    );
}
