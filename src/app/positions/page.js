'use client';
import { useState, useEffect } from 'react';
import {
    BookOpen, ChevronDown, ChevronRight, Filter,
    TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight,
    Activity, Calendar, Search, Loader2
} from 'lucide-react';

export default function PositionsPage() {
    const [positions, setPositions] = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [isLive, setIsLive] = useState(false);
    const [loading, setLoading] = useState(true);
    const [expandedIdx, setExpandedIdx] = useState(null);
    const [tab, setTab] = useState('positions'); // 'positions' or 'history'
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        async function fetchData() {
            try {
                const statusRes = await fetch('/api/schwab/status');
                const statusData = await statusRes.json();
                if (!statusData.connected) {
                    setLoading(false);
                    return;
                }

                // Fetch accounts to get positions
                const accountsRes = await fetch('/api/schwab/accounts');
                if (accountsRes.ok) {
                    const data = await accountsRes.json();
                    const accts = Array.isArray(data) ? data : [data];
                    const acct = accts[0]?.securitiesAccount || accts[0] || {};
                    setPositions(acct.positions || []);
                    setIsLive(true);
                }

                // Fetch transactions
                const now = new Date();
                const sixMonthsAgo = new Date(now);
                sixMonthsAgo.setMonth(now.getMonth() - 6);
                const txRes = await fetch(
                    `/api/schwab/transactions?startDate=${sixMonthsAgo.toISOString().split('T')[0]}&endDate=${now.toISOString().split('T')[0]}&types=TRADE`
                );
                if (txRes.ok) {
                    const txData = await txRes.json();
                    setTransactions(Array.isArray(txData) ? txData : []);
                }
            } catch (err) {
                console.error('[Positions] Error:', err);
            } finally {
                setLoading(false);
            }
        }
        fetchData();
    }, []);

    // Parse positions
    const parsedPositions = positions.map((p, i) => ({
        idx: i,
        symbol: p.instrument?.symbol || 'N/A',
        type: p.instrument?.assetType || 'EQUITY',
        description: p.instrument?.description || p.instrument?.symbol || '',
        underlyingSymbol: p.instrument?.underlyingSymbol || p.instrument?.symbol || '',
        quantity: p.longQuantity || -(p.shortQuantity || 0),
        avgPrice: p.averagePrice || 0,
        marketValue: p.marketValue || 0,
        currentPrice: p.instrument?.assetType === 'OPTION'
            ? (p.marketValue || 0) / ((p.longQuantity || p.shortQuantity || 1) * 100)
            : (p.marketValue || 0) / (p.longQuantity || p.shortQuantity || 1),
        dayPnl: p.currentDayProfitLoss || 0,
        dayPnlPct: p.currentDayProfitLossPercentage || 0,
        maintenanceReq: p.maintenanceRequirement || 0,
    }));

    // Filter positions
    let filteredPositions = parsedPositions;
    if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        filteredPositions = filteredPositions.filter(p =>
            p.symbol.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q)
        );
    }

    // Parse transactions for history view
    const parsedTransactions = transactions.map((tx, i) => {
        const item = tx.transferItems?.[0] || {};
        const inst = item.instrument || {};
        return {
            idx: i,
            date: tx.tradeDate || tx.transactionDate || '',
            symbol: inst.symbol || inst.underlyingSymbol || 'N/A',
            description: tx.description || inst.description || '',
            type: tx.type || '',
            subType: tx.subAccount || '',
            instruction: item.instruction || '',
            quantity: item.amount || 0,
            price: item.price || 0,
            netAmount: tx.netAmount || 0,
            fees: tx.totalFees || 0,
        };
    });

    // Filter transactions
    let filteredTx = parsedTransactions;
    if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        filteredTx = filteredTx.filter(t =>
            t.symbol.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q)
        );
    }

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh', gap: 8 }}>
                <Loader2 size={18} className="spin" style={{ color: 'var(--text-muted)' }} />
                <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>Loading positions...</span>
            </div>
        );
    }

    if (!isLive) {
        return (
            <div style={{ padding: 40, textAlign: 'center' }}>
                <h2 style={{ color: 'var(--text-primary)', marginBottom: 8 }}>Connect to Schwab</h2>
                <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
                    Go to <strong>Settings → Integrations</strong> to connect your Schwab account and see live data here.
                </p>
            </div>
        );
    }

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">Trade Journal</h1>
                    <p className="page-subtitle">
                        Your live positions and trade history from Schwab
                        <span style={{
                            marginLeft: 8,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            color: '#10b981',
                            fontSize: 11,
                            fontWeight: 600,
                        }}>
                            <Activity size={12} /> LIVE
                        </span>
                    </p>
                </div>
            </div>

            {/* Tab Switcher + Search */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 'var(--space-lg)', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                    <button
                        className={tab === 'positions' ? 'btn-primary' : 'btn-secondary'}
                        onClick={() => setTab('positions')}
                        style={{ padding: '6px 16px', fontSize: 13 }}
                    >
                        Positions ({parsedPositions.length})
                    </button>
                    <button
                        className={tab === 'history' ? 'btn-primary' : 'btn-secondary'}
                        onClick={() => setTab('history')}
                        style={{ padding: '6px 16px', fontSize: 13 }}
                    >
                        Trade History ({parsedTransactions.length})
                    </button>
                </div>
                <div style={{ flex: 1, position: 'relative', minWidth: 200 }}>
                    <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                        type="text"
                        className="form-input"
                        placeholder="Search by symbol..."
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        style={{ paddingLeft: 32, fontSize: 13, width: '100%' }}
                    />
                </div>
            </div>

            {/* Positions Tab */}
            {tab === 'positions' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                    {filteredPositions.length === 0 ? (
                        <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                            No open positions
                        </div>
                    ) : (
                        filteredPositions.map(p => (
                            <div key={p.idx} className="card" style={{ overflow: 'hidden', transition: 'all 0.2s' }}>
                                <div
                                    onClick={() => setExpandedIdx(expandedIdx === p.idx ? null : p.idx)}
                                    style={{
                                        padding: '16px 20px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 16,
                                        cursor: 'pointer',
                                        transition: 'background 0.15s',
                                    }}
                                    className="trade-card-header"
                                >
                                    <div style={{ color: 'var(--text-muted)' }}>
                                        {expandedIdx === p.idx ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                    </div>

                                    <div style={{ width: 70, fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
                                        {p.symbol.length > 8 ? p.underlyingSymbol : p.symbol}
                                    </div>

                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>
                                            {p.description || p.symbol}
                                        </div>
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                            {p.type} · Qty: {p.quantity} · Avg: ${p.avgPrice.toFixed(2)}
                                        </div>
                                    </div>

                                    <span className={`badge ${p.quantity > 0 ? 'badge-green' : 'badge-blue'}`} style={{ fontSize: 11 }}>
                                        {p.quantity > 0 ? 'Long' : 'Short'}
                                    </span>

                                    <div style={{ width: 120, textAlign: 'right' }}>
                                        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
                                            ${p.marketValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                        </div>
                                        <div className={p.dayPnl >= 0 ? 'stat-positive' : 'stat-negative'} style={{ fontSize: 12 }}>
                                            {p.dayPnl >= 0 ? '+' : ''}${p.dayPnl.toFixed(2)} ({p.dayPnlPct >= 0 ? '+' : ''}{p.dayPnlPct.toFixed(2)}%)
                                        </div>
                                    </div>
                                </div>

                                {/* Expanded details */}
                                {expandedIdx === p.idx && (
                                    <div style={{
                                        borderTop: '1px solid var(--border-subtle)',
                                        padding: '16px 20px',
                                        background: 'var(--bg-tertiary)',
                                        animation: 'fadeIn 0.2s ease',
                                    }}>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
                                            <div>
                                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Full Symbol</div>
                                                <div style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'var(--font-mono, monospace)' }}>{p.symbol}</div>
                                            </div>
                                            <div>
                                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Asset Type</div>
                                                <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{p.type}</div>
                                            </div>
                                            <div>
                                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Quantity</div>
                                                <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{p.quantity}</div>
                                            </div>
                                            <div>
                                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Avg Price</div>
                                                <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>${p.avgPrice.toFixed(2)}</div>
                                            </div>
                                            <div>
                                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Market Value</div>
                                                <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>${p.marketValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                                            </div>
                                            <div>
                                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Maintenance Req</div>
                                                <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>${p.maintenanceReq.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
            )}

            {/* Trade History Tab */}
            {tab === 'history' && (
                <div className="card">
                    {filteredTx.length === 0 ? (
                        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                            No trade history found for the last 6 months.
                        </div>
                    ) : (
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Symbol</th>
                                    <th>Action</th>
                                    <th>Qty</th>
                                    <th>Price</th>
                                    <th>Net Amount</th>
                                    <th>Fees</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredTx.map(t => (
                                    <tr key={t.idx}>
                                        <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                                            {t.date ? new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
                                        </td>
                                        <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                            {t.symbol}
                                        </td>
                                        <td style={{ fontSize: 12 }}>
                                            {t.instruction || t.type}
                                        </td>
                                        <td>{t.quantity}</td>
                                        <td>${t.price.toFixed(2)}</td>
                                        <td className={t.netAmount >= 0 ? 'stat-positive' : 'stat-negative'}>
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                {t.netAmount >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                                {t.netAmount >= 0 ? '+' : ''}${t.netAmount.toFixed(2)}
                                            </span>
                                        </td>
                                        <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                                            ${t.fees.toFixed(2)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}
        </div>
    );
}
