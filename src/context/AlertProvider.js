'use client';
import { createContext, useContext, useState, useEffect, useCallback } from 'react';

const AlertContext = createContext(null);

export function AlertProvider({ children }) {
    const [alerts,    setAlerts]    = useState([]);
    const [triggered, setTriggered] = useState([]);

    const loadAlerts = useCallback(async () => {
        try {
            const res = await fetch('/api/alerts');
            if (res.ok) setAlerts(await res.json());
        } catch {}
    }, []);

    // Poll for triggered alerts every 30s
    useEffect(() => {
        loadAlerts();
        const interval = setInterval(async () => {
            try {
                const res  = await fetch('/api/alerts/check');
                if (res.ok) {
                    const data = await res.json();
                    if (data.triggered?.length > 0) {
                        setTriggered(prev => [...prev, ...data.triggered]);
                        loadAlerts();
                    }
                }
            } catch {}
        }, 30_000);
        return () => clearInterval(interval);
    }, [loadAlerts]);

    const createAlert = useCallback(async (data) => {
        const res = await fetch('/api/alerts', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify(data),
        });
        if (res.ok) {
            const alert = await res.json();
            setAlerts(prev => [...prev, alert]);
            return alert;
        }
        return null;
    }, []);

    const updateAlert = useCallback(async (id, updates) => {
        const res = await fetch('/api/alerts', {
            method:  'PUT',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ id, ...updates }),
        });
        if (res.ok) {
            const updated = await res.json();
            setAlerts(prev => prev.map(a => a.id === id ? updated : a));
            return updated;
        }
        return null;
    }, []);

    const deleteAlert = useCallback(async (id) => {
        await fetch('/api/alerts', {
            method:  'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ id }),
        });
        setAlerts(prev => prev.filter(a => a.id !== id));
    }, []);

    const dismissTriggered = useCallback((id) => {
        setTriggered(prev => prev.filter(a => a.id !== id));
    }, []);

    const activeCount = alerts.filter(a => a.status === 'active').length;

    return (
        <AlertContext.Provider value={{
            alerts,
            triggered,
            activeCount,
            createAlert,
            updateAlert,
            deleteAlert,
            dismissTriggered,
            loadAlerts,
        }}>
            {children}
        </AlertContext.Provider>
    );
}

export function useAlerts() {
    const ctx = useContext(AlertContext);
    if (!ctx) throw new Error('useAlerts must be used within AlertProvider');
    return ctx;
}
