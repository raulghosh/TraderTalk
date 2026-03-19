'use client';
import { useState, useEffect, useRef, useMemo } from 'react';
import {
    DollarSign, TrendingUp, TrendingDown, Wallet,
    ArrowUpRight, ArrowDownRight, Clock, Activity, Zap,
    BarChart2, Lock, Unlock, Target, RefreshCw,
} from 'lucide-react';
import { computeRealizedPnl, computeUnrealizedPnl, filterYtd } from '@/lib/pnlUtils';

// ── helpers ──────────────────────────────────────────────────────────────

function fmtMoney(v, decimals = 0) {
    return `$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: decimals })}`;
}
function fmtPnl(v, decimals = 0) {
    const sign = v > 0 ? '+' : '';
    return `${sign}${v < 0 ? '-' : ''}${fmtMoney(v, decimals)}`;
}

/**
 * Build daily P&L from raw Schwab transactions.
 * Each transaction's netAmount contributes to the day it was traded.
 * Returns [ { date: 'YYYY-MM-DD', pnl: number, cumulative: number } ] sorted ascending.
 */
function buildDailyPnl(transactions) {
    const daily = {};
    for (const tx of transactions) {
        const d = (tx.tradeDate || tx.transactionDate || '').split('T')[0];
        if (!d) continue;
        daily[d] = (daily[d] || 0) + (tx.netAmount || 0);
    }

    const sorted = Object.entries(daily)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, pnl]) => ({ date, pnl }));

    let cum = 0;
    return sorted.map(row => { cum += row.pnl; return { ...row, cumulative: cum }; });
}

// ── main ─────────────────────────────────────────────────────────────────

