'use client';
import { createContext, useContext, useReducer, useEffect } from 'react';
import { defaultWorkspaces } from '@/lib/mockData';

const WorkspaceContext = createContext();

// ── Widget types available for workspace layouts ──────────────────────────
export const WIDGET_TYPES = {
    chart:          { label: 'Chart',          icon: 'BarChart2',  defaultConfig: { symbol: 'SPY', timeframe: '1Day' } },
    'options-chain':{ label: 'Options Chain',  icon: 'Layers',     defaultConfig: { symbol: 'SPY', dteMax: 60 } },
    pnl:            { label: 'P&L Summary',    icon: 'Target',     defaultConfig: { period: 'ytd' } },
    positions:      { label: 'Positions',      icon: 'BookOpen',   defaultConfig: { filter: 'all' } },
    greeks:         { label: 'Greeks',         icon: 'Activity',   defaultConfig: {} },
    watchlist:      { label: 'Watchlist',      icon: 'Star',       defaultConfig: {} },
    calendar:       { label: 'Calendar',       icon: 'Calendar',   defaultConfig: {} },
    // Pinned from a chat artifact — carries a snapshot in config.data and is
    // not offered in the manual widget picker (pinOnly).
    analysis:       { label: 'Analysis',       icon: 'Activity',   defaultConfig: {}, pinOnly: true },
};

const initialState = {
    workspaces: defaultWorkspaces,
    activeWorkspaceId: 'ws-1',
};

function workspaceReducer(state, action) {
    switch (action.type) {
        case 'SET_ACTIVE':
            return { ...state, activeWorkspaceId: action.payload };

        case 'CREATE_WORKSPACE': {
            const newWs = {
                id: `ws-${Date.now()}`,
                name: action.payload.name,
                watchlist: action.payload.watchlist || ['SPY'],
                createdAt: new Date().toISOString().split('T')[0],
                color: action.payload.color || '#8b5cf6',
                layout: action.payload.layout || [],
            };
            return { ...state, workspaces: [...state.workspaces, newWs], activeWorkspaceId: newWs.id };
        }

        case 'DELETE_WORKSPACE': {
            const filtered = state.workspaces.filter(w => w.id !== action.payload);
            return {
                ...state,
                workspaces: filtered,
                activeWorkspaceId: state.activeWorkspaceId === action.payload ? filtered[0]?.id : state.activeWorkspaceId,
            };
        }

        case 'RENAME_WORKSPACE':
            return {
                ...state,
                workspaces: state.workspaces.map(w =>
                    w.id === action.payload.id ? { ...w, name: action.payload.name } : w
                ),
            };

        case 'ADD_WIDGET': {
            const { workspaceId, widget } = action.payload;
            const wsId = workspaceId || state.activeWorkspaceId;
            return {
                ...state,
                workspaces: state.workspaces.map(w => {
                    if (w.id !== wsId) return w;
                    const layout = w.layout || [];
                    const widgetDef = WIDGET_TYPES[widget.type];
                    const newWidget = {
                        id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        type: widget.type,
                        config: { ...(widgetDef?.defaultConfig || {}), ...(widget.config || {}) },
                        position: widget.position || autoPosition(layout),
                    };
                    return { ...w, layout: [...layout, newWidget] };
                }),
            };
        }

        case 'REMOVE_WIDGET': {
            const { workspaceId, widgetId } = action.payload;
            const wsId = workspaceId || state.activeWorkspaceId;
            return {
                ...state,
                workspaces: state.workspaces.map(w => {
                    if (w.id !== wsId) return w;
                    return { ...w, layout: (w.layout || []).filter(wg => wg.id !== widgetId) };
                }),
            };
        }

        case 'UPDATE_WIDGET': {
            const { workspaceId, widgetId, updates } = action.payload;
            const wsId = workspaceId || state.activeWorkspaceId;
            return {
                ...state,
                workspaces: state.workspaces.map(w => {
                    if (w.id !== wsId) return w;
                    return {
                        ...w,
                        layout: (w.layout || []).map(wg =>
                            wg.id === widgetId ? { ...wg, ...updates, config: { ...wg.config, ...(updates.config || {}) } } : wg
                        ),
                    };
                }),
            };
        }

        case 'SET_LAYOUT': {
            const { workspaceId, layout } = action.payload;
            const wsId = workspaceId || state.activeWorkspaceId;
            return {
                ...state,
                workspaces: state.workspaces.map(w =>
                    w.id === wsId ? { ...w, layout } : w
                ),
            };
        }

        case 'LOAD': {
            // Migration: ensure all workspaces have a layout field
            const migrated = {
                ...action.payload,
                workspaces: (action.payload.workspaces || []).map(w => ({
                    ...w,
                    layout: w.layout || [],
                })),
            };
            return migrated;
        }

        default:
            return state;
    }
}

