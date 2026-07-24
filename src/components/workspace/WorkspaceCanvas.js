'use client';
import { useState, useCallback, useRef, useEffect } from 'react';
import { Plus, LayoutGrid, RotateCcw } from 'lucide-react';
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
import AnalysisWidget from '@/components/widgets/AnalysisWidget';

const WIDGET_COMPONENTS = {
    chart: ChartWidget,
    'options-chain': OptionsChainWidget,
    pnl: PnlWidget,
    positions: PositionsWidget,
    greeks: GreeksWidget,
    watchlist: WatchlistWidget,
    calendar: CalendarWidget,
    analysis: AnalysisWidget,
};

const COLS = 12;
const ROW_HEIGHT = 80;
const GAP = 10;

// ── Drag & resize state machine ─────────────────────────────────────────

function useGridDrag(layout, onLayoutChange) {
    const containerRef = useRef(null);
    const [dragState, setDragState] = useState(null); // { widgetId, startX, startY, origPos, mode: 'drag'|'resize' }
    const [preview, setPreview] = useState(null);      // { x, y, w, h } — ghost preview in grid units

    const getGridMetrics = useCallback(() => {
        if (!containerRef.current) return null;
        const rect = containerRef.current.getBoundingClientRect();
        const colWidth = (rect.width - GAP * (COLS - 1)) / COLS;
        return { rect, colWidth, rowHeight: ROW_HEIGHT };
    }, []);

    const handleDragStart = useCallback((e, widgetId, mode = 'drag') => {
        e.preventDefault();
        e.stopPropagation();
        const widget = layout.find(w => w.id === widgetId);
        if (!widget) return;
        setDragState({
            widgetId,
            startX: e.clientX,
            startY: e.clientY,
            origPos: { ...widget.position },
            mode,
        });
        setPreview({ ...widget.position });
    }, [layout]);

    useEffect(() => {
        if (!dragState) return;
        const { widgetId, startX, startY, origPos, mode } = dragState;
        const metrics = getGridMetrics();
        if (!metrics) return;

        const handleMove = (e) => {
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            const { colWidth, rowHeight } = metrics;

            if (mode === 'drag') {
                const newX = Math.max(0, Math.min(COLS - origPos.w, origPos.x + Math.round(dx / (colWidth + GAP))));
                const newY = Math.max(0, origPos.y + Math.round(dy / (rowHeight + GAP)));
                setPreview({ ...origPos, x: newX, y: newY });
            } else {
                // Resize
                const newW = Math.max(2, Math.min(COLS - origPos.x, origPos.w + Math.round(dx / (colWidth + GAP))));
                const newH = Math.max(2, origPos.h + Math.round(dy / (rowHeight + GAP)));
                setPreview({ ...origPos, w: newW, h: newH });
            }
        };

        const handleUp = () => {
            if (preview) {
                onLayoutChange(widgetId, preview);
            }
            setDragState(null);
            setPreview(null);
        };

        window.addEventListener('mousemove', handleMove);
        window.addEventListener('mouseup', handleUp);
        return () => {
            window.removeEventListener('mousemove', handleMove);
            window.removeEventListener('mouseup', handleUp);
        };
    }, [dragState, preview, getGridMetrics, onLayoutChange]);

    return { containerRef, dragState, preview, handleDragStart };
}

// ── Auto-position helper ────────────────────────────────────────────────

function autoPosition(layout) {
    if (!layout || layout.length === 0) return { x: 0, y: 0, w: 6, h: 4 };
    let maxBottom = 0;
    for (const wg of layout) {
        const bottom = (wg.position?.y || 0) + (wg.position?.h || 4);
        if (bottom > maxBottom) maxBottom = bottom;
    }
    const lastRowWidgets = layout.filter(wg => (wg.position?.y || 0) + (wg.position?.h || 4) === maxBottom);
    const lastRowRight = lastRowWidgets.reduce((max, wg) => Math.max(max, (wg.position?.x || 0) + (wg.position?.w || 6)), 0);
    if (lastRowRight + 6 <= 12) return { x: lastRowRight, y: maxBottom - 4, w: 6, h: 4 };
    return { x: 0, y: maxBottom, w: 6, h: 4 };
}

