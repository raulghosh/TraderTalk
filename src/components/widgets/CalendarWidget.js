'use client';
import { useState, useEffect } from 'react';
import { Calendar } from 'lucide-react';

export default function CalendarWidget() {
    const [events, setEvents] = useState(null);

    useEffect(() => {
        fetch('/api/alerts/economic-events')
            .then(r => r.json())
            .then(data => setEvents(data))
            .catch(() => setEvents({ events: [] }));
    }, []);

    if (!events) return <div style={{ padding: 12, color: 'var(--text-tertiary)', fontSize: 12 }}>Loading events...</div>;

    const eventList = events.events || [];

    if (eventList.length === 0) {
        return (
            <div style={{ padding: 16, textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 12 }}>
                <Calendar size={20} style={{ opacity: 0.3, marginBottom: 6 }} />
                <div>No economic events today</div>
            </div>
        );
    }

    return (
        <div style={{ overflow: 'auto', height: '100%', padding: 4 }}>
            {eventList.map((ev, i) => (
                <div key={i} style={{
                    padding: '6px 8px', marginBottom: 4,
                    background: ev.happening ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.03)',
                    borderRadius: 4, borderLeft: `3px solid ${ev.happening ? '#ef4444' : ev.alert5 ? '#f59e0b' : '#6366f1'}`,
                }}>
                    <div style={{ fontSize: 12, fontWeight: 500 }}>{ev.name}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>
                        {ev.time || 'TBD'}
                        {ev.happening && <span style={{ color: '#ef4444', marginLeft: 6 }}>LIVE</span>}
                        {ev.alert5 && !ev.happening && <span style={{ color: '#f59e0b', marginLeft: 6 }}>5 min</span>}
                    </div>
                </div>
            ))}
        </div>
    );
}
