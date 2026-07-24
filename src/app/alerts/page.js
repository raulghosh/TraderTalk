'use client';
import { useState } from 'react';
import { Bell, Plus, Trash2, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { useAlerts } from '@/context/AlertProvider';
import CreateAlertModal from '@/components/alerts/CreateAlertModal';

const STATUS_COLORS = {
    active:    'var(--accent-primary)',
    triggered: 'var(--green)',
    cancelled: 'var(--text-muted)',
    expired:   'var(--text-muted)',
};
const STATUS_ICONS = {
    active:    Clock,
    triggered: CheckCircle2,
    cancelled: AlertCircle,
    expired:   AlertCircle,
};

export default function AlertsPage() {
    const { alerts, deleteAlert } = useAlerts();
    const [showModal, setShowModal] = useState(false);
    const [filter,    setFilter]    = useState('all');

    const filtered = alerts.filter(a => filter === 'all' || a.status === filter);

    const cardStyle = {
        background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)',
        borderRadius: 10, padding: '14px 16px',
        display: 'flex', alignItems: 'flex-start', gap: 14,
    };

    return (
        <div style={{ padding: 24, maxWidth: 900, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
                <div>
                    <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Bell size={20} style={{ color: 'var(--accent-primary)' }} /> Price Alerts
                    </h1>
                    <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                        {alerts.filter(a => a.status === 'active').length} active alert{alerts.filter(a => a.status === 'active').length !== 1 ? 's' : ''}
                    </p>
                </div>
                <button onClick={() => setShowModal(true)} style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '9px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                    background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer',
                }}>
                    <Plus size={15} /> New Alert
                </button>
            </div>

            {/* Filter tabs */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
                {[['all', 'All'], ['active', 'Active'], ['triggered', 'Triggered']].map(([id, label]) => (
                    <button key={id} onClick={() => setFilter(id)} style={{
                        padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 500,
                        background: filter === id ? 'var(--accent-primary)' : 'var(--bg-tertiary)',
                        color: filter === id ? 'white' : 'var(--text-muted)',
                        border: '1px solid var(--border-subtle)', cursor: 'pointer',
                    }}>
                        {label}
                    </button>
                ))}
            </div>

            {filtered.length === 0 ? (
                <div style={{
                    background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)',
                    borderRadius: 12, padding: 48, textAlign: 'center',
                }}>
                    <Bell size={32} style={{ color: 'var(--text-muted)', marginBottom: 12 }} />
                    <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: 14 }}>
                        {filter === 'all' ? 'No alerts yet. Create one to get started!' : `No ${filter} alerts.`}
                    </p>
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {filtered.map(alert => {
                        const Icon = STATUS_ICONS[alert.status] || Clock;
                        return (
                            <div key={alert.id} style={cardStyle}>
                                <div style={{
                                    width: 36, height: 36, borderRadius: 8, flexShrink: 0,
                                    background: 'var(--bg-tertiary)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}>
                                    <Icon size={16} style={{ color: STATUS_COLORS[alert.status] || 'var(--text-muted)' }} />
                                </div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                                        <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                                            {alert.symbol}
                                        </span>
                                        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                                            {alert.condition} ${alert.targetPrice?.toLocaleString()}
                                        </span>
                                        <span style={{
                                            fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20,
                                            background: STATUS_COLORS[alert.status] + '22',
                                            color: STATUS_COLORS[alert.status],
                                        }}>
                                            {alert.status}
                                        </span>
                                    </div>
                                    {alert.message && (
                                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{alert.message}</div>
                                    )}
                                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                                        Created {new Date(alert.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                        {alert.triggeredAt && <> · Triggered {new Date(alert.triggeredAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at ${alert.triggeredPrice}</>}
                                        {' · via '}{alert.channels?.join(', ')}
                                    </div>
                                </div>
                                <button onClick={() => deleteAlert(alert.id)} style={{
                                    background: 'none', border: 'none', cursor: 'pointer',
                                    color: 'var(--text-muted)', padding: 4, flexShrink: 0,
                                }}>
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            {showModal && <CreateAlertModal onClose={() => setShowModal(false)} />}
        </div>
    );
}
