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

    // Track which economic event thresholds have already been alerted
    const [alertedThresholds, setAlertedThresholds] = useState(new Set());

    // Poll for triggered price alerts every 30s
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

    // Poll for economic event alerts every 60s
    useEffect(() => {
        async function checkEconomicEvents() {
            try {
                const res = await fetch('/api/alerts/economic-events');
                if (!res.ok) return;
                const data = await res.json();
                if (!data.events?.length) return;

                for (const evt of data.events) {
                    // Check each threshold (30, 15, 5 min) and fire once
                    for (const threshold of [30, 15, 5]) {
                        const key = `${evt.event}-${threshold}`;
                        const isActive = threshold === 30 ? evt.alert30
                            : threshold === 15 ? evt.alert15
                            : evt.alert5;

                        if (isActive && !alertedThresholds.has(key)) {
                            setAlertedThresholds(prev => new Set([...prev, key]));
                            setTriggered(prev => [...prev, {
                                id: `econ-${key}-${Date.now()}`,
                                type: 'economic_event',
                                symbol: evt.event,
                                message: `⏰ ${evt.name} in ${evt.minutesUntil} min (${evt.time})`,
                                triggeredAt: new Date().toISOString(),
                            }]);
                        }
                    }

                    // "Happening now" alert
                    const hapKey = `${evt.event}-now`;
                    if (evt.happening && !alertedThresholds.has(hapKey)) {
                        setAlertedThresholds(prev => new Set([...prev, hapKey]));
                        setTriggered(prev => [...prev, {
                            id: `econ-${hapKey}-${Date.now()}`,
                            type: 'economic_event',
                            symbol: evt.event,
                            message: `🔴 ${evt.name} is being released NOW`,
                            triggeredAt: new Date().toISOString(),
                        }]);
                    }
                }
            } catch {}
        }

        checkEconomicEvents();
        const interval = setInterval(checkEconomicEvents, 60_000);
        return () => clearInterval(interval);
    }, [alertedThresholds]);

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
