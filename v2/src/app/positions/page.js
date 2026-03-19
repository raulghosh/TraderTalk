'use client';
import { useState } from 'react';
import {
    BookOpen, ChevronDown, ChevronRight, Filter,
    TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight,
    Newspaper, Globe, BarChart3, DollarSign, Activity,
    Calendar, Search
} from 'lucide-react';
import { trades, getOpenTrades, getClosedTrades } from '@/lib/mockData';

const FILTERS = ['All', 'Open', 'Closed'];
const REGIMES = ['All Regimes', 'Bull Rally', 'Risk-Off Pullback', 'Low Vol Grind', 'Sideways Chop'];

export default function PositionsPage() {
    const [filter, setFilter] = useState('All');
    const [regimeFilter, setRegimeFilter] = useState('All Regimes');
    const [expandedId, setExpandedId] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');

    let filteredTrades = filter === 'Open'
        ? getOpenTrades()
        : filter === 'Closed'
            ? getClosedTrades()
            : [...trades];

    if (regimeFilter !== 'All Regimes') {
        filteredTrades = filteredTrades.filter(t => t.context.regime === regimeFilter);
    }

    if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        filteredTrades = filteredTrades.filter(t =>
            t.symbol.toLowerCase().includes(q) ||
            t.strategy.toLowerCase().includes(q) ||
            t.instrument.toLowerCase().includes(q)
        );
    }

    filteredTrades.sort((a, b) => new Date(b.date) - new Date(a.date));

    const toggle = (id) => setExpandedId(expandedId === id ? null : id);

    const regimeColor = (regime) => {
        if (regime.includes('Bull')) return '#10b981';
        if (regime.includes('Risk-Off')) return '#ef4444';
        if (regime.includes('Low Vol')) return '#6366f1';
        return '#f59e0b';
    };

    const sentimentIcon = (s) => s === 'bullish' ? '🟢' : s === 'bearish' ? '🔴' : '🟡';

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">Trade Journal</h1>
                    <p className="page-subtitle">Your enriched trading history — click any trade to see the full context</p>
                </div>
            </div>

            {/* Filters */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 'var(--space-lg)', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                    {FILTERS.map(f => (
                        <button
                            key={f}
                            className={filter === f ? 'btn-primary' : 'btn-secondary'}
                            onClick={() => setFilter(f)}
                            style={{ padding: '6px 16px', fontSize: 13 }}
                        >
                            {f}
                        </button>
                    ))}
                </div>
                <select
                    value={regimeFilter}
                    onChange={e => setRegimeFilter(e.target.value)}
                    className="form-input"
                    style={{ padding: '6px 12px', fontSize: 13, minWidth: 160 }}
                >
                    {REGIMES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                <div style={{ flex: 1, position: 'relative', minWidth: 200 }}>
                    <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                        type="text"
                        className="form-input"
                        placeholder="Search by symbol or strategy..."
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        style={{ paddingLeft: 32, fontSize: 13, width: '100%' }}
                    />
                </div>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    {filteredTrades.length} trade{filteredTrades.length !== 1 ? 's' : ''}
                </span>
            </div>

            {/* Trade Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                {filteredTrades.map(t => (
                    <div key={t.id} className="card" style={{ overflow: 'hidden', transition: 'all 0.2s' }}>
                        {/* Trade Header (clickable) */}
                        <div
                            onClick={() => toggle(t.id)}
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
                                {expandedId === t.id ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </div>

                            <div style={{ width: 52, fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
                                {t.symbol}
                            </div>

                            <div style={{ flex: 1 }}>
                                <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>{t.strategy}</div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                    {new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                    {t.closeDate && ` → ${new Date(t.closeDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}
                                </div>
                            </div>

                            <span className={`badge ${t.status === 'open' ? 'badge-green' : 'badge-blue'}`} style={{ fontSize: 11 }}>
                                {t.status === 'open' ? 'Open' : 'Closed'}
                            </span>

                            <span className="badge" style={{
                                background: `${regimeColor(t.context.regime)}15`,
                                color: regimeColor(t.context.regime),
                                border: `1px solid ${regimeColor(t.context.regime)}30`,
                                fontSize: 11,
                            }}>
                                {t.context.regime}
                            </span>

                            <div style={{ width: 100, textAlign: 'right' }}>
                                <div className={t.pnl >= 0 ? 'stat-positive' : 'stat-negative'} style={{ fontWeight: 600, fontSize: 14 }}>
                                    {t.pnl >= 0 ? '+' : ''}${t.pnl.toLocaleString()}
                                </div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                    {t.pnlPct >= 0 ? '+' : ''}{t.pnlPct}%
                                </div>
                            </div>
                        </div>

                        {/* Context Ribbon (expanded) */}
                        {expandedId === t.id && (
                            <div style={{
                                borderTop: '1px solid var(--border-subtle)',
                                padding: '20px',
                                background: 'var(--bg-tertiary)',
                                animation: 'fadeIn 0.2s ease',
                            }}>
                                {/* Trade Details */}
                                <div style={{ marginBottom: 20, fontSize: 13, color: 'var(--text-secondary)' }}>
                                    <span style={{ fontFamily: 'var(--font-mono, monospace)', color: 'var(--text-primary)' }}>{t.instrument}</span>
                                    <span style={{ margin: '0 12px', color: 'var(--border-subtle)' }}>|</span>
                                    Qty: {t.quantity}
                                    <span style={{ margin: '0 12px', color: 'var(--border-subtle)' }}>|</span>
                                    Entry: ${t.price}
                                    {t.closePrice !== null && (
                                        <>
                                            <span style={{ margin: '0 12px', color: 'var(--border-subtle)' }}>|</span>
                                            Exit: ${t.closePrice}
                                        </>
                                    )}
                                </div>

                                {/* Context Grid */}
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
                                    {/* Market Snapshot */}
                                    <div className="context-card">
                                        <div className="context-card-title"><BarChart3 size={13} /> Market Snapshot</div>
                                        <div className="context-grid">
                                            <div className="context-item">
                                                <span className="context-label">SPY</span>
                                                <span className={`context-value ${t.context.market.spyChange >= 0 ? 'stat-positive' : 'stat-negative'}`}>
                                                    ${t.context.market.spy} ({t.context.market.spyChange >= 0 ? '+' : ''}{t.context.market.spyChange}%)
                                                </span>
                                            </div>
                                            <div className="context-item">
                                                <span className="context-label">VIX</span>
                                                <span className="context-value">{t.context.market.vix}</span>
                                            </div>
                                            <div className="context-item">
                                                <span className="context-label">10Y Yield</span>
                                                <span className="context-value">{t.context.market.tenYearYield}%</span>
                                            </div>
                                            <div className="context-item">
                                                <span className="context-label">Fed Rate</span>
                                                <span className="context-value">{t.context.market.fedFundsRate}%</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* News */}
                                    <div className="context-card">
                                        <div className="context-card-title"><Newspaper size={13} /> News at Trade Time</div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            {t.context.news.map((n, i) => (
                                                <div key={i} style={{ fontSize: 12, lineHeight: 1.5 }}>
                                                    <span>{sentimentIcon(n.sentiment)} </span>
                                                    <span style={{ color: 'var(--text-primary)' }}>{n.headline}</span>
                                                    <span style={{ color: 'var(--text-muted)', marginLeft: 6 }}>— {n.source}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Geopolitical */}
                                    <div className="context-card">
                                        <div className="context-card-title"><Globe size={13} /> Geopolitical Context</div>
                                        <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                                            {t.context.geopolitical}
                                        </p>
                                    </div>

                                    {/* Positioning */}
                                    <div className="context-card">
                                        <div className="context-card-title"><Activity size={13} /> Market Positioning</div>
                                        <div className="context-grid">
                                            <div className="context-item">
                                                <span className="context-label">P/C Ratio</span>
                                                <span className={`context-value ${t.context.positioning.putCallRatio > 1 ? 'stat-negative' : 'stat-positive'}`}>
                                                    {t.context.positioning.putCallRatio}
                                                </span>
                                            </div>
                                            <div className="context-item">
                                                <span className="context-label">IV Rank</span>
                                                <span className="context-value">{t.context.positioning.ivRank}</span>
                                            </div>
                                        </div>
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.5 }}>
                                            {t.context.positioning.unusualFlow}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}
