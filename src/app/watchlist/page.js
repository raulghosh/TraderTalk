'use client';
import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, RefreshCw, Star } from 'lucide-react';

function fmt(n, decimals = 2) {
    if (n == null || isNaN(n)) return '—';
    return Number(n).toFixed(decimals);
}

function fmtVolume(n) {
    if (n == null || isNaN(n)) return '—';
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return (n / 1_000).toFixed(0) + 'K';
    return String(n);
}

export default function WatchlistPage() {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [newSymbol, setNewSymbol] = useState('');
    const [newNote, setNewNote] = useState('');
    const [adding, setAdding] = useState(false);
    const [error, setError] = useState(null);
    const [lastRefresh, setLastRefresh] = useState(null);

    const loadWatchlist = useCallback(async () => {
        try {
            const res = await fetch('/api/watchlist');
            if (res.ok) {
                const json = await res.json();
                setItems(json.items || []);
                setLastRefresh(new Date());
            }
        } catch {}
        finally { setLoading(false); }
    }, []);

    useEffect(() => {
        loadWatchlist();
        const interval = setInterval(loadWatchlist, 30000);
        return () => clearInterval(interval);
    }, [loadWatchlist]);

    // Listen for watchlist updates triggered from chat
    useEffect(() => {
        const handler = () => loadWatchlist();
        window.addEventListener('watchlist-updated', handler);
        return () => window.removeEventListener('watchlist-updated', handler);
    }, [loadWatchlist]);

    async function addSymbol() {
        if (!newSymbol.trim()) return;
        setAdding(true);
        setError(null);
        try {
            const res = await fetch('/api/watchlist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    symbol: newSymbol.trim().toUpperCase(),
                    note: newNote.trim(),
                }),
            });
            const data = await res.json();
            if (data.added) {
                setNewSymbol('');
                setNewNote('');
                await loadWatchlist();
            } else {
                setError(data.message || 'Already on watchlist');
            }
        } catch (e) {
            setError(e.message);
        } finally {
            setAdding(false);
        }
    }

    async function removeSymbol(symbol) {
        await fetch(`/api/watchlist/${symbol}`, { method: 'DELETE' });
        setItems(prev => prev.filter(i => i.symbol !== symbol));
    }

    function handleKeyDown(e) {
        if (e.key === 'Enter') addSymbol();
    }

    const changeColor = (change) => {
        if (change == null || isNaN(change)) return 'var(--text-muted)';
        if (change > 0) return 'var(--green, #10b981)';
        if (change < 0) return 'var(--red, #ef4444)';
        return 'var(--text-muted)';
    };

    return (
        <div style={{ padding: '24px', maxWidth: '1200px' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <Star size={22} style={{ color: 'var(--accent, #6366f1)' }} />
                    <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0 }}>Watchlist</h1>
                    <span style={{
                        background: 'var(--card-bg, #1e1e2e)',
                        border: '1px solid var(--border, #2a2a3e)',
                        borderRadius: '12px',
                        padding: '2px 10px',
                        fontSize: '13px',
                        color: 'var(--text-muted)',
                    }}>
                        {items.length} {items.length === 1 ? 'symbol' : 'symbols'}
                    </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {lastRefresh && (
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            Updated {lastRefresh.toLocaleTimeString()}
                        </span>
                    )}
                    <button
                        className="btn-secondary"
                        onClick={loadWatchlist}
                        style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 14px', fontSize: '13px' }}
                    >
                        <RefreshCw size={14} />
                        Refresh
                    </button>
                </div>
            </div>

            {/* Add Symbol Row */}
            <div style={{
                background: 'var(--card-bg, #1e1e2e)',
                border: '1px solid var(--border, #2a2a3e)',
                borderRadius: '12px',
                padding: '16px',
                marginBottom: '20px',
                display: 'flex',
                gap: '10px',
                alignItems: 'center',
                flexWrap: 'wrap',
            }}>
                <input
                    className="form-input"
                    placeholder="Symbol (e.g. AAPL)"
                    value={newSymbol}
                    onChange={e => { setNewSymbol(e.target.value.toUpperCase()); setError(null); }}
                    onKeyDown={handleKeyDown}
                    style={{ width: '160px', textTransform: 'uppercase' }}
                />
                <input
                    className="form-input"
                    placeholder="Note (optional)"
                    value={newNote}
                    onChange={e => setNewNote(e.target.value)}
                    onKeyDown={handleKeyDown}
                    style={{ flex: 1, minWidth: '160px' }}
                />
                <button
                    className="btn-primary"
                    onClick={addSymbol}
                    disabled={adding || !newSymbol.trim()}
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 18px' }}
                >
                    <Plus size={15} />
                    {adding ? 'Adding…' : 'Add Symbol'}
                </button>
                {error && (
                    <span style={{ fontSize: '13px', color: 'var(--red, #ef4444)', width: '100%' }}>{error}</span>
                )}
            </div>

            {/* Table / Empty State */}
            {loading ? (
                <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
                    Loading watchlist…
                </div>
            ) : items.length === 0 ? (
                <div style={{
                    background: 'var(--card-bg, #1e1e2e)',
                    border: '1px dashed var(--border, #2a2a3e)',
                    borderRadius: '12px',
                    padding: '60px 24px',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                }}>
                    <Star size={32} style={{ opacity: 0.3, marginBottom: '12px', display: 'block', margin: '0 auto 12px' }} />
                    <div style={{ fontSize: '16px', marginBottom: '8px' }}>Your watchlist is empty</div>
                    <div style={{ fontSize: '13px' }}>
                        Add symbols via chat (&ldquo;add AAPL to watchlist&rdquo;) or the input above
                    </div>
                </div>
            ) : (
                <div style={{
                    background: 'var(--card-bg, #1e1e2e)',
                    border: '1px solid var(--border, #2a2a3e)',
                    borderRadius: '12px',
                    overflow: 'hidden',
                }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border, #2a2a3e)' }}>
                                {['Symbol', 'Last Price', 'Change', 'Change %', 'Day Range', 'Volume', 'Note', ''].map(h => (
                                    <th key={h} style={{
                                        padding: '12px 16px',
                                        textAlign: h === '' ? 'center' : 'left',
                                        fontSize: '12px',
                                        fontWeight: 600,
                                        color: 'var(--text-muted)',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.04em',
                                        whiteSpace: 'nowrap',
                                    }}>{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((item, idx) => {
                                const q = item.quote;
                                const change = q?.netChange;
                                const changePct = q?.netPercentChangeInDouble;
                                const color = changeColor(change);
                                const changeSign = change > 0 ? '+' : '';

                                return (
                                    <tr
                                        key={item.symbol}
                                        style={{
                                            borderBottom: idx < items.length - 1 ? '1px solid var(--border, #2a2a3e)' : 'none',
                                            transition: 'background 0.15s',
                                        }}
                                        onMouseEnter={e => e.currentTarget.style.background = 'var(--hover-bg, rgba(255,255,255,0.03)'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                    >
                                        <td style={{ padding: '14px 16px', fontWeight: 700, fontSize: '15px' }}>
                                            {item.symbol}
                                        </td>
                                        <td style={{ padding: '14px 16px', fontWeight: 600, fontSize: '15px', fontVariantNumeric: 'tabular-nums' }}>
                                            {q?.lastPrice != null ? `$${fmt(q.lastPrice)}` : '—'}
                                        </td>
                                        <td style={{ padding: '14px 16px', color, fontVariantNumeric: 'tabular-nums' }}>
                                            {change != null ? `${changeSign}${fmt(change)}` : '—'}
                                        </td>
                                        <td style={{ padding: '14px 16px', color, fontVariantNumeric: 'tabular-nums' }}>
                                            {changePct != null ? `${changeSign}${fmt(changePct)}%` : '—'}
                                        </td>
                                        <td style={{ padding: '14px 16px', fontSize: '13px', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                                            {q?.lowPrice != null && q?.highPrice != null
                                                ? `$${fmt(q.lowPrice)} – $${fmt(q.highPrice)}`
                                                : '—'}
                                        </td>
                                        <td style={{ padding: '14px 16px', fontSize: '13px', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                                            {fmtVolume(q?.totalVolume)}
                                        </td>
                                        <td style={{ padding: '14px 16px', fontSize: '13px', color: 'var(--text-muted)', maxWidth: '200px' }}>
                                            {item.note || '—'}
                                        </td>
                                        <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                                            <button
                                                onClick={() => removeSymbol(item.symbol)}
                                                title={`Remove ${item.symbol}`}
                                                style={{
                                                    background: 'none',
                                                    border: 'none',
                                                    cursor: 'pointer',
                                                    color: 'var(--text-muted)',
                                                    padding: '4px',
                                                    borderRadius: '6px',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    transition: 'color 0.15s',
                                                }}
                                                onMouseEnter={e => e.currentTarget.style.color = 'var(--red, #ef4444)'}
                                                onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
