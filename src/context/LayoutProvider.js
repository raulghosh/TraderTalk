'use client';
import { createContext, useContext, useReducer, useEffect, useCallback, useRef } from 'react';

const LayoutContext = createContext(null);

const STORAGE_KEY = 'plasma-layout';

const DEFAULT_STATE = {
    sidebarMode: 'normal',   // 'normal' | 'collapsed' | 'hidden'
    sidebarWidth: 260,
    chatPanelOpen: false,
};

function loadState() {
    if (typeof window === 'undefined') return DEFAULT_STATE;
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? { ...DEFAULT_STATE, ...JSON.parse(raw) } : DEFAULT_STATE;
    } catch { return DEFAULT_STATE; }
}

function reducer(state, action) {
    switch (action.type) {
        case 'SET_SIDEBAR_MODE': {
            const mode = action.payload;
            const width = mode === 'collapsed' ? 60 : mode === 'hidden' ? 0 : state.sidebarWidth >= 200 ? state.sidebarWidth : 260;
            return { ...state, sidebarMode: mode, sidebarWidth: mode === 'normal' ? width : state.sidebarWidth };
        }
        case 'SET_SIDEBAR_WIDTH':
            return { ...state, sidebarWidth: action.payload, sidebarMode: 'normal' };
        case 'TOGGLE_SIDEBAR': {
            const next = state.sidebarMode === 'normal' ? 'collapsed' : 'normal';
            return reducer(state, { type: 'SET_SIDEBAR_MODE', payload: next });
        }
        case 'TOGGLE_CHAT_PANEL':
            return { ...state, chatPanelOpen: !state.chatPanelOpen };
        case 'SET_CHAT_PANEL':
            return { ...state, chatPanelOpen: action.payload };
        default:
            return state;
    }
}

export function LayoutProvider({ children }) {
    const [state, dispatch] = useReducer(reducer, DEFAULT_STATE, loadState);
    const isHydrated = useRef(false);

    // Persist to localStorage on change (skip initial hydration)
    useEffect(() => {
        if (!isHydrated.current) { isHydrated.current = true; return; }
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                sidebarMode: state.sidebarMode,
                sidebarWidth: state.sidebarWidth,
                chatPanelOpen: state.chatPanelOpen,
            }));
        } catch {}
    }, [state.sidebarMode, state.sidebarWidth, state.chatPanelOpen]);

    const toggleSidebar  = useCallback(() => dispatch({ type: 'TOGGLE_SIDEBAR' }), []);
    const setSidebarMode = useCallback((m) => dispatch({ type: 'SET_SIDEBAR_MODE', payload: m }), []);
    const setSidebarWidth = useCallback((w) => dispatch({ type: 'SET_SIDEBAR_WIDTH', payload: w }), []);
    const toggleChatPanel = useCallback(() => dispatch({ type: 'TOGGLE_CHAT_PANEL' }), []);
    const setChatPanel    = useCallback((v) => dispatch({ type: 'SET_CHAT_PANEL', payload: v }), []);

    // Compute effective sidebar pixel width
    const effectiveSidebarWidth = state.sidebarMode === 'collapsed' ? 60
        : state.sidebarMode === 'hidden' ? 0
        : state.sidebarWidth;

    return (
        <LayoutContext.Provider value={{
            ...state,
            effectiveSidebarWidth,
            toggleSidebar,
            setSidebarMode,
            setSidebarWidth,
            toggleChatPanel,
            setChatPanel,
        }}>
            {children}
        </LayoutContext.Provider>
    );
}

export function useLayout() {
    const ctx = useContext(LayoutContext);
    if (!ctx) throw new Error('useLayout must be used within LayoutProvider');
    return ctx;
}
