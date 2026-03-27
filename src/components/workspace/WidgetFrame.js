'use client';
import { X, Settings } from 'lucide-react';
import { useWorkspace, WIDGET_TYPES } from '@/context/WorkspaceProvider';

export default function WidgetFrame({ widget, children }) {
    const { dispatch } = useWorkspace();
    const typeDef = WIDGET_TYPES[widget.type] || {};
    const title = `${typeDef.label || widget.type}${widget.config?.symbol ? ` · ${widget.config.symbol}` : ''}`;

    const handleRemove = () => {
        dispatch({ type: 'REMOVE_WIDGET', payload: { widgetId: widget.id } });
    };

    return (
        <div className="widget-frame">
            <div className="widget-frame__header">
                <span className="widget-frame__title">{title}</span>
                <div className="widget-frame__actions">
                    <button className="widget-frame__btn" onClick={handleRemove} title="Remove widget">
                        <X size={12} />
                    </button>
                </div>
            </div>
            <div className="widget-frame__body">
                {children}
            </div>
        </div>
    );
}
