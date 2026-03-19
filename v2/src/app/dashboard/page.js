'use client';
import { useState, useEffect, useRef } from 'react';
import {
    DollarSign, TrendingUp, TrendingDown, Wallet, PiggyBank,
    ArrowUpRight, ArrowDownRight, Clock, Activity
} from 'lucide-react';
import { accountFunding, trades } from '@/lib/mockData';

export default function DashboardPage() {
    const recentTrades = [...trades].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);
    const openCount = trades.filter(t => t.status === 'open').length;
    const closedCount = trades.filter(t => t.status === 'closed').length;
    const winCount = trades.filter(t => t.status === 'closed' && t.pnl > 0).length;
    const winRate = closedCount > 0 ? ((winCount / closedCount) * 100).toFixed(0) : 0;

    const chartRef = useRef(null);
    const chartInstance = useRef(null);

    useEffect(() => {
        let cleanup = () => {};
        if (chartRef.current) {
            import('lightweight-charts').then(({ createChart }) => {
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

                const series = chart.addAreaSeries({
                    lineColor: '#6366f1',
                    topColor: 'rgba(99,102,241,0.3)',
                    bottomColor: 'rgba(99,102,241,0.01)',
                    lineWidth: 2,
                });

                series.setData(accountFunding.equityHistory.map(d => ({
                    time: d.date,
                    value: d.equity,
                })));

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
    }, []);

    const regimeColor = (regime) => {
        if (regime.includes('Bull')) return '#10b981';
        if (regime.includes('Risk-Off')) return '#ef4444';
        if (regime.includes('Low Vol')) return '#6366f1';
        return '#f59e0b';
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">Account Overview</h1>
                    <p className="page-subtitle">Mar 18, 2026 · Your trading memory at a glance</p>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="dashboard-grid">
                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><DollarSign size={14} /> Equity</span>
                    </div>
                    <div className="card-value">${accountFunding.currentEquity.toLocaleString()}</div>
                    <div className="card-subtitle">
                        <span className="stat-positive">
                            +${accountFunding.netPnl.toLocaleString()} ({((accountFunding.netPnl / accountFunding.totalDeposits) * 100).toFixed(1)}%)
                        </span> all-time
                    </div>
                </div>

                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><Wallet size={14} /> Cash Balance</span>
                    </div>
                    <div className="card-value">${accountFunding.cashBalance.toLocaleString()}</div>
                    <div className="card-subtitle">
                        ${accountFunding.marginUsed.toLocaleString()} margin used
                    </div>
                </div>

                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><Activity size={14} /> Open Positions</span>
                    </div>
                    <div className="card-value">{openCount}</div>
                    <div className="card-subtitle">
                        {closedCount} closed · {winRate}% win rate
                    </div>
                </div>

                <div className="card">
                    <div className="card-header">
                        <span className="card-title"><PiggyBank size={14} /> Total Deposited</span>
                    </div>
                    <div className="card-value">${accountFunding.totalDeposits.toLocaleString()}</div>
                    <div className="card-subtitle">
                        $0 withdrawn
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

            {/* Recent Trades */}
            <div className="card">
                <div className="card-header">
                    <span className="card-title"><Clock size={14} /> Recent Trades</span>
                    <span className="badge badge-blue">{trades.length} total</span>
                </div>
                <table className="data-table">
                    <thead>
                        <tr>
                            <th>Date</th>
                            <th>Symbol</th>
                            <th>Strategy</th>
                            <th>P&L</th>
                            <th>Regime</th>
                            <th>VIX</th>
                        </tr>
                    </thead>
                    <tbody>
                        {recentTrades.map(t => (
                            <tr key={t.id}>
                                <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                                    {new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                </td>
                                <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t.symbol}</td>
                                <td>{t.strategy}</td>
                                <td className={t.pnl >= 0 ? 'stat-positive' : 'stat-negative'}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        {t.pnl >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                        {t.pnl >= 0 ? '+' : ''}${t.pnl.toLocaleString()}
                                    </span>
                                </td>
                                <td>
                                    <span className="badge" style={{
                                        background: `${regimeColor(t.context.regime)}15`,
                                        color: regimeColor(t.context.regime),
                                        border: `1px solid ${regimeColor(t.context.regime)}30`,
                                        fontSize: 11,
                                    }}>
                                        {t.context.regime}
                                    </span>
                                </td>
                                <td style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 12 }}>
                                    {t.context.market.vix}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