/**
 * Auto-position a new widget on the next available grid slot.
 * Uses a 12-column grid. Default widget size: 6 cols × 4 rows.
 */
function autoPosition(layout) {
    if (!layout || layout.length === 0) {
        return { x: 0, y: 0, w: 6, h: 4 };
    }

    // Find the max Y extent
    let maxBottom = 0;
    for (const wg of layout) {
        const bottom = (wg.position?.y || 0) + (wg.position?.h || 4);
        if (bottom > maxBottom) maxBottom = bottom;
    }

    // Check if there's room in the last row
    const lastRowWidgets = layout.filter(wg => (wg.position?.y || 0) + (wg.position?.h || 4) === maxBottom);
    const lastRowRight = lastRowWidgets.reduce((max, wg) => Math.max(max, (wg.position?.x || 0) + (wg.position?.w || 6)), 0);

    if (lastRowRight + 6 <= 12) {
        return { x: lastRowRight, y: maxBottom - 4, w: 6, h: 4 };
    }

    // New row
    return { x: 0, y: maxBottom, w: 6, h: 4 };
}

export function WorkspaceProvider({ children }) {
    const [state, dispatch] = useReducer(workspaceReducer, initialState);

    useEffect(() => {
        const saved = localStorage.getItem('plasma-workspaces');
        if (saved) {
            try {
                dispatch({ type: 'LOAD', payload: JSON.parse(saved) });
            } catch { }
        }
    }, []);

    useEffect(() => {
        localStorage.setItem('plasma-workspaces', JSON.stringify(state));
    }, [state]);

    // Listen for workspace actions dispatched from ChatProvider
    useEffect(() => {
        function handleWorkspaceAction(e) {
            const payload = e.detail;
            if (!payload) return;
            switch (payload.action) {
                case 'create':
                    dispatch({
                        type: 'CREATE_WORKSPACE',
                        payload: { name: payload.name, watchlist: payload.watchlist, layout: payload.layout },
                    });
                    break;
                case 'add_widgets':
                    (payload.widgets || []).forEach(w => {
                        dispatch({ type: 'ADD_WIDGET', payload: { widget: w } });
                    });
                    break;
                case 'remove_widget':
                    if (payload.widgetType) {
                        const active = state.workspaces.find(w => w.id === state.activeWorkspaceId);
                        const target = (active?.layout || []).find(wg => wg.type === payload.widgetType);
                        if (target) dispatch({ type: 'REMOVE_WIDGET', payload: { widgetId: target.id } });
                    }
                    break;
            }
        }
        window.addEventListener('workspace-action', handleWorkspaceAction);
        return () => window.removeEventListener('workspace-action', handleWorkspaceAction);
    }, [state]);

    const activeWorkspace = state.workspaces.find(w => w.id === state.activeWorkspaceId) || state.workspaces[0];

    return (
        <WorkspaceContext.Provider value={{ ...state, activeWorkspace, dispatch }}>
            {children}
        </WorkspaceContext.Provider>
    );
}

export function useWorkspace() {
    const ctx = useContext(WorkspaceContext);
    if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
    return ctx;
}
