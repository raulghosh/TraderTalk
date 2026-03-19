'use client';
import { createContext, useContext, useReducer, useEffect } from 'react';
import { defaultWorkspaces } from '@/lib/mockData';

const WorkspaceContext = createContext();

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
        case 'LOAD':
            return action.payload;
        default:
            return state;
    }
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
