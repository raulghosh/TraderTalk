'use client';
import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useAlerts } from '@/context/AlertProvider';

export default function CreateAlertModal({ onClose }) {
    const { createAlert } = useAlerts();
    const [form, setForm] = useState({
        symbol: '', condition: 'above', targetPrice: '',
        channels: ['popup'], message: '',
    });
    const [saving, setSaving] = useState(false);

    function toggleChannel(ch) {
        setForm(f => ({
            ...f,
            channels: f.channels.includes(ch)
                ? f.channels.filter(c => c !== ch)
                : [...f.channels, ch],
        }));
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (!form.symbol || !form.targetPrice) return;
        setSaving(true);
        await createAlert({
            type: 'price',
            symbol: form.symbol.toUpperCase(),
            condition: form.condition,
            targetPrice: parseFloat(form.targetPrice),
            channels: form.channels,
            message: form.message || null,
            createdFrom: 'manual',
        });
        setSaving(false);
        onClose();
    }

    const inputStyle = {
        padding: '9px 12px', borderRadius: 8, width: '100%', boxSizing: 'border-box',
        background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)',
        color: 'var(--text-primary)', fontSize: 13, outline: 'none',
    };

    return (
        <div style={{
            position: 'fixed', inset: 0, zIndex: 10000,
            background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
        }}>
            <div style={{
                background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)',
                borderRadius: 16, padding: 28, width: '100%', maxWidth: 420,
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                    <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)' }}>
                        <Bell size={16} style={{ color: 'var(--accent-primary)' }} /> Create Alert
                    </h2>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                        <X size={18} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                        <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 5, fontWeight: 500 }}>Symbol</label>
                        <input style={inputStyle} value={form.symbol} onChange={e => setForm(f => ({ ...f, symbol: e.target.value }))} placeholder="AAPL, SPY, $SPX…" required />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div>
                            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 5, fontWeight: 500 }}>Condition</label>
                            <select style={{ ...inputStyle, cursor: 'pointer' }} value={form.condition} onChange={e => setForm(f => ({ ...f, condition: e.target.value }))}>
                                <option value="above">Price above</option>
                                <option value="below">Price below</option>
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 5, fontWeight: 500 }}>Target Price ($)</label>
                            <input style={inputStyle} type="number" step="0.01" value={form.targetPrice} onChange={e => setForm(f => ({ ...f, targetPrice: e.target.value }))} placeholder="200.00" required />
                        </div>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 5, fontWeight: 500 }}>Note (optional)</label>
                        <input style={inputStyle} value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))} placeholder="Why this alert matters…" />
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8, fontWeight: 500 }}>Notify via</label>
                        <div style={{ display: 'flex', gap: 8 }}>
                            {[['popup', 'In-app'], ['email', 'Email'], ['sms', 'SMS']].map(([ch, label]) => (
                                <button type="button" key={ch} onClick={() => toggleChannel(ch)} style={{
                                    padding: '5px 12px', borderRadius: 20, fontSize: 12,
                                    border: `1px solid ${form.channels.includes(ch) ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                                    background: form.channels.includes(ch) ? 'rgba(var(--accent-rgb,99,102,241),0.15)' : 'transparent',
                                    color: form.channels.includes(ch) ? 'var(--accent-primary)' : 'var(--text-muted)',
                                    cursor: 'pointer',
                                }}>
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                        <button type="button" onClick={onClose} style={{
                            flex: 1, padding: '10px', borderRadius: 8, fontSize: 13,
                            background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)',
                            color: 'var(--text-secondary)', cursor: 'pointer',
                        }}>
                            Cancel
                        </button>
                        <button type="submit" disabled={saving} style={{
                            flex: 2, padding: '10px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                            background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer',
                        }}>
                            {saving ? 'Creating…' : 'Create Alert'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
