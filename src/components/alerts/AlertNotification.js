'use client';
import { useAlerts } from '@/context/AlertProvider';
import { Bell, X } from 'lucide-react';

export default function AlertNotifications() {
    const { triggered, dismissTriggered } = useAlerts();
    if (triggered.length === 0) return null;

    return (
        <div style={{
            position: 'fixed', top: 60, right: 16, zIndex: 9999,
            display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 340,
        }}>
            {triggered.map(alert => (
                <div key={alert.id} style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--accent-primary)',
                    borderRadius: 10, padding: '12px 14px',
                    boxShadow: '0 4px 24px rgba(0,0,0,0.4)',
                    display: 'flex', gap: 10, alignItems: 'flex-start',
                    animation: 'slideIn 0.3s ease',
                }}>
                    <div style={{
                        width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                        background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                        <Bell size={15} color="white" />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                            🔔 Alert Triggered: {alert.symbol}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                            Price {alert.condition} ${alert.targetPrice} — current: ${alert.triggeredPrice}
                        </div>
                        {alert.message && (
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                                {alert.message}
                            </div>
                        )}
                    </div>
                    <button
                        onClick={() => dismissTriggered(alert.id)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 2, flexShrink: 0 }}
                    >
                        <X size={14} />
                    </button>
                </div>
            ))}
        </div>
    );
}