// ── Default layout presets ──────────────────────────────────────────────

const DEFAULT_PRESETS = {
    overview: [
        { type: 'chart',    config: { symbol: 'SPY', timeframe: '1Day' }, position: { x: 0, y: 0, w: 8, h: 4 } },
        { type: 'watchlist', config: {},                                   position: { x: 8, y: 0, w: 4, h: 4 } },
        { type: 'positions', config: { filter: 'all' },                   position: { x: 0, y: 4, w: 6, h: 4 } },
        { type: 'pnl',      config: { period: 'ytd' },                   position: { x: 6, y: 4, w: 6, h: 4 } },
    ],
    options: [
        { type: 'options-chain', config: { symbol: 'SPY', dteMax: 60 }, position: { x: 0, y: 0, w: 12, h: 5 } },
        { type: 'greeks',        config: {},                            position: { x: 0, y: 5, w: 4, h: 3 } },
        { type: 'positions',     config: { filter: 'options' },         position: { x: 4, y: 5, w: 8, h: 3 } },
    ],
};

// ── Main component ──────────────────────────────────────────────────────

export default function WorkspaceCanvas() {
    const { activeWorkspace, dispatch } = useWorkspace();
    const [showPicker, setShowPicker] = useState(false);
    const [showPresets, setShowPresets] = useState(false);
    const layout = activeWorkspace?.layout || [];

    const handleLayoutChange = useCallback((widgetId, newPos) => {
        dispatch({
            type: 'UPDATE_WIDGET',
            payload: { widgetId, updates: { position: newPos } },
        });
    }, [dispatch]);

    const { containerRef, dragState, preview, handleDragStart } = useGridDrag(layout, handleLayoutChange);

    const handleAddWidget = (type) => {
        dispatch({ type: 'ADD_WIDGET', payload: { widget: { type } } });
        setShowPicker(false);
    };

    const handleResetLayout = () => {
        // Re-auto-position all widgets
        const newLayout = layout.map((w, i) => ({
            ...w,
            position: { x: (i % 2) * 6, y: Math.floor(i / 2) * 4, w: 6, h: 4 },
        }));
        dispatch({
            type: 'SET_LAYOUT',
            payload: { layout: newLayout },
        });
    };

    const handleApplyPreset = (presetKey) => {
        const preset = DEFAULT_PRESETS[presetKey];
        if (!preset) return;
        const newLayout = preset.map((w, i) => {
            const widgetDef = WIDGET_TYPES[w.type];
            return {
                id: `w-${Date.now()}-${i}`,
                type: w.type,
                config: { ...(widgetDef?.defaultConfig || {}), ...w.config },
                position: w.position,
            };
        });
        dispatch({ type: 'SET_LAYOUT', payload: { layout: newLayout } });
        setShowPresets(false);
    };

    // Calculate grid height
    const maxBottom = layout.reduce((max, w) => {
        const pos = dragState?.widgetId === w.id && preview ? preview : (w.position || { x: 0, y: 0, w: 6, h: 4 });
        return Math.max(max, pos.y + pos.h);
    }, 4);

    if (layout.length === 0) {
        return (
            <div className="workspace-canvas-empty">
                <LayoutGrid size={32} style={{ opacity: 0.3, marginBottom: 12 }} />
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 16 }}>
                    This workspace has no widgets yet.
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn-primary" onClick={() => setShowPicker(true)} style={{ fontSize: 13 }}>
                        <Plus size={14} /> Add Widget
                    </button>
                    <div style={{ position: 'relative' }}>
                        <button className="btn-secondary" onClick={() => setShowPresets(!showPresets)} style={{ fontSize: 13 }}>
                            Use Preset Layout
                        </button>
                        {showPresets && (
                            <PresetPicker onSelect={handleApplyPreset} onClose={() => setShowPresets(false)} />
                        )}
                    </div>
                </div>
                {showPicker && <WidgetPicker onSelect={handleAddWidget} onClose={() => setShowPicker(false)} />}
            </div>
        );
    }

    return (
        <div>
            {/* Toolbar */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10, gap: 6, position: 'relative' }}>
                <button
                    className="btn-secondary"
                    onClick={handleResetLayout}
                    style={{ fontSize: 11, padding: '5px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
                    title="Reset widget positions to default grid"
                >
                    <RotateCcw size={12} /> Reset Layout
                </button>
                <div style={{ position: 'relative' }}>
                    <button className="btn-secondary" onClick={() => setShowPresets(!showPresets)} style={{ fontSize: 11, padding: '5px 10px' }}>
                        Presets
                    </button>
                    {showPresets && <PresetPicker onSelect={handleApplyPreset} onClose={() => setShowPresets(false)} />}
                </div>
                <div style={{ position: 'relative' }}>
                    <button className="btn-secondary" onClick={() => setShowPicker(!showPicker)} style={{ fontSize: 11, padding: '5px 10px' }}>
                        <Plus size={12} /> Add Widget
                    </button>
                    {showPicker && <WidgetPicker onSelect={handleAddWidget} onClose={() => setShowPicker(false)} />}
                </div>
            </div>

            {/* Grid layout with drag support */}
            <div
                ref={containerRef}
                className="workspace-grid"
                style={{
                    gridTemplateRows: `repeat(${maxBottom}, ${ROW_HEIGHT}px)`,
                    position: 'relative',
                }}
            >
                {layout.map(widget => {
                    const Component = WIDGET_COMPONENTS[widget.type];
                    if (!Component) return null;

                    const isDragging = dragState?.widgetId === widget.id;
                    const pos = isDragging && preview ? preview : (widget.position || { x: 0, y: 0, w: 6, h: 4 });

                    return (
                        <div
                            key={widget.id}
                            className={`workspace-grid-item${isDragging ? ' dragging' : ''}`}
                            style={{
                                gridColumn: `${pos.x + 1} / span ${pos.w}`,
                                gridRow: `${pos.y + 1} / span ${pos.h}`,
                                transition: isDragging ? 'none' : 'all 0.2s ease',
                                opacity: isDragging ? 0.85 : 1,
                                zIndex: isDragging ? 10 : 1,
                            }}
                        >
                            <WidgetFrame
                                widget={widget}
                                onDragStart={(e) => handleDragStart(e, widget.id, 'drag')}
                                onResizeStart={(e) => handleDragStart(e, widget.id, 'resize')}
                            >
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
                {Object.entries(WIDGET_TYPES).filter(([, def]) => !def.pinOnly).map(([type, def]) => (
                    <button key={type} className="widget-picker__item" onClick={() => onSelect(type)}>
                        <span style={{ fontWeight: 500 }}>{def.label}</span>
                    </button>
                ))}
            </div>
        </>
    );
}

// ── Preset Picker ─────────────────────────────────────────────────────────

function PresetPicker({ onSelect, onClose }) {
    return (
        <>
            <div className="widget-picker-backdrop" onClick={onClose} />
            <div className="widget-picker" style={{ minWidth: 200 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
                    Layout presets
                </div>
                <button className="widget-picker__item" onClick={() => onSelect('overview')}>
                    <span style={{ fontWeight: 500 }}>Overview</span>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)', display: 'block' }}>
                        Chart + Watchlist + Positions + P&L
                    </span>
                </button>
                <button className="widget-picker__item" onClick={() => onSelect('options')}>
                    <span style={{ fontWeight: 500 }}>Options Trading</span>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)', display: 'block' }}>
                        Options Chain + Greeks + Positions
                    </span>
                </button>
            </div>
        </>
    );
}
