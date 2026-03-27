'use client';
import { useState } from 'react';
import { Plus, LayoutGrid } from 'lucide-react';
import { useWorkspace, WIDGET_TYPES } from '@/context/WorkspaceProvider';
import WidgetFrame from './WidgetFrame';

// Dynamic widget imports
import ChartWidget from '@/components/widgets/ChartWidget';
import OptionsChainWidget from '@/components/widgets/OptionsChainWidget';
import PnlWidget from '@/components/widgets/PnlWidget';
import PositionsWidget from '@/components/widgets/PositionsWidget';
import GreeksWidget from '@/components/widgets/GreeksWidget';
import WatchlistWidget from '@/components/widgets/WatchlistWidget';
import CalendarWidget from '@/components/widgets/CalendarWidget';

const WIDGET_COMPONENTS = {
    chart: ChartWidget,
    'options-chain': OptionsChainWidget,
    pnl: PnlWidget,
    positions: PositionsWidget,
    greeks: GreeksWidget,
    watchlist: WatchlistWidget,
    calendar: CalendarWidget,
};

export default function WorkspaceCanvas() {
    const { activeWorkspace, dispatch } = useWorkspace();
    const [showPicker, setShowPicker] = useState(false);
    const layout = activeWorkspace?.layout || [];

    const handleAddWidget = (type) => {
        dispatch({
            type: 'ADD_WIDGET',
            payload: { widget: { type } },
        });
        setShowPicker(false);
    };

    if (layout.length === 0) {
        return (
            <div className="workspace-canvas-empty">
                <LayoutGrid size={32} style={{ opacity: 0.3, marginBottom: 12 }} />
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 16 }}>
                    This workspace has no widgets yet.
                </p>
                <button className="btn-primary" onClick={() => setShowPicker(true)} style={{ fontSize: 13 }}>
                    <Plus size={14} /> Add Widget
                </button>
                {showPicker && <WidgetPicker onSelect={handleAddWidget} onClose={() => setShowPicker(false)} />}
            </div>
        );
    }

    return (
        <div>
            {/* Add widget button */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12, position: 'relative' }}>
                <button className="btn-secondary" onClick={() => setShowPicker(!showPicker)} style={{ fontSize: 12, padding: '6px 12px' }}>
                    <Plus size={13} /> Add Widget
                </button>
                {showPicker && <WidgetPicker onSelect={handleAddWidget} onClose={() => setShowPicker(false)} />}
            </div>

            {/* Grid layout */}
            <div className="workspace-grid">
                {layout.map(widget => {
                    const Component = WIDGET_COMPONENTS[widget.type];
                    if (!Component) return null;

                    const pos = widget.position || { x: 0, y: 0, w: 6, h: 4 };

                    return (
                        <div
                            key={widget.id}
                            className="workspace-grid-item"
                            style={{
                                gridColumn: `${pos.x + 1} / span ${pos.w}`,
                                gridRow: `${pos.y + 1} / span ${pos.h}`,
                            }}
                        >
                            <WidgetFrame widget={widget}>
                                <Component config={widget.config} />
                            </WidgetFrame>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

// ── Widget Picker Dropdown ────────────────────────────────────────────────

function WidgetPicker({ onSelect, onClose }) {
    return (
        <>
            <div className="widget-picker-backdrop" onClick={onClose} />
            <div className="widget-picker">
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
                    Choose a widget
                </div>
                {Object.entries(WIDGET_TYPES).map(([type, def]) => (
                    <button
                        key={type}
                        className="widget-picker__item"
                        onClick={() => onSelect(type)}
                    >
                        <span style={{ fontWeight: 500 }}>{def.label}</span>
                    </button>
                ))}
            </div>
        </>
    );
}