export default function DashboardPage() {
    const [accountData,  setAccountData]  = useState(null);
    const [positions,    setPositions]    = useState([]);
    const [transactions, setTransactions] = useState([]);  // local store trades
    const [liveTransactions, setLiveTx]  = useState([]);  // recent from Schwab (for table)
    const [isLive,       setIsLive]       = useState(false);
    const [loading,      setLoading]      = useState(true);
    const [lastSyncAt,   setLastSyncAt]   = useState(null);

    const mtmChartRef  = useRef(null);
    const cumChartRef  = useRef(null);
    const mtmChart     = useRef(null);
    const cumChart     = useRef(null);

    // ── fetch ──────────────────────────────────────────────────────────
    useEffect(() => {
        async function fetchAll() {
            try {
                const statusRes = await fetch('/api/schwab/status');
                if (!(await statusRes.json()).connected) { setLoading(false); return; }

                const accountsRes = await fetch('/api/schwab/accounts');
                if (accountsRes.ok) {
                    const data = await accountsRes.json();
                    if (data && !data.error) {
                        setAccountData(data);
                        const accts = Array.isArray(data) ? data : [data];
                        const acct  = accts[0]?.securitiesAccount || accts[0] || {};
                        setPositions(acct.positions || []);
                        setIsLive(true);
                    }
                }

                // Fetch local store trades (longer history, used for charts + P&L)
                const tradesRes = await fetch('/api/trades');
                if (tradesRes.ok) {
                    const td = await tradesRes.json();
                    setTransactions(td.trades || []);
                    setLastSyncAt(td.lastSyncAt);
                }

                // Also fetch recent live trades for the table
                try {
                    const ytdStart = new Date(new Date().getFullYear(), 0, 1).toISOString();
                    const now      = new Date().toISOString();
                    const txRes = await fetch(`/api/schwab/transactions?startDate=${ytdStart}&endDate=${now}&types=TRADE`);
                    if (txRes.ok) {
                        const txData = await txRes.json();
                        if (Array.isArray(txData)) setLiveTx(txData);
                    }
                } catch {}
            } catch (err) {
                console.error('[Dashboard]', err);
            } finally {
                setLoading(false);
            }
        }
        fetchAll();
    }, []);

    // ── balances ────────────────────────────────────────────────────────
    const balances = useMemo(() => {
        if (!accountData) return null;
        const accts = Array.isArray(accountData) ? accountData : [accountData];
        const acct  = accts[0]?.securitiesAccount || accts[0] || {};
        const bal   = acct.currentBalances || acct.initialBalances || {};
        return {
            equity:           bal.liquidationValue || bal.equity || 0,
            cashBalance:      bal.cashBalance || bal.availableFunds || 0,
            marginUsed:       Math.abs(bal.marginBalance || 0),
            longMarketValue:  bal.longMarketValue  || 0,
            shortMarketValue: bal.shortMarketValue || 0,
        };
    }, [accountData]);

    // ── live positions for table ─────────────────────────────────────
    const livePositions = useMemo(() => positions.map(p => ({
        symbol:      p.instrument?.symbol || 'N/A',
        type:        p.instrument?.assetType || 'EQUITY',
        description: p.instrument?.description || p.instrument?.symbol || '',
        quantity:    p.longQuantity || -(p.shortQuantity || 0),
        avgPrice:    p.averagePrice || 0,
        marketValue: p.marketValue  || 0,
        dayPnl:      p.currentDayProfitLoss || 0,
        dayPnlPct:   p.currentDayProfitLossPercentage || 0,
    })), [positions]);

    const totalDayPnl = livePositions.reduce((s, p) => s + p.dayPnl, 0);

    // ── P&L analysis ─────────────────────────────────────────────────
    // Use local store trades for realized P&L (longer history)
    // Fall back to live transactions if local store is empty
    const txSource = transactions.length > 0 ? transactions : liveTransactions;

    // Convert local store trades to the shape pnlUtils expects
    const txForPnl = useMemo(() => txSource.map(t => ({
        tradeDate:       t.tradeDate || t.transactionDate || t.date || '',
        transactionDate: t.transactionDate || t.tradeDate || '',
        netAmount:       t.netAmount || 0,
        transferItems:   t.legs
            ? t.legs.map(l => ({
                instruction: l.instruction || '',
                amount:      l.amount  || 0,
                price:       l.price   || 0,
                instrument: {
                    symbol:           l.symbol           || '',
                    assetType:        l.assetType        || 'EQUITY',
                    underlyingSymbol: l.underlyingSymbol || '',
                },
            }))
            : (t.transferItems || []),
    })), [txSource]);

    const ytdTx      = useMemo(() => filterYtd(txForPnl), [txForPnl]);
    const realized   = useMemo(() => computeRealizedPnl(ytdTx), [ytdTx]);
    const unrealized = useMemo(() => computeUnrealizedPnl(positions), [positions]);

    const ytdTotal          = realized.total + unrealized.total;
    const optionsFuturesPnl = realized.options + realized.futures + unrealized.options + unrealized.futures;
    const stocksPnl         = realized.equity  + unrealized.equity;

    // ── daily MTM data ───────────────────────────────────────────────
    const dailyData = useMemo(() => buildDailyPnl(ytdTx), [ytdTx]);

    // ── MTM chart ─────────────────────────────────────────────────────
    useEffect(() => {
        if (!mtmChartRef.current || dailyData.length === 0) return;
        let cleanup = () => {};
        import('lightweight-charts').then(({ createChart, HistogramSeries }) => {
            if (mtmChart.current) return;
            const chart = createChart(mtmChartRef.current, {
                width:  mtmChartRef.current.clientWidth,
                height: 180,
                layout: { background: { type: 'solid', color: 'transparent' }, textColor: 'rgba(255,255,255,0.45)', fontSize: 10 },
                grid:   { vertLines: { color: 'rgba(255,255,255,0.03)' }, horzLines: { color: 'rgba(255,255,255,0.03)' } },
                rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
                timeScale:       { borderColor: 'rgba(255,255,255,0.08)' },
                crosshair: { vertLine: { color: 'rgba(99,102,241,0.3)' }, horzLine: { color: 'rgba(99,102,241,0.3)' } },
            });

            const series = chart.addSeries(HistogramSeries, {
                priceFormat: { type: 'price', precision: 0, minMove: 1 },
            });
            series.setData(dailyData.map(d => ({
                time:  d.date,
                value: d.pnl,
                color: d.pnl >= 0 ? 'rgba(16,185,129,0.75)' : 'rgba(239,68,68,0.75)',
            })));
            chart.timeScale().fitContent();
            mtmChart.current = chart;

            const obs = new ResizeObserver(() => {
                if (mtmChartRef.current) chart.applyOptions({ width: mtmChartRef.current.clientWidth });
            });
            obs.observe(mtmChartRef.current);
            cleanup = () => { obs.disconnect(); chart.remove(); mtmChart.current = null; };
        });
        return cleanup;
    }, [dailyData]);

    // ── Cumulative P&L chart ──────────────────────────────────────────
    useEffect(() => {
        if (!cumChartRef.current || dailyData.length === 0) return;
        let cleanup = () => {};
        import('lightweight-charts').then(({ createChart, AreaSeries }) => {
            if (cumChart.current) return;
            const chart = createChart(cumChartRef.current, {
                width:  cumChartRef.current.clientWidth,
                height: 180,
                layout: { background: { type: 'solid', color: 'transparent' }, textColor: 'rgba(255,255,255,0.45)', fontSize: 10 },
                grid:   { vertLines: { color: 'rgba(255,255,255,0.03)' }, horzLines: { color: 'rgba(255,255,255,0.03)' } },
                rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
                timeScale:       { borderColor: 'rgba(255,255,255,0.08)' },
                crosshair: { vertLine: { color: 'rgba(99,102,241,0.3)' }, horzLine: { color: 'rgba(99,102,241,0.3)' } },
            });

            const lastVal = dailyData[dailyData.length - 1]?.cumulative || 0;
            const lineColor = lastVal >= 0 ? '#10b981' : '#ef4444';
            const series = chart.addSeries(AreaSeries, {
                lineColor,
                topColor:    lastVal >= 0 ? 'rgba(16,185,129,0.25)'  : 'rgba(239,68,68,0.25)',
                bottomColor: lastVal >= 0 ? 'rgba(16,185,129,0.01)'  : 'rgba(239,68,68,0.01)',
                lineWidth: 2,
                priceFormat: { type: 'price', precision: 0, minMove: 1 },
            });
            series.setData(dailyData.map(d => ({ time: d.date, value: d.cumulative })));
            chart.timeScale().fitContent();
            cumChart.current = chart;

            const obs = new ResizeObserver(() => {
                if (cumChartRef.current) chart.applyOptions({ width: cumChartRef.current.clientWidth });
            });
            obs.observe(cumChartRef.current);
            cleanup = () => { obs.disconnect(); chart.remove(); cumChart.current = null; };
        });
        return cleanup;
    }, [dailyData]);

    // ── recent trades for table (use live transactions) ───────────────
    const recentTrades = useMemo(() => liveTransactions.slice(0, 10).map(tx => {
        const item = tx.transferItems?.[0] || {};
        const inst = item.instrument || {};
        return {
            id:          tx.activityId || tx.transactionId || Math.random(),
            date:        tx.tradeDate || tx.transactionDate || '',
            symbol:      inst.symbol || 'N/A',
            description: tx.description || inst.description || '',
            amount:      tx.netAmount   || 0,
            quantity:    item.amount    || 0,
            price:       item.price     || 0,
            legCount:    (tx.transferItems || []).filter(i => i.amount && i.price).length,
        };
    }), [liveTransactions]);

    // ── render ────────────────────────────────────────────────────────
    if (loading) return (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: 14 }}>Loading account data…</div>
        </div>
    );
    if (!isLive || !balances) return (
        <div style={{ padding: 40, textAlign: 'center' }}>
            <h2 style={{ color: 'var(--text-primary)', marginBottom: 8 }}>Connect to Schwab</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
                Go to <strong>Settings → Integrations</strong> to connect your Schwab account.
            </p>
        </div>
    );

    return (
        <div>
            {/* Header */}
            <div className="page-header">
                <div>
                    <h1 className="page-title">Account Overview</h1>
                    <p className="page-subtitle">
                        {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        <span style={{ marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4, color: '#10b981', fontSize: 11, fontWeight: 600 }}>
                            <Zap size={12} /> LIVE
                        </span>
                        {lastSyncAt && (
                            <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                                <RefreshCw size={10} style={{ display: 'inline', marginRight: 3 }} />
                                synced {new Date(lastSyncAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                        )}
                    </p>
                </div>
            </div>

            {/* ── Row 1: Account cards ─────────────────────────────── */}
            <div className="dashboard-grid" style={{ marginBottom: 'var(--space-lg)' }}>
                <SummaryCard icon={<DollarSign size={13} />} title="Equity"
                    value={fmtMoney(balances.equity)}
                    sub={`Long ${fmtMoney(balances.longMarketValue)} · Short ${fmtMoney(Math.abs(balances.shortMarketValue))}`}
                />
                <SummaryCard icon={<Wallet size={13} />} title="Cash Balance"
                    value={fmtMoney(balances.cashBalance)}
                    sub={balances.marginUsed > 0 ? `${fmtMoney(balances.marginUsed)} margin used` : 'No margin used'}
                />
                <SummaryCard icon={<Activity size={13} />} title="Open Positions"
                    value={livePositions.length}
                    sub={`${livePositions.filter(p => p.type === 'OPTION').length} options · ${livePositions.filter(p => p.type === 'EQUITY').length} equities`}
                />
                <SummaryCard icon={<TrendingUp size={13} />} title="Day P&L"
                    value={
                        <span className={totalDayPnl >= 0 ? 'stat-positive' : 'stat-negative'}>
                            {fmtPnl(totalDayPnl, 2)}
                        </span>
                    }
                    sub={`Across ${livePositions.length} position${livePositions.length !== 1 ? 's' : ''}`}
                />
            </div>

            {/* ── Row 2: Charts side-by-side ───────────────────────── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><BarChart2 size={13} /> Daily MTM</span>
                        <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>YTD {new Date().getFullYear()}</span>
                    </div>
                    {dailyData.length > 0
                        ? <div ref={mtmChartRef} style={{ width: '100%', minHeight: 180 }} />
                        : <ChartPlaceholder />
                    }
                </div>
                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><TrendingUp size={13} /> Cumulative P&L</span>
                        <span style={{ fontSize: 10, color: dailyData.length > 0 && dailyData[dailyData.length-1]?.cumulative >= 0 ? 'var(--green)' : 'var(--red)' }}>
                            {dailyData.length > 0 ? fmtPnl(dailyData[dailyData.length-1]?.cumulative || 0) : '—'}
                        </span>
                    </div>
                    {dailyData.length > 0
                        ? <div ref={cumChartRef} style={{ width: '100%', minHeight: 180 }} />
                        : <ChartPlaceholder />
                    }
                </div>
            </div>

            {/* ── Row 3: P&L Analysis ──────────────────────────────── */}
            <SectionHeader label="P&L Analysis" sub={`YTD ${new Date().getFullYear()} · FIFO cost basis · ${ytdTx.length} transactions`} />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-md)', marginBottom: 'var(--space-md)' }}>
                <PnlCard icon={<Target size={13} />}   title="YTD Total P&L"      value={ytdTotal}         sub="Realized + Unrealized"           accent="#6366f1" />
                <PnlCard icon={<Lock size={13} />}     title="Crystallized P&L"   value={realized.total}   sub="FIFO-matched closed trades"       accent="#f59e0b" />
                <PnlCard icon={<Unlock size={13} />}   title="Running P&L"        value={unrealized.total} sub="Open positions (unrealized)"      accent="#06b6d4" />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
                <PnlCard icon={<BarChart2 size={13} />}    title="Options & Futures"  value={optionsFuturesPnl}
                    sub={`Cryst. ${fmtPnl(realized.options+realized.futures)} · Open ${fmtPnl(unrealized.options+unrealized.futures)}`}
                    accent="#8b5cf6" />
                <PnlCard icon={<DollarSign size={13} />}   title="Stocks"             value={stocksPnl}
                    sub={`Cryst. ${fmtPnl(realized.equity)} · Open ${fmtPnl(unrealized.equity)}`}
                    accent="#10b981" />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                    <PnlCard icon={<TrendingDown size={13} />} title="STCG ≤ 1 yr"  value={realized.stcg}
                        sub="Short-term gains (est.)" accent="#ef4444" compact />
                    <PnlCard icon={<TrendingUp size={13} />}   title="LTCG > 1 yr"  value={realized.ltcg}
                        sub="Long-term gains (est.)"  accent="#10b981" compact />
                </div>
            </div>

            {/* ── Current Positions table ──────────────────────────── */}
            <div className="card" style={{ marginBottom: 'var(--space-lg)' }}>
                <div className="card-header">
                    <span className="card-title"><Activity size={13} /> Current Positions</span>
                    <span className="badge badge-green">{livePositions.length} open</span>
                </div>
                {livePositions.length > 0 ? (
                    <table className="data-table">
                        <thead>
                            <tr><th>Symbol</th><th>Description</th><th>Qty</th><th>Avg Price</th><th>Mkt Value</th><th>Day P&L</th></tr>
                        </thead>
                        <tbody>
                            {livePositions.map((p, i) => (
                                <tr key={i}>
                                    <td style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 12 }}>
                                        {p.symbol.length > 10 ? p.symbol.substring(0, 6).trim() : p.symbol}
                                    </td>
                                    <td style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {p.description}
                                    </td>
                                    <td style={{ fontSize: 12 }}>{p.quantity}</td>
                                    <td style={{ fontSize: 12 }}>${p.avgPrice.toFixed(2)}</td>
                                    <td style={{ fontSize: 12 }}>${p.marketValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                                    <td className={p.dayPnl >= 0 ? 'stat-positive' : 'stat-negative'}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12 }}>
                                            {p.dayPnl >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                                            {fmtPnl(p.dayPnl, 2)}
                                            <span style={{ fontSize: 10, opacity: 0.7 }}>({p.dayPnlPct >= 0 ? '+' : ''}{p.dayPnlPct.toFixed(2)}%)</span>
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <p style={{ padding: 20, color: 'var(--text-muted)', textAlign: 'center', fontSize: 13 }}>No open positions</p>
                )}
            </div>

            {/* ── Recent Trades table ───────────────────────────────── */}
            <div className="card">
                <div className="card-header">
                    <span className="card-title"><Clock size={13} /> Recent Transactions</span>
                    <span className="badge badge-blue">{recentTrades.length}</span>
                </div>
                {recentTrades.length > 0 ? (
                    <table className="data-table">
                        <thead>
                            <tr><th>Date & Time</th><th>Symbol</th><th>Description</th><th>Qty</th><th>Price</th><th>Net Amount</th></tr>
                        </thead>
                        <tbody>
                            {recentTrades.map(t => (
                                <tr key={t.id}>
                                    <td style={{ color: 'var(--text-muted)', fontSize: 11, whiteSpace: 'nowrap' }}>
                                        {t.date ? new Date(t.date).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                                    </td>
                                    <td style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 12 }}>
                                        {t.symbol.length > 10 ? t.symbol.substring(0, 6).trim() : t.symbol}
                                        {t.legCount > 1 && (
                                            <span style={{ marginLeft: 4, fontSize: 10, color: 'var(--accent-primary)', background: 'var(--accent-glow)', padding: '1px 4px', borderRadius: 99 }}>
                                                {t.legCount}L
                                            </span>
                                        )}
                                    </td>
                                    <td style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {t.description}
                                    </td>
                                    <td style={{ fontSize: 12 }}>{t.quantity}</td>
                                    <td style={{ fontSize: 12 }}>${t.price.toFixed(2)}</td>
                                    <td className={t.amount >= 0 ? 'stat-positive' : 'stat-negative'}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12 }}>
                                            {t.amount >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                                            {fmtPnl(t.amount, 2)}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <p style={{ padding: 20, color: 'var(--text-muted)', textAlign: 'center', fontSize: 13 }}>No recent transactions found.</p>
                )}
            </div>
        </div>
    );
}

// ── sub-components ────────────────────────────────────────────────────────

function SummaryCard({ icon, title, value, sub }) {
    return (
        <div className="card">
            <div className="card-header"><span className="card-title">{icon} {title}</span></div>
            <div className="card-value">{value}</div>
            <div className="card-subtitle">{sub}</div>
        </div>
    );
}

function PnlCard({ icon, title, value, sub, accent, compact = false }) {
    const isPos  = value >= 0;
    const color  = value === 0 ? 'var(--text-muted)' : isPos ? 'var(--green)' : 'var(--red)';
    return (
        <div className="card" style={{ padding: compact ? '11px 14px' : '15px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: compact ? 4 : 7 }}>
                <span style={{ color: accent }}>{icon}</span>
                <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{title}</span>
            </div>
            <div style={{ fontSize: compact ? 17 : 20, fontWeight: 700, color, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
                {fmtPnl(value)}
            </div>
            {sub && <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>{sub}</div>}
            <div style={{ marginTop: compact ? 5 : 8, height: 2, borderRadius: 99, background: 'var(--border-subtle)' }}>
                <div style={{ height: '100%', width: value !== 0 ? '100%' : '0%', background: isPos ? accent : 'var(--red)', borderRadius: 99, opacity: 0.6 }} />
            </div>
        </div>
    );
}

function SectionHeader({ label, sub }) {
    return (
        <div style={{ marginBottom: 'var(--space-md)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{label}</div>
            {sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{sub}</div>}
        </div>
    );
}

function ChartPlaceholder() {
    return (
        <div style={{ height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
            Sync trades to see chart data
        </div>
    );
}
