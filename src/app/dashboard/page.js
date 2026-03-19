'use client';
import { useState, useEffect, useRef } from 'react';
import {
    DollarSign, TrendingUp, TrendingDown, Wallet, PiggyBank,
    ArrowUpRight, ArrowDownRight, Clock, Activity, Zap
} from 'lucide-react';

export default function DashboardPage() {
    const [accountData, setAccountData] = useState(null);
    const [positions, setPositions] = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [isLive, setIsLive] = useState(false);
    const [loading, setLoading] = useState(true);

    const chartRef = useRef(null);
    const chartInstance = useRef(null);

    useEffect(() => {
        async function fetchAll() {
            try {
                const statusRes = await fetch('/api/schwab/status');
                const statusData = await statusRes.json();
                if (!statusData.connected) {
                    setLoading(false);
                    return;
                }

                // Fetch accounts (positions + balances)
                const accountsRes = await fetch('/api/schwab/accounts');
                if (accountsRes.ok) {
                    const data = await accountsRes.json();
                    if (data && !data.error) {
                        setAccountData(data);
                        // Extract positions from the account data
                        const accts = Array.isArray(data) ? data : [data];
                        const acct = accts[0]?.securitiesAccount || accts[0] || {};
                        const pos = acct.positions || [];
                        setPositions(pos);
                        setIsLive(true);
                    }
                }

                // Fetch transactions (recent trades)
                try {
                    const now = new Date();
                    const threeMonthsAgo = new Date(now);
                    threeMonthsAgo.setMonth(now.getMonth() - 3);
                    const txRes = await fetch(
                        `/api/schwab/transactions?startDate=${threeMonthsAgo.toISOString().split('T')[0]}&endDate=${now.toISOString().split('T')[0]}&types=TRADE`
                    );
                    if (txRes.ok) {
                        const txData = await txRes.json();
                        setTransactions(Array.isArray(txData) ? txData : []);
                    }
                } catch (txErr) {
                    console.warn('[Dashboard] Could not fetch transactions:', txErr.message);
                }
            } catch (err) {
                console.error('[Dashboard] Error:', err);
            } finally {
                setLoading(false);
            }
        }
        fetchAll();
    }, []);

    // Parse account balances
    const balances = (() => {
        if (!accountData) return null;
        const accts = Array.isArray(accountData) ? accountData : [accountData];
        const acct = accts[0]?.securitiesAccount || accts[0] || {};
        const bal = acct.currentBalances || acct.initialBalances || {};
        return {
            equity: bal.liquidationValue || bal.equity || 0,
            cashBalance: bal.cashBalance || bal.availableFunds || bal.cashAvailableForTrading || 0,
            marginUsed: Math.abs(bal.marginBalance || 0),
            longMarketValue: bal.longMarketValue || 0,
            shortMarketValue: bal.shortMarketValue || 0,
            dayPnl: bal.cashBalance && bal.liquidationValue
                ? (bal.liquidationValue - (bal.longMarketValue || 0) - (bal.cashBalance || 0))
                : 0,
        };
    })();

    // Parse positions for display
    const livePositions = positions.map(p => ({
        symbol: p.instrument?.symbol || 'N/A',
        type: p.instrument?.assetType || 'EQUITY',
        description: p.instrument?.description || p.instrument?.symbol || '',
        quantity: p.longQuantity || -(p.shortQuantity || 0),
        avgPrice: p.averagePrice || 0,
        marketValue: p.marketValue || 0,
        dayPnl: p.currentDayProfitLoss || 0,
        dayPnlPct: p.currentDayProfitLossPercentage || 0,
        totalPnl: (p.marketValue || 0) - ((p.averagePrice || 0) * (p.longQuantity || p.shortQuantity || 0)),
    }));

    // Parse recent transactions for display
    const recentTrades = transactions.slice(0, 10).map(tx => {
        const item = tx.transferItems?.[0] || {};
        const inst = item.instrument || {};
        return {
            id: tx.activityId || tx.transactionId || Math.random(),
            date: tx.tradeDate || tx.transactionDate || '',
            symbol: inst.symbol || 'N/A',
            description: tx.description || inst.description || '',
            type: tx.type || 'TRADE',
            amount: tx.netAmount || 0,
            quantity: item.amount || 0,
            price: item.price || 0,
        };
    });

    // Chart effect — only render if we have live data
    useEffect(() => {
        let cleanup = () => {};
        if (chartRef.current && livePositions.length > 0) {
            import('lightweight-charts').then(({ createChart, AreaSeries }) => {
                if (chartInstance.current) return;
                const chart = createChart(chartRef.current, {
                    width: chartRef.current.clientWidth,
                    height: 240,
                    layout: {
                        background: { type: 'solid', color: 'transparent' },
                        textColor: 'rgba(255,255,255,0.5)',
                        fontSize: 11,
                    },
                    grid: {
                        vertLines: { color: 'rgba(255,255,255,0.03)' },
                        horzLines: { color: 'rgba(255,255,255,0.03)' },
                    },
                    rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
                    timeScale: { borderColor: 'rgba(255,255,255,0.08)' },
                    crosshair: {
                        vertLine: { color: 'rgba(99,102,241,0.3)' },
                        horzLine: { color: 'rgba(99,102,241,0.3)' },
                    },
                });

                // Build equity from positions market values as a simple snapshot
                // For now, show a single-point chart with current equity
                const today = new Date().toISOString().split('T')[0];
                const series = chart.addSeries(AreaSeries, {
                    lineColor: '#6366f1',
                    topColor: 'rgba(99,102,241,0.3)',
                    bottomColor: 'rgba(99,102,241,0.01)',
                    lineWidth: 2,
                });

                // If we have transactions, build a rudimentary equity curve from them
                if (transactions.length > 0) {
                    const sorted = [...transactions]
                        .filter(tx => tx.tradeDate || tx.transactionDate)
                        .sort((a, b) => new Date(a.tradeDate || a.transactionDate) - new Date(b.tradeDate || b.transactionDate));

                    let runningPnl = balances?.equity || 0;
                    const points = [];
                    const seenDates = new Set();

                    // Walk backwards from current equity
                    sorted.reverse().forEach(tx => {
                        const d = (tx.tradeDate || tx.transactionDate || '').split('T')[0];
                        if (d && !seenDates.has(d)) {
                            seenDates.add(d);
                            points.push({ time: d, value: runningPnl });
                            runningPnl -= (tx.netAmount || 0);
                        }
                    });

                    points.reverse();
                    if (points.length > 0) {
                        series.setData(points);
                    } else {
                        series.setData([{ time: today, value: balances?.equity || 0 }]);
                    }
                } else {
                    series.setData([{ time: today, value: balances?.equity || 0 }]);
                }

                chart.timeScale().fitContent();
                chartInstance.current = chart;

                const observer = new ResizeObserver(() => {
                    if (chartRef.current) {
                        chart.applyOptions({ width: chartRef.current.clientWidth });
                    }
                });
                observer.observe(chartRef.current);

                cleanup = () => {
                    observer.disconnect();
                    chart.remove();
                    chartInstance.current = null;
                };
            });
        }
        return cleanup;
    }, [balances, transactions, livePositions]);

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: 14 }}>Loading account data...</div>
            </div>
        );
    }

    if (!isLive || !balances) {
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
                    <h1 className="page-title">Account Overview</h1>
                    <p className="page-subtitle">
                        {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · Your trading memory at a glance
                        <span style={{
                            marginLeft: 8,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            color: '#10b981',
                            fontSize: 11,
                            fontWeight: 600,
                        }}>
                            <Zap size={12} /> LIVE
                        </span>
                    </p>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="dashboard-grid">
                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><DollarSign size={14} /> Equity</span>
                    </div>
                    <div className="card-value">${balances.equity.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                    <div className="card-subtitle">
                        Long: ${balances.longMarketValue.toLocaleString()} · Short: ${Math.abs(balances.shortMarketValue).toLocaleString()}
                    </div>
                </div>

                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><Wallet size={14} /> Cash Balance</span>
                    </div>
                    <div className="card-value">${balances.cashBalance.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                    <div className="card-subtitle">
                        {balances.marginUsed > 0 ? `$${balances.marginUsed.toLocaleString()} margin used` : 'No margin used'}
                    </div>
                </div>

                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><Activity size={14} /> Open Positions</span>
                    </div>
                    <div className="card-value">{livePositions.length}</div>
                    <div className="card-subtitle">
                        {livePositions.filter(p => p.type === 'OPTION').length} options · {livePositions.filter(p => p.type === 'EQUITY').length} equities
                    </div>
                </div>

                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><TrendingUp size={14} /> Day P&L</span>
                    </div>
                    <div className="card-value">
                        <span className={livePositions.reduce((sum, p) => sum + p.dayPnl, 0) >= 0 ? 'stat-positive' : 'stat-negative'}>
                            {livePositions.reduce((sum, p) => sum + p.dayPnl, 0) >= 0 ? '+' : ''}
                            ${livePositions.reduce((sum, p) => sum + p.dayPnl, 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        </span>
                    </div>
                    <div className="card-subtitle">
                        Across {livePositions.length} position{livePositions.length !== 1 ? 's' : ''}
                    </div>
                </div>
            </div>

            {/* Equity Chart */}
            <div className="card" style={{ marginBottom: 'var(--space-lg)' }}>
                <div className="card-header">
                    <span className="card-title"><TrendingUp size={14} /> Equity Over Time</span>
                </div>
                <div ref={chartRef} style={{ width: '100%', minHeight: 240 }} />
            </div>

            {/* Live Positions */}
            <div className="card" style={{ marginBottom: 'var(--space-lg)' }}>
                <div className="card-header">
                    <span className="card-title"><Activity size={14} /> Current Positions</span>
                    <span className="badge badge-green">{livePositions.length} open</span>
                </div>
                {livePositions.length > 0 ? (
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Symbol</th>
                                <th>Description</th>
                                <th>Qty</th>
                                <th>Avg Price</th>
                                <th>Mkt Value</th>
                                <th>Day P&L</th>
                            </tr>
                        </thead>
                        <tbody>
                            {livePositions.map((p, i) => (
                                <tr key={i}>
                                    <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{p.symbol}</td>
                                    <td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {p.description}
                                    </td>
                                    <td>{p.quantity}</td>
                                    <td>${p.avgPrice.toFixed(2)}</td>
                                    <td>${p.marketValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                                    <td className={p.dayPnl >= 0 ? 'stat-positive' : 'stat-negative'}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                            {p.dayPnl >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                            {p.dayPnl >= 0 ? '+' : ''}${p.dayPnl.toFixed(2)}
                                            <span style={{ fontSize: 11, opacity: 0.7 }}>
                                                ({p.dayPnlPct >= 0 ? '+' : ''}{p.dayPnlPct.toFixed(2)}%)
                                            </span>
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <p style={{ padding: 20, color: 'var(--text-muted)', textAlign: 'center', fontSize: 13 }}>
                        No open positions
                    </p>
                )}
            </div>

            {/* Recent Trades */}
            <div className="card">
                <div className="card-header">
                    <span className="card-title"><Clock size={14} /> Recent Transactions</span>
                    <span className="badge badge-blue">{recentTrades.length} recent</span>
                </div>
                {recentTrades.length > 0 ? (
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Date</th>
                                <th>Symbol</th>
                                <th>Description</th>
                                <th>Qty</th>
                                <th>Price</th>
                                <th>Net Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {recentTrades.map(t => (
                                <tr key={t.id}>
                                    <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                                        {t.date ? new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
                                    </td>
                                    <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t.symbol}</td>
                                    <td style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {t.description}
                                    </td>
                                    <td>{t.quantity}</td>
                                    <td>${t.price.toFixed(2)}</td>
                                    <td className={t.amount >= 0 ? 'stat-positive' : 'stat-negative'}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                            {t.amount >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                            {t.amount >= 0 ? '+' : ''}${t.amount.toFixed(2)}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <p style={{ padding: 20, color: 'var(--text-muted)', textAlign: 'center', fontSize: 13 }}>
                        No recent transactions found. Schwab may take a moment to load historical data.
                    </p>
                )}
            </div>
        </div>
    );
}
