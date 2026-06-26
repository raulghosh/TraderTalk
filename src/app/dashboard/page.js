'use client';
import { useState, useEffect, useRef, useMemo } from 'react';
import {
    DollarSign, TrendingUp, TrendingDown, Wallet,
    ArrowUpRight, ArrowDownRight, Clock, Activity, Zap,
    BarChart2, Lock, Unlock, Target, RefreshCw, AlertTriangle,
    Calendar, Waves, Gauge, ChevronDown, ChevronRight, Layers, Shield, ExternalLink,
} from 'lucide-react';
import { computeRealizedPnl, computeUnrealizedPnl, filterYtd } from '@/lib/pnlUtils';
import { fearGreedColor } from '@/lib/fearGreed';
import { parseOptionSymbol, aggregateGreeks, strategyRiskSummary } from '@/lib/optionUtils';
import { useWorkspace } from '@/context/WorkspaceProvider';
import WorkspaceCanvas from '@/components/workspace/WorkspaceCanvas';

// ── helpers ──────────────────────────────────────────────────────────────

function fmtMoney(v, decimals = 0) {
    return `$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: decimals })}`;
}
function fmtPnl(v, decimals = 0) {
    const sign = v > 0 ? '+' : '';
    return `${sign}${v < 0 ? '-' : ''}${fmtMoney(v, decimals)}`;
}

// ETF recommendations — cheapest by category (static data, AI recs coming soon)
const ETF_PICKS = [
    { category: 'S&P 500',       symbol: 'VOO',  name: 'Vanguard S&P 500 ETF',            er: '0.03%', trackingError: '0.02%', aum: '$560B' },
    { category: 'S&P 500',       symbol: 'SPLG', name: 'SPDR Portfolio S&P 500 ETF',       er: '0.02%', trackingError: '0.03%', aum: '$45B' },
    { category: 'NASDAQ 100',    symbol: 'QQQM', name: 'Invesco NASDAQ 100 ETF',           er: '0.15%', trackingError: '0.04%', aum: '$33B' },
    { category: 'Russell 2000',  symbol: 'VTWO', name: 'Vanguard Russell 2000 ETF',        er: '0.10%', trackingError: '0.05%', aum: '$12B' },
    { category: 'Semiconductors',symbol: 'SMH',  name: 'VanEck Semiconductor ETF',         er: '0.35%', trackingError: '0.08%', aum: '$23B' },
    { category: 'Semiconductors',symbol: 'SOXX', name: 'iShares Semiconductor ETF',        er: '0.35%', trackingError: '0.09%', aum: '$16B' },
];

// ── main ─────────────────────────────────────────────────────────────────

export default function DashboardPage() {
    const { activeWorkspace } = useWorkspace();
    const [viewMode, setViewMode] = useState('default'); // 'default' | 'workspace'
    const [allAccounts,  setAllAccounts]  = useState([]);  // raw Schwab account array
    const [selectedAcctIdx, setSelectedAcctIdx] = useState('all'); // 'all' | index number
    const [accountData,  setAccountData]  = useState(null);
    const [positions,    setPositions]    = useState([]);
    const [transactions, setTransactions] = useState([]);  // local store trades
    const [liveTransactions, setLiveTx]  = useState([]);  // for P&L fallback only
    const [watchlistItems, setWatchlist] = useState([]);
    const [etfQuotes,      setEtfQuotes] = useState({});
    const [isLive,       setIsLive]       = useState(false);
    const [loading,      setLoading]      = useState(true);
    const [lastSyncAt,   setLastSyncAt]   = useState(null);
    const [todayMeta,    setTodayMeta]    = useState(null);
    const [marketVitals, setMarketVitals] = useState(null);
    const [syncing,      setSyncing]      = useState(false);
    const [syncError,    setSyncError]    = useState(null);
    const [strategies,   setStrategies]   = useState([]);
    const [expandedStrats, setExpandedStrats] = useState(new Set());
    const [posGroupBy, setPosGroupBy] = useState('none'); // 'none' | 'underlying' | 'expiry' | 'underlying+expiry'
    const [expandedGroups, setExpandedGroups] = useState(new Set());
    const [connectedBrokers, setConnectedBrokers] = useState([]);  // [{ id, name, connected, accounts }]
    const [activeBroker, setActiveBroker] = useState('schwab');    // 'schwab' | 'all' | broker id

    // (MTM + Cumulative P&L charts removed — focus on options analytics)

    // ── sync trades ───────────────────────────────────────────────────
    async function syncTrades() {
        setSyncing(true);
        setSyncError(null);
        try {
            const res = await fetch('/api/trades/sync', { method: 'POST' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Sync failed');
            // Re-fetch local store trades
            const tradesRes = await fetch('/api/trades');
            if (tradesRes.ok) {
                const td = await tradesRes.json();
                setTransactions(td.trades || []);
                setLastSyncAt(td.lastSyncAt);
            }
        } catch (err) {
            setSyncError(err.message);
        } finally {
            setSyncing(false);
        }
    }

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
                        const accts = Array.isArray(data) ? data : [data];
                        setAllAccounts(accts);
                        setAccountData(data);
                        // Merge positions from ALL accounts by default
                        const allPositions = accts.flatMap(a => (a.securitiesAccount || a)?.positions || []);
                        setPositions(allPositions);
                        setIsLive(true);
                    }
                }

                // Fetch local store trades (longer history, used for charts + P&L)
                const tradesRes = await fetch('/api/trades');
                let localTradesEmpty = true;
                if (tradesRes.ok) {
                    const td = await tradesRes.json();
                    setTransactions(td.trades || []);
                    setLastSyncAt(td.lastSyncAt);
                    localTradesEmpty = !(td.trades?.length > 0);
                }

                // Auto-sync on first visit if local store is empty
                if (localTradesEmpty) {
                    try {
                        setSyncing(true);
                        const syncRes = await fetch('/api/trades/sync', { method: 'POST' });
                        if (syncRes.ok) {
                            const refetchRes = await fetch('/api/trades');
                            if (refetchRes.ok) {
                                const td2 = await refetchRes.json();
                                setTransactions(td2.trades || []);
                                setLastSyncAt(td2.lastSyncAt);
                            }
                        }
                    } catch (e) {
                        console.warn('[Dashboard] Auto-sync failed:', e.message);
                    } finally {
                        setSyncing(false);
                    }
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

                // Fetch today's market context metadata + market vitals in parallel
                try {
                    const todayStr = new Date().toISOString().split('T')[0];
                    const [metaRes, vitalsRes] = await Promise.all([
                        fetch(`/api/metadata?date=${todayStr}`),
                        fetch('/api/schwab/market-vitals'),
                    ]);
                    if (metaRes.ok) {
                        const metaData = await metaRes.json();
                        setTodayMeta(metaData.metadata || null);
                    }
                    if (vitalsRes.ok) {
                        const vitalsData = await vitalsRes.json();
                        if (!vitalsData.error) setMarketVitals(vitalsData);
                    }
                } catch {}

                // Fetch open strategies
                try {
                    const stratRes = await fetch('/api/strategies?status=open');
                    if (stratRes.ok) {
                        const sd = await stratRes.json();
                        setStrategies(sd.strategies || sd || []);
                    }
                } catch {}

                // Fetch watchlist + ETF quotes in parallel
                try {
                    const etfSymbols = [...new Set(ETF_PICKS.map(e => e.symbol))].join(',');
                    const [wlRes, etfRes] = await Promise.all([
                        fetch('/api/watchlist'),
                        fetch(`/api/schwab/quotes?symbols=${encodeURIComponent(etfSymbols)}`),
                    ]);
                    if (wlRes.ok) {
                        const wl = await wlRes.json();
                        setWatchlist(wl.items || []);
                    }
                    if (etfRes.ok) {
                        const eq = await etfRes.json();
                        setEtfQuotes(eq || {});
                    }
                } catch {}
                // Fetch connected broker statuses
                try {
                    const brokerRes = await fetch('/api/broker/status');
                    if (brokerRes.ok) {
                        const bd = await brokerRes.json();
                        setConnectedBrokers(bd.brokers || []);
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

    // ── account selection effect ──────────────────────────────────────────
    useEffect(() => {
        if (!allAccounts.length) return;
        if (selectedAcctIdx === 'all') {
            const allPos = allAccounts.flatMap(a => (a.securitiesAccount || a)?.positions || []);
            setPositions(allPos);
        } else {
            const acct = allAccounts[selectedAcctIdx]?.securitiesAccount || allAccounts[selectedAcctIdx] || {};
            setPositions(acct.positions || []);
        }
    }, [selectedAcctIdx, allAccounts]);

    // ── account labels for dropdown ─────────────────────────────────────
    const accountOptions = useMemo(() => {
        return allAccounts.map((a, i) => {
            const sa = a.securitiesAccount || a;
            const typeLabels = {
                INDIVIDUAL: 'Individual', JOINT: 'Joint', ROTH_IRA: 'Roth IRA',
                TRADITIONAL_IRA: 'Traditional IRA', ROLLOVER_IRA: 'Rollover IRA',
                SEP_IRA: 'SEP IRA', TRUST: 'Trust', CUSTODIAL: 'Custodial',
            };
            const label = typeLabels[sa.type] || sa.type || `Account ${i + 1}`;
            const num = sa.accountNumber ? `···${sa.accountNumber.slice(-4)}` : '';
            return { idx: i, label: num ? `${label} ${num}` : label };
        });
    }, [allAccounts]);

    // ── listen for account-switch events from chat ──────────────────────
    useEffect(() => {
        const handler = (e) => {
            const { accountType, accountIndex } = e.detail || {};
            if (accountIndex === 'all' || accountIndex === -1) {
                setSelectedAcctIdx('all');
            } else if (typeof accountIndex === 'number' && allAccounts[accountIndex]) {
                setSelectedAcctIdx(accountIndex);
            } else if (accountType) {
                const match = allAccounts.findIndex(a => {
                    const sa = a.securitiesAccount || a;
                    return sa.type?.toUpperCase() === accountType.toUpperCase();
                });
                if (match >= 0) setSelectedAcctIdx(match);
            }
        };
        window.addEventListener('account-switch', handler);
        return () => window.removeEventListener('account-switch', handler);
    }, [allAccounts]);

    // ── balances ────────────────────────────────────────────────────────
    const balances = useMemo(() => {
        if (!allAccounts.length) return null;
        const sumBal = (accts) => {
            const result = { equity: 0, cashBalance: 0, marginUsed: 0, longMarketValue: 0, shortMarketValue: 0 };
            accts.forEach(a => {
                const sa = a.securitiesAccount || a;
                const bal = sa.currentBalances || sa.initialBalances || {};
                result.equity           += bal.liquidationValue || bal.equity || 0;
                result.cashBalance      += bal.cashBalance || bal.availableFunds || 0;
                result.marginUsed       += Math.abs(bal.marginBalance || 0);
                result.longMarketValue  += bal.longMarketValue  || 0;
                result.shortMarketValue += bal.shortMarketValue || 0;
            });
            return result;
        };
        if (selectedAcctIdx === 'all') return sumBal(allAccounts);
        return sumBal([allAccounts[selectedAcctIdx]]);
    }, [allAccounts, selectedAcctIdx]);

    // ── live positions for table ─────────────────────────────────────
    const livePositions = useMemo(() => positions.map(p => {
        const symbol = p.instrument?.symbol || 'N/A';
        const parsed = parseOptionSymbol(symbol);
        return {
            symbol,
            type:        p.instrument?.assetType || 'EQUITY',
            description: p.instrument?.description || p.instrument?.symbol || '',
            quantity:    p.longQuantity || -(p.shortQuantity || 0),
            avgPrice:    p.averagePrice || 0,
            marketValue: p.marketValue  || 0,
            dayPnl:      p.currentDayProfitLoss || 0,
            dayPnlPct:   p.currentDayProfitLossPercentage || 0,
            underlying:    parsed?.underlying || symbol,
            expiryKey:     parsed ? `${parsed.year}-${String(parsed.month).padStart(2,'0')}-${String(parsed.day).padStart(2,'0')}` : 'equity',
            expiryDisplay: parsed?.expiryStr || 'Equity',
        };
    }), [positions]);

    // ── position grouping ─────────────────────────────────────────────
    const groupedPositions = useMemo(() => {
        if (posGroupBy === 'none') return null;
        const groups = new Map();
        livePositions.forEach(p => {
            const key = posGroupBy === 'underlying' ? p.underlying
                      : posGroupBy === 'expiry'     ? p.expiryKey
                      : `${p.underlying}|${p.expiryKey}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(p);
        });
        return Array.from(groups.entries())
            .sort(([a], [b]) => {
                if (posGroupBy === 'underlying') return a.localeCompare(b);
                if (posGroupBy === 'expiry') {
                    if (a === 'equity') return 1; if (b === 'equity') return -1;
                    return a.localeCompare(b);
                }
                const [aU, aE] = a.split('|'), [bU, bE] = b.split('|');
                if (aU !== bU) return aU.localeCompare(bU);
                if (aE === 'equity') return 1; if (bE === 'equity') return -1;
                return aE.localeCompare(bE);
            })
            .map(([key, posns]) => {
                const label = posGroupBy === 'underlying' ? key
                    : posGroupBy === 'expiry' ? (key === 'equity' ? 'Equities' : `Exp ${key}`)
                    : (() => { const [u, e] = key.split('|'); return e === 'equity' ? u : `${u} · ${e}`; })();
                return {
                    key, label, posns,
                    totalMktValue: posns.reduce((s, p) => s + p.marketValue, 0),
                    totalDayPnl:   posns.reduce((s, p) => s + p.dayPnl, 0),
                };
            });
    }, [livePositions, posGroupBy]);

    const totalDayPnl = livePositions.reduce((s, p) => s + p.dayPnl, 0);

    // ── Strategy grouping ────────────────────────────────────────────
    const { strategyCards, ungroupedPositions, portfolioRisk } = useMemo(() => {
        if (!strategies.length || !livePositions.length) {
            return { strategyCards: [], ungroupedPositions: livePositions, portfolioRisk: null };
        }

        // Build a set of all symbols claimed by strategies
        const claimedSymbols = new Set();
        const cards = strategies.map(strat => {
            const legs = (strat.positionSymbols || []).map(sym => {
                const pos = livePositions.find(p => p.symbol === sym);
                if (!pos) return null;
                claimedSymbols.add(sym);
                return {
                    ...pos,
                    parsedOption: parseOptionSymbol(sym),
                };
            }).filter(Boolean);

            const greeks = aggregateGreeks(legs);
            const risk   = strategyRiskSummary(strat.type, legs);

            return { ...strat, legs, greeks, risk };
        }).filter(c => c.legs.length > 0);

        const ungrouped = livePositions.filter(p => !claimedSymbols.has(p.symbol));

        // Portfolio-level risk (sum all strategy Greeks)
        let totalTheta = 0, totalDelta = 0;
        cards.forEach(c => {
            if (c.greeks) {
                totalTheta += c.greeks.theta * 100; // convert to $/day
                totalDelta += c.greeks.delta;
            }
        });

        return {
            strategyCards: cards,
            ungroupedPositions: ungrouped,
            portfolioRisk: cards.length > 0 ? { theta: totalTheta, delta: totalDelta, count: cards.length } : null,
        };
    }, [strategies, livePositions]);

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
    const realized   = useMemo(() => computeRealizedPnl(txForPnl), [txForPnl]);
    const unrealized = useMemo(() => computeUnrealizedPnl(positions), [positions]);

    const ytdTotal          = realized.total + unrealized.total;
    const optionsFuturesPnl = realized.options + realized.futures + unrealized.options + unrealized.futures;
    const stocksPnl         = realized.equity  + unrealized.equity;

    // (MTM + Cumulative P&L charts removed — focus on options analytics)

    // (Recent Transactions section removed — replaced with Watchlist below)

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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
                        <h1 className="page-title" style={{ margin: 0 }}>Account Overview</h1>
                        {/* Broker selector */}
                        {connectedBrokers.filter(b => b.connected).length > 0 && (
                            <select
                                value={activeBroker}
                                onChange={e => setActiveBroker(e.target.value)}
                                style={{
                                    fontSize: 12, padding: '4px 10px', borderRadius: 'var(--radius-sm)',
                                    background: 'var(--bg-tertiary)', color: 'var(--accent-primary)',
                                    border: '1px solid var(--accent-primary)', cursor: 'pointer', outline: 'none',
                                    fontWeight: 600,
                                }}
                            >
                                <option value="all">All Brokers</option>
                                {connectedBrokers.filter(b => b.connected).map(b => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                        )}
                        {/* Account selector */}
                        {accountOptions.length > 1 && (
                            <select
                                value={selectedAcctIdx}
                                onChange={e => setSelectedAcctIdx(e.target.value === 'all' ? 'all' : parseInt(e.target.value))}
                                style={{
                                    fontSize: 12, padding: '4px 10px', borderRadius: 'var(--radius-sm)',
                                    background: 'var(--bg-tertiary)', color: 'var(--text-primary)',
                                    border: '1px solid var(--border-subtle)', cursor: 'pointer', outline: 'none',
                                    fontWeight: 600,
                                }}
                            >
                                <option value="all">All Accounts ({allAccounts.length})</option>
                                {accountOptions.map(o => (
                                    <option key={o.idx} value={o.idx}>{o.label}</option>
                                ))}
                            </select>
                        )}
                    </div>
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
                        <button
                            onClick={syncTrades}
                            disabled={syncing}
                            style={{
                                display: 'inline-flex', alignItems: 'center', gap: 4,
                                padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                                background: 'rgba(99,102,241,0.15)', color: '#818cf8', border: '1px solid rgba(99,102,241,0.2)',
                                cursor: syncing ? 'not-allowed' : 'pointer', opacity: syncing ? 0.6 : 1,
                                marginLeft: 8,
                            }}
                        >
                            <RefreshCw size={11} style={{ animation: syncing ? 'spin 1s linear infinite' : 'none' }} />
                            {syncing ? 'Syncing…' : 'Sync Trades'}
                        </button>
                    </p>
                </div>
            </div>
            {/* View Toggle: Default ↔ Workspace */}
            {activeWorkspace?.layout?.length > 0 && (
                <div style={{ display: 'flex', gap: 4, marginBottom: 12, alignItems: 'center' }}>
                    <button
                        className={`btn-secondary${viewMode === 'default' ? ' active' : ''}`}
                        onClick={() => setViewMode('default')}
                        style={{ fontSize: 11, padding: '4px 10px', opacity: viewMode === 'default' ? 1 : 0.5 }}
                    >
                        Default View
                    </button>
                    <button
                        className={`btn-secondary${viewMode === 'workspace' ? ' active' : ''}`}
                        onClick={() => setViewMode('workspace')}
                        style={{ fontSize: 11, padding: '4px 10px', opacity: viewMode === 'workspace' ? 1 : 0.5 }}
                    >
                        Workspace View
                    </button>
                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                        <a
                            href="/workspace"
                            style={{ fontSize: 11, color: 'var(--accent-primary)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 4 }}
                        >
                            Full Workspace Page →
                        </a>
                        <button
                            onClick={() => {
                                const url = `${window.location.origin}/workspace?id=${activeWorkspace?.id}`;
                                window.open(url, `workspace-${activeWorkspace?.id}`, 'width=1200,height=800');
                            }}
                            title="Open workspace in new window"
                            style={{
                                padding: '3px 8px', fontSize: 11, background: 'transparent',
                                border: '1px solid var(--border-subtle)', borderRadius: 4,
                                color: 'var(--text-muted)', cursor: 'pointer',
                                display: 'flex', alignItems: 'center', gap: 3,
                            }}
                        >
                            <ExternalLink size={11} /> Pop out
                        </button>
                    </div>
                </div>
            )}

            {viewMode === 'workspace' && activeWorkspace?.layout?.length > 0 ? (
                <WorkspaceCanvas />
            ) : (
            <>
            {syncError && (
                <div style={{ color: '#ef4444', fontSize: 12, marginBottom: 8, padding: '6px 12px', background: 'rgba(239,68,68,0.1)', borderRadius: 6 }}>
                    Sync error: {syncError}
                </div>
            )}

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

            {/* ── Row 2: Volatility Regime (options-first — most important) ── */}
            <VolatilityRow vitals={marketVitals || {}} />

            {/* ── Row 2b: Market Vitals ────────────────────────────── */}
            {marketVitals && <MarketVitalsRow vitals={marketVitals} />}

            {/* ── Row 2c: Market Context + Fear & Greed ────────────── */}
            <div style={{ display: 'flex', gap: 'var(--space-md)', alignItems: 'stretch', marginBottom: 'var(--space-lg)' }}>
                <div style={{ flex: '3 1 0', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    {todayMeta && <MarketContextPanel meta={todayMeta} noMarginBottom />}
                </div>
                <div style={{ flex: '2 1 0', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <FearGreedSection cnn={todayMeta?.fearGreed} />
                </div>
            </div>

            {/* ── Row 4: P&L Analysis ──────────────────────────────── */}
            <SectionHeader label="P&L Analysis" sub={`YTD ${new Date().getFullYear()} · FIFO cost basis · ${ytdTx.length} transactions`} />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-md)', marginBottom: 'var(--space-md)' }}>
                <PnlCard icon={<Target size={13} />}   title="YTD Total P&L"      value={ytdTotal}         sub="Realized + Unrealized"           accent="#6366f1" />
                <PnlCard icon={<Lock size={13} />}     title="Realized P&L"   value={realized.total}   sub="FIFO matched · closed trades"       accent="#f59e0b" />
                <PnlCard icon={<Unlock size={13} />}   title="Running P&L"        value={unrealized.total} sub="Open positions (unrealized)"      accent="#06b6d4" />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
                <PnlCard icon={<BarChart2 size={13} />}    title="Options & Futures"  value={optionsFuturesPnl}
                    sub={`Cryst. ${fmtPnl(realized.options+realized.futures)} · Open ${fmtPnl(unrealized.options+unrealized.futures)}`}
                    accent="#8b5cf6" />
                <PnlCard icon={<DollarSign size={13} />}   title="Stocks"             value={stocksPnl}
                    sub={`Cryst. ${fmtPnl(realized.equity)} · Open ${fmtPnl(unrealized.equity)}`}
                    accent="#10b981" />
            </div>

            {/* ── Current Positions ────────────────────────────────── */}
            <div style={{ marginBottom: 'var(--space-lg)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-md)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Layers size={14} style={{ color: 'var(--accent-primary)' }} />
                        <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
                            Current Positions
                        </span>
                        <span className="badge badge-green">{livePositions.length} open</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {portfolioRisk && posGroupBy === 'none' && (
                            <div style={{ display: 'flex', gap: 16, fontSize: 11 }}>
                                <span style={{ color: 'var(--text-muted)' }}>
                                    <Shield size={11} style={{ marginRight: 3, verticalAlign: -1 }} />
                                    {portfolioRisk.count} {portfolioRisk.count === 1 ? 'strategy' : 'strategies'}
                                </span>
                                <span style={{ color: portfolioRisk.theta >= 0 ? '#10b981' : '#ef4444' }}>
                                    {'\u0398'} ${portfolioRisk.theta.toFixed(0)}/day
                                </span>
                                <span style={{ color: 'var(--text-secondary)' }}>
                                    {'\u0394'} {portfolioRisk.delta.toFixed(1)}
                                </span>
                            </div>
                        )}
                        <select
                            value={posGroupBy}
                            onChange={e => { setPosGroupBy(e.target.value); setExpandedGroups(new Set()); }}
                            style={{
                                fontSize: 11, padding: '3px 8px', borderRadius: 'var(--radius-sm)',
                                background: 'var(--bg-tertiary)', color: 'var(--text-secondary)',
                                border: '1px solid var(--border-subtle)', cursor: 'pointer', outline: 'none',
                            }}
                        >
                            <option value="none">Strategy view</option>
                            <option value="underlying">Group by underlying</option>
                            <option value="expiry">Group by expiry</option>
                            <option value="underlying+expiry">Underlying + expiry</option>
                        </select>
                    </div>
                </div>

                {/* Grouped view */}
                {groupedPositions && groupedPositions.map(grp => {
                    const isOpen = expandedGroups.has(grp.key);
                    return (
                        <div key={grp.key} className="card" style={{ marginBottom: 'var(--space-sm)', overflow: 'hidden' }}>
                            <div
                                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', cursor: 'pointer' }}
                                onClick={() => setExpandedGroups(prev => {
                                    const next = new Set(prev);
                                    next.has(grp.key) ? next.delete(grp.key) : next.add(grp.key);
                                    return next;
                                })}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>{grp.label}</span>
                                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{grp.posns.length} position{grp.posns.length !== 1 ? 's' : ''}</span>
                                </div>
                                <div style={{ display: 'flex', gap: 16, fontSize: 11 }}>
                                    <span style={{ color: 'var(--text-secondary)' }}>
                                        {grp.totalMktValue >= 0 ? '' : '-'}{fmtMoney(grp.totalMktValue)}
                                    </span>
                                    <span className={grp.totalDayPnl >= 0 ? 'stat-positive' : 'stat-negative'}>
                                        {grp.totalDayPnl >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                                        {fmtPnl(grp.totalDayPnl, 2)} day
                                    </span>
                                </div>
                            </div>
                            {isOpen && (
                                <table className="data-table" style={{ marginTop: 0 }}>
                                    <thead>
                                        <tr><th>Symbol</th><th>Description</th><th>Qty</th><th>Avg Price</th><th>Mkt Value</th><th>Day P&L</th></tr>
                                    </thead>
                                    <tbody>
                                        {grp.posns.map((p, i) => (
                                            <tr key={i}>
                                                <td style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 12 }}>
                                                    {p.symbol.length > 10 ? p.symbol.substring(0, 6).trim() : p.symbol}
                                                </td>
                                                <td style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.description}</td>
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
                            )}
                        </div>
                    );
                })}

                {/* Strategy cards (default view) */}
                {!groupedPositions && strategyCards.map(strat => {
                    const isExpanded = expandedStrats.has(strat.id);
                    const typeColors = {
                        'Iron Condor': '#f59e0b', 'Call Spread': '#3b82f6', 'Put Spread': '#3b82f6',
                        'Short Strangle': '#8b5cf6', 'Long Call': '#10b981', 'Short Put': '#ef4444',
                    };
                    const color = typeColors[strat.type] || '#6366f1';

                    return (
                        <div key={strat.id} className="card" style={{ marginBottom: 'var(--space-sm)', overflow: 'hidden' }}>
                            <div
                                style={{
                                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                    padding: '10px 14px', cursor: 'pointer',
                                }}
                                onClick={() => setExpandedStrats(prev => {
                                    const next = new Set(prev);
                                    next.has(strat.id) ? next.delete(strat.id) : next.add(strat.id);
                                    return next;
                                })}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    <span style={{
                                        fontSize: 9, padding: '2px 8px', borderRadius: 12,
                                        background: `${color}22`, color, fontWeight: 600,
                                        textTransform: 'uppercase', letterSpacing: 0.5,
                                    }}>{strat.type}</span>
                                    <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>
                                        {strat.underlying || strat.name}
                                    </span>
                                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                        {strat.legs.length} leg{strat.legs.length !== 1 ? 's' : ''}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', gap: 16, fontSize: 11 }}>
                                    {strat.greeks && (
                                        <>
                                            <span style={{ color: strat.greeks.theta * 100 >= 0 ? '#10b981' : '#ef4444' }}>
                                                {'\u0398'} ${(strat.greeks.theta * 100).toFixed(0)}/d
                                            </span>
                                            <span style={{ color: 'var(--text-secondary)' }}>
                                                {'\u0394'} {strat.greeks.delta.toFixed(2)}
                                            </span>
                                        </>
                                    )}
                                    {strat.risk && (
                                        <>
                                            <span style={{ color: '#10b981', fontSize: 11 }}>
                                                Max +${strat.risk.maxProfit}
                                            </span>
                                            <span style={{ color: '#ef4444', fontSize: 11 }}>
                                                Max -${strat.risk.maxLoss}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                            {isExpanded && strat.legs.length > 0 && (
                                <table className="data-table" style={{ marginTop: 0 }}>
                                    <thead>
                                        <tr><th>Symbol</th><th>Description</th><th>Qty</th><th>Avg Price</th><th>Mkt Value</th><th>Day P&L</th></tr>
                                    </thead>
                                    <tbody>
                                        {strat.legs.map((p, i) => (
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
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                            {isExpanded && strat.risk?.breakevens?.length > 0 && (
                                <div style={{ padding: '6px 14px 10px', fontSize: 11, color: 'var(--text-muted)' }}>
                                    Breakevens: {strat.risk.breakevens.join(' / ')}
                                </div>
                            )}
                        </div>
                    );
                })}

                {/* Ungrouped positions (default view only) */}
                {!groupedPositions && ungroupedPositions.length > 0 && (
                    <div className="card">
                        <div className="card-header">
                            <span className="card-title" style={{ fontSize: 12 }}>
                                <Activity size={12} /> {strategyCards.length > 0 ? 'Ungrouped Positions' : 'All Positions'}
                            </span>
                        </div>
                        <table className="data-table">
                            <thead>
                                <tr><th>Symbol</th><th>Description</th><th>Qty</th><th>Avg Price</th><th>Mkt Value</th><th>Day P&L</th></tr>
                            </thead>
                            <tbody>
                                {ungroupedPositions.map((p, i) => (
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
                    </div>
                )}

                {livePositions.length === 0 && (
                    <div className="card">
                        <p style={{ padding: 20, color: 'var(--text-muted)', textAlign: 'center', fontSize: 13 }}>No open positions</p>
                    </div>
                )}
            </div>

            {/* ── Watchlist ────────────────────────────────────────── */}
            <div className="card" style={{ marginBottom: 'var(--space-lg)' }}>
                <div className="card-header">
                    <span className="card-title"><Activity size={13} /> Watchlist</span>
                    <a href="/watchlist" style={{ fontSize: 10, color: 'var(--accent-primary)', textDecoration: 'none' }}>
                        Manage →
                    </a>
                </div>
                {watchlistItems.length > 0 ? (
                    <table className="data-table">
                        <thead>
                            <tr><th>Symbol</th><th>Last</th><th>Change</th><th>Change %</th><th>Volume</th></tr>
                        </thead>
                        <tbody>
                            {watchlistItems.map(w => (
                                <tr key={w.symbol}>
                                    <td style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 12 }}>{w.symbol}</td>
                                    <td style={{ fontSize: 12 }}>{w.quote?.lastPrice != null ? `$${w.quote.lastPrice.toFixed(2)}` : '—'}</td>
                                    <td className={(w.quote?.netChange || 0) >= 0 ? 'stat-positive' : 'stat-negative'} style={{ fontSize: 12 }}>
                                        {w.quote?.netChange != null ? `${w.quote.netChange >= 0 ? '+' : ''}${w.quote.netChange.toFixed(2)}` : '—'}
                                    </td>
                                    <td className={(w.quote?.netPercentChangeInDouble || 0) >= 0 ? 'stat-positive' : 'stat-negative'} style={{ fontSize: 12 }}>
                                        {w.quote?.netPercentChangeInDouble != null ? `${w.quote.netPercentChangeInDouble >= 0 ? '+' : ''}${w.quote.netPercentChangeInDouble.toFixed(2)}%` : '—'}
                                    </td>
                                    <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                        {w.quote?.totalVolume != null ? w.quote.totalVolume.toLocaleString() : '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <p style={{ padding: 20, color: 'var(--text-muted)', textAlign: 'center', fontSize: 13 }}>
                        No watchlist items. Ask the chatbot &ldquo;add AAPL to watchlist&rdquo; or <a href="/watchlist" style={{ color: 'var(--accent-primary)' }}>manage here</a>.
                    </p>
                )}
            </div>

            {/* ── ETF Quick Reference — Card Grid ────────────────── */}
            <div style={{ marginBottom: 'var(--space-lg)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-md)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Zap size={14} style={{ color: 'var(--accent-primary)' }} />
                        <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>Index ETF Picks</span>
                        <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 4 }}>static · AI recs coming soon</span>
                    </div>
                    <input
                        disabled
                        placeholder="Search & compare ETFs (coming soon)"
                        style={{
                            padding: '5px 12px', fontSize: 11, borderRadius: 'var(--radius-md)',
                            border: '1px solid var(--border-subtle)', background: 'var(--bg-tertiary)',
                            color: 'var(--text-muted)', width: 240, cursor: 'not-allowed',
                        }}
                    />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-md)' }}>
                    {ETF_PICKS.map(e => {
                        const q = etfQuotes?.[e.symbol]?.quote || {};
                        const chg = q.netChange || 0;
                        const chgPct = q.netPercentChangeInDouble || 0;
                        return (
                            <div key={e.symbol} className="card" style={{
                                padding: '14px 16px', cursor: 'default',
                                transition: 'border-color 0.2s',
                            }}>
                                {/* Header: symbol + category badge */}
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                                    <span style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)' }}>{e.symbol}</span>
                                    <span style={{
                                        fontSize: 9, padding: '2px 8px', borderRadius: 12,
                                        background: 'var(--bg-tertiary)', color: 'var(--text-muted)',
                                        fontWeight: 500, textTransform: 'uppercase', letterSpacing: 0.5,
                                    }}>{e.category}</span>
                                </div>
                                {/* Name */}
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.3 }}>{e.name}</div>
                                {/* Metrics row */}
                                <div style={{ display: 'flex', gap: 12, marginBottom: 10 }}>
                                    <div>
                                        <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 2 }}>Exp. Ratio</div>
                                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{e.er}</div>
                                    </div>
                                    <div>
                                        <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 2 }}>Track. Error</div>
                                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{e.trackingError}</div>
                                    </div>
                                    <div>
                                        <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 2 }}>AUM</div>
                                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{e.aum}</div>
                                    </div>
                                </div>
                                {/* Price + change */}
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, borderTop: '1px solid var(--border-subtle)', paddingTop: 8 }}>
                                    <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>
                                        {q.lastPrice ? `$${q.lastPrice.toFixed(2)}` : '—'}
                                    </span>
                                    {q.netChange != null && (
                                        <span style={{
                                            fontSize: 12, fontWeight: 500,
                                            color: chg >= 0 ? '#10b981' : '#ef4444',
                                            display: 'flex', alignItems: 'center', gap: 2,
                                        }}>
                                            {chg >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                            {chg >= 0 ? '+' : ''}{chg.toFixed(2)} ({chgPct >= 0 ? '+' : ''}{chgPct.toFixed(2)}%)
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
            </>
            )}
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

// ── Market Context Panel ───────────────────────────────────────────────────

const VIX_REGIME_COLOR = {
    suppressed:  '#6366f1',
    low:         '#10b981',
    normal:      '#22d3ee',
    elevated:    '#f59e0b',
    high:        '#ef4444',
    crisis:      '#dc2626',
    unknown:     'var(--text-muted)',
};

const RATE_REGIME_LABEL = {
    ultra_low:  'Ultra Low',
    low:        'Low',
    moderate:   'Moderate',
    high:       'High',
    very_high:  'Very High',
    unknown:    '—',
};

const YIELD_CURVE_LABEL = {
    steep:             'Steep',
    normal:            'Normal',
    flat:              'Flat',
    inverted:          'Inverted',
    deeply_inverted:   'Deep Invert.',
    unknown:           '—',
};

const YIELD_CURVE_COLOR = {
    steep:           '#10b981',
    normal:          '#10b981',
    flat:            '#f59e0b',
    inverted:        '#ef4444',
    deeply_inverted: '#dc2626',
    unknown:         'var(--text-muted)',
};

const INFLATION_LABEL = {
    deflationary:  'Deflation',
    below_target:  'Below 2%',
    at_target:     'At Target',
    elevated:      'Elevated',
    high:          'High',
    unknown:       '—',
};

const CREDIT_LABEL = {
    tight:    'Tight',
    normal:   'Normal',
    widening: 'Widening',
    stress:   'Stress',
    unknown:  '—',
};

const CREDIT_COLOR = {
    tight:    '#10b981',
    normal:   '#22d3ee',
    widening: '#f59e0b',
    stress:   '#ef4444',
    unknown:  'var(--text-muted)',
};

function ContextBadge({ label, value, color, title }) {
    return (
        <div title={title} style={{
            display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
            padding: '8px 12px', background: 'var(--bg-tertiary)',
            borderRadius: 8, minWidth: 90, borderLeft: `2px solid ${color || 'var(--border-subtle)'}`,
        }}>
            <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 3 }}>{label}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: color || 'var(--text-primary)' }}>{value}</span>
        </div>
    );
}

function EventBadge({ label, urgent }) {
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 4,
            padding: '3px 8px', borderRadius: 99,
            background: urgent ? 'rgba(239,68,68,0.12)' : 'rgba(99,102,241,0.12)',
            color: urgent ? '#ef4444' : '#818cf8',
            fontSize: 11, fontWeight: 600,
        }}>
            {urgent && <AlertTriangle size={10} />}
            {label}
        </span>
    );
}

function MarketContextPanel({ meta, noMarginBottom = false }) {
    const today = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

    const events = [];
    if (meta.isFomcDay)                              events.push({ label: '🏛 FOMC Today', urgent: true });
    else if (meta.fomcProximity !== null && meta.fomcProximity <= 3 && meta.fomcProximity > 0)
                                                     events.push({ label: `FOMC in ${meta.fomcProximity}d`, urgent: meta.fomcProximity <= 1 });
    if (meta.isCpiDay)                               events.push({ label: '📊 CPI Today', urgent: true });
    if (meta.isNfpDay)                               events.push({ label: '💼 NFP Today', urgent: true });
    if (meta.isPceDay)                               events.push({ label: '📈 PCE Today', urgent: true });
    if (meta.quadWitching)                           events.push({ label: '⚡ Quad Witching', urgent: true });
    else if (meta.isMonthlyOpex)                     events.push({ label: '📅 Monthly OpEx', urgent: false });
    if (meta.daysToMonthlyOpex === 1)                events.push({ label: 'OpEx Tomorrow', urgent: true });
    if (meta.isVixExpiry)                            events.push({ label: '🔥 VIX Expiry', urgent: true });
    if (meta.isQuarterEnd)                           events.push({ label: '📆 Quarter-End', urgent: false });

    return (
        <div className="card" style={{ marginBottom: noMarginBottom ? 0 : 'var(--space-lg)', height: '100%' }}>
            <div className="card-header">
                <span className="card-title"><Waves size={13} /> Market Context — {today}</span>
                {meta.enrichedAt && (
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        <RefreshCw size={10} style={{ display: 'inline', marginRight: 3 }} />
                        {new Date(meta.enrichedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                )}
            </div>

            <div style={{ padding: '12px 16px' }}>
                {/* Regime badges row */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: events.length > 0 ? 12 : 0 }}>
                    {meta.vixRegime && meta.vixRegime !== 'unknown' && (
                        <ContextBadge
                            label="VIX Regime"
                            value={`${meta.vixClose !== null && meta.vixClose !== undefined ? meta.vixClose.toFixed(1) + ' · ' : ''}${meta.vixRegime.charAt(0).toUpperCase() + meta.vixRegime.slice(1)}`}
                            color={VIX_REGIME_COLOR[meta.vixRegime]}
                            title="VIX level and regime classification"
                        />
                    )}
                    {meta.vixTermStructure && meta.vixTermStructure !== 'unknown' && (
                        <ContextBadge
                            label="VIX Term Struct."
                            value={meta.vixTermStructure.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}
                            color={meta.vixContango ? '#10b981' : '#f59e0b'}
                            title="VIX vs VIX3M — contango = normal, backwardation = fear"
                        />
                    )}
                    {meta.rateRegime && meta.rateRegime !== 'unknown' && (
                        <ContextBadge
                            label={`Fed Funds${meta.fedFundsRate ? ` (${meta.fedFundsRate.toFixed(2)}%)` : ''}`}
                            value={RATE_REGIME_LABEL[meta.rateRegime] || meta.rateRegime}
                            color={meta.fedFundsRate > 4 ? '#f59e0b' : '#10b981'}
                            title="FRED: Effective Federal Funds Rate"
                        />
                    )}
                    {meta.yieldCurve && meta.yieldCurve !== 'unknown' && (
                        <ContextBadge
                            label={`Yield Curve${meta.yieldSpread10s2s !== null && meta.yieldSpread10s2s !== undefined ? ` (${meta.yieldSpread10s2s > 0 ? '+' : ''}${meta.yieldSpread10s2s?.toFixed(2)}%)` : ''}`}
                            value={YIELD_CURVE_LABEL[meta.yieldCurve] || meta.yieldCurve}
                            color={YIELD_CURVE_COLOR[meta.yieldCurve]}
                            title="FRED: 10Y-2Y Treasury spread"
                        />
                    )}
                    {meta.inflationRegime && meta.inflationRegime !== 'unknown' && (
                        <ContextBadge
                            label={`Breakeven Infl.${meta.breakevenInflation ? ` (${meta.breakevenInflation.toFixed(2)}%)` : ''}`}
                            value={INFLATION_LABEL[meta.inflationRegime] || meta.inflationRegime}
                            color={meta.breakevenInflation > 2.5 ? '#ef4444' : '#10b981'}
                            title="FRED: 10-Year Breakeven Inflation Rate"
                        />
                    )}
                    {meta.creditStress && meta.creditStress !== 'unknown' && (
                        <ContextBadge
                            label={`HY Spread${meta.hySpread ? ` (${meta.hySpread.toFixed(2)}%)` : ''}`}
                            value={CREDIT_LABEL[meta.creditStress] || meta.creditStress}
                            color={CREDIT_COLOR[meta.creditStress]}
                            title="FRED: ICE BofA US High Yield OAS — credit stress indicator"
                        />
                    )}
                    {/* OpEx proximity pill (always shown) */}
                    {meta.daysToMonthlyOpex !== null && meta.daysToMonthlyOpex !== undefined && !meta.isMonthlyOpex && (
                        <ContextBadge
                            label="Monthly OpEx"
                            value={meta.daysToMonthlyOpex === 0 ? 'Today' : `${meta.daysToMonthlyOpex}d away`}
                            color={meta.daysToMonthlyOpex <= 2 ? '#f59e0b' : 'var(--text-muted)'}
                            title="Days until next standard monthly options expiration (3rd Friday)"
                        />
                    )}
                    {meta.daysToWeeklyOpex !== null && meta.daysToWeeklyOpex !== undefined && !meta.isWeeklyOpex && meta.daysToWeeklyOpex <= 2 && (
                        <ContextBadge
                            label="Weekly OpEx"
                            value={`${meta.daysToWeeklyOpex}d away`}
                            color="#f59e0b"
                            title="Days until next weekly SPX/SPY expiration (Mon/Wed/Fri)"
                        />
                    )}
                </div>

                {/* Event badges row */}
                {events.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <Calendar size={11} style={{ color: 'var(--text-muted)' }} />
                        {events.map((e, i) => <EventBadge key={i} label={e.label} urgent={e.urgent} />)}
                    </div>
                )}

                {/* No macro data fallback */}
                {!meta.rateRegime && !meta.vixRegime && events.length === 0 && (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Set <code>FRED_API_KEY</code> in .env.local to enable macro regime data.
                    </span>
                )}
            </div>
        </div>
    );
}

// ── Fear & Greed Speedometer ────────────────────────────────────────────────

/**
 * SVG speedometer dial — replicates CNN's classic half-circle gauge.
 * score: 0–100 | id: unique string for SVG gradient ID namespacing
 */
function Speedometer({ score, label, color, title, subtitle, id = 'fg' }) {
    const cx = 100, cy = 95;
    const outerR = 78, innerR = 56, midR = 67, sw = outerR - innerR;

    const toRad = d => d * Math.PI / 180;
    const pt = (r, deg) => [
        cx + r * Math.cos(toRad(deg)),
        cy - r * Math.sin(toRad(deg)),
    ];
    // Arc path from fromDeg → toDeg going through the top (clockwise in SVG = sweep 1)
    const arc = (r, fromDeg, toDeg) => {
        const [x1, y1] = pt(r, fromDeg);
        const [x2, y2] = pt(r, toDeg);
        const large = Math.abs(fromDeg - toDeg) > 180 ? 1 : 0;
        return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
    };

    // Needle angle: score 0 → 180° (left), score 100 → 0° (right)
    const needleDeg = score != null ? 180 - score * 1.8 : 90;
    const [ntx, nty] = pt(innerR - 4, needleDeg);   // needle tip
    const [nb1x, nb1y] = pt(5, needleDeg + 90);      // base left
    const [nb2x, nb2y] = pt(5, needleDeg - 90);      // base right

    // Zone tick marks at zone boundaries
    const ticks = [0, 36, 72, 108, 144, 180];

    return (
        <div style={{ flex: 1, minWidth: 0, maxWidth: 140 }}>
            {/* Title */}
            <div style={{ textAlign: 'center', marginBottom: 0 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: 0.2 }}>{title}</div>
                {subtitle && <div style={{ fontSize: 8, color: 'var(--text-muted)', marginTop: 0 }}>{subtitle}</div>}
            </div>

            <svg viewBox="0 0 200 118" style={{ width: '100%', display: 'block' }}>
                <defs>
                    {/* Gradient mapped along the arc (left=fear → right=greed) */}
                    <linearGradient id={`${id}-grad`} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%"   stopColor="#dc2626" />
                        <stop offset="25%"  stopColor="#f97316" />
                        <stop offset="50%"  stopColor="#eab308" />
                        <stop offset="75%"  stopColor="#84cc16" />
                        <stop offset="100%" stopColor="#16a34a" />
                    </linearGradient>
                </defs>

                {/* Background track */}
                <path d={arc(midR, 180, 0)} fill="none"
                    stroke="rgba(255,255,255,0.07)" strokeWidth={sw} strokeLinecap="round" />

                {/* Gradient color track */}
                {score != null && (
                    <path d={arc(midR, 180, 0)} fill="none"
                        stroke={`url(#${id}-grad)`} strokeWidth={sw} strokeLinecap="round" opacity={0.9} />
                )}

                {/* Zone boundary tick marks */}
                {ticks.map(deg => {
                    const [ox, oy] = pt(outerR + 1, deg);
                    const [ix, iy] = pt(innerR - 1, deg);
                    return <line key={deg} x1={ox.toFixed(1)} y1={oy.toFixed(1)}
                        x2={ix.toFixed(1)} y2={iy.toFixed(1)}
                        stroke="rgba(0,0,0,0.5)" strokeWidth={1.5} />;
                })}

                {/* Zone labels */}
                {[
                    { text: 'Ext. Fear',  deg: 162 },
                    { text: 'Fear',       deg: 126 },
                    { text: 'Neutral',    deg: 90  },
                    { text: 'Greed',      deg: 54  },
                    { text: 'Ext. Greed', deg: 18  },
                ].map(z => {
                    const [lx, ly] = pt(outerR + 12, z.deg);
                    return (
                        <text key={z.text} x={lx.toFixed(1)} y={ly.toFixed(1)}
                            textAnchor="middle" fontSize={6.5} fill="rgba(255,255,255,0.38)"
                            dominantBaseline="middle">
                            {z.text}
                        </text>
                    );
                })}

                {/* Needle */}
                {score != null && (
                    <>
                        <polygon
                            points={`${ntx.toFixed(1)},${nty.toFixed(1)} ${nb1x.toFixed(1)},${nb1y.toFixed(1)} ${nb2x.toFixed(1)},${nb2y.toFixed(1)}`}
                            fill="white" opacity={0.92}
                        />
                        <circle cx={cx} cy={cy} r={5.5} fill="white" opacity={0.95} />
                        <circle cx={cx} cy={cy} r={2.5} fill="#111" />
                    </>
                )}

                {/* Score */}
                {score != null ? (
                    <>
                        <text x={cx} y={cy + 14} textAnchor="middle"
                            fontSize={28} fontWeight="800" fill={color}
                            style={{ fontFamily: 'inherit' }}>
                            {score}
                        </text>
                        <text x={cx} y={cy + 26} textAnchor="middle"
                            fontSize={8.5} fontWeight="600" fill={color}>
                            {label}
                        </text>
                    </>
                ) : (
                    <text x={cx} y={cy + 18} textAnchor="middle"
                        fontSize={10} fill="rgba(255,255,255,0.25)">
                        No data
                    </text>
                )}

                {/* Bottom axis labels */}
                <text x={cx - outerR + 2} y={112} textAnchor="start" fontSize={6.5}
                    fill="rgba(255,255,255,0.25)">0 Fear</text>
                <text x={cx + outerR - 2} y={112} textAnchor="end" fontSize={6.5}
                    fill="rgba(255,255,255,0.25)">100 Greed</text>
            </svg>
        </div>
    );
}

// ── VolatilityRow (VIX / VVIX / SKEW) ─────────────────────────────────────

function vixRegime(v) {
    if (v == null) return { label: '—', color: 'var(--text-muted)' };
    if (v < 12) return { label: 'Suppressed', color: '#10b981' };
    if (v < 16) return { label: 'Low',        color: '#34d399' };
    if (v < 20) return { label: 'Normal',     color: '#f59e0b' };
    if (v < 25) return { label: 'Elevated',   color: '#f97316' };
    if (v < 35) return { label: 'High',       color: '#ef4444' };
    return                { label: 'Extreme',   color: '#dc2626' };
}

function VolatilityRow({ vitals }) {
    const { vix, vvix, skew } = vitals;
    const regime = vixRegime(vix);

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-md)', marginBottom: 'var(--space-md)' }}>
            {/* VIX */}
            <div className="card" style={{ padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                    CBOE VIX
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ fontSize: 26, fontWeight: 800, color: regime.color, lineHeight: 1 }}>
                        {vix != null ? vix.toFixed(2) : '—'}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: regime.color }}>
                        {regime.label}
                    </span>
                </div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4 }}>
                    S&amp;P 500 implied volatility · 30d
                </div>
            </div>

            {/* VVIX */}
            <div className="card" style={{ padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                    CBOE VVIX
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, color: vvix != null && vvix > 100 ? '#f59e0b' : 'var(--text-primary)', lineHeight: 1 }}>
                    {vvix != null ? vvix.toFixed(2) : '—'}
                </div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4 }}>
                    Volatility of VIX · normal range 60–100
                </div>
            </div>

            {/* SKEW */}
            <div className="card" style={{ padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                    CBOE SKEW
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, color: skew != null && skew > 140 ? '#f97316' : 'var(--text-primary)', lineHeight: 1 }}>
                    {skew != null ? skew.toFixed(2) : '—'}
                </div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4 }}>
                    {skew != null ? 'Tail-risk premium · normal range 100–150' : 'Requires Schwab connection'}
                </div>
            </div>
        </div>
    );
}

// ── MarketVitalsRow ────────────────────────────────────────────────────────

function MarketVitalsRow({ vitals }) {
    const { peRatio, divYield, currentPrice, sma200, premiumPct, priceSource } = vitals;

    const premiumColor = premiumPct == null ? 'var(--text-muted)'
        : premiumPct > 0 ? '#10b981' : '#ef4444';
    const premiumSign  = premiumPct > 0 ? '+' : '';

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-md)', marginBottom: 'var(--space-lg)' }}>
            {/* P/E Ratio */}
            <div className="card" style={{ padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                    S&amp;P 500 P/E Ratio
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>
                    {peRatio != null ? `${peRatio}×` : '—'}
                </div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4 }}>
                    Trailing TTM · multpl.com
                </div>
            </div>

            {/* Dividend Yield */}
            <div className="card" style={{ padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                    S&amp;P 500 Dividend Yield
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>
                    {divYield != null ? `${divYield}%` : '—'}
                </div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4 }}>
                    Trailing 12-month · multpl.com
                </div>
            </div>

            {/* 200-Day MA Premium / Discount */}
            <div className="card" style={{ padding: '10px 14px' }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                    S&amp;P 500 vs 200-Day MA
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, color: premiumColor, lineHeight: 1 }}>
                    {premiumPct != null ? `${premiumSign}${premiumPct}%` : '—'}
                </div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 4 }}>
                    {currentPrice && sma200
                        ? `SPX ${currentPrice.toLocaleString()} ${priceSource === 'realtime' ? '(live)' : '(EOD)'} · 200d MA ${sma200.toLocaleString()}`
                        : '200-day simple moving average'}
                </div>
            </div>
        </div>
    );
}

// ── FearGreedSection — two speedometers in one card ────────────────────────

function FearGreedSection({ cnn }) {
    const [crypto, setCrypto] = useState(null);

    useEffect(() => {
        fetch('/api/fear-greed/crypto')
            .then(r => r.ok ? r.json() : null)
            .then(d => d && !d.error && setCrypto(d))
            .catch(() => null);
    }, []);

    return (
        <div className="card" style={{ marginBottom: 0, height: '100%', display: 'flex', flexDirection: 'column' }}>
            <div className="card-header">
                <span className="card-title">
                    <Gauge size={13} /> Fear &amp; Greed Indices
                </span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>live · 0 = Fear · 100 = Greed</span>
            </div>
            <div style={{ padding: '4px 12px 6px', display: 'flex', gap: 8, justifyContent: 'center', flex: 1, alignItems: 'center' }}>
                <Speedometer
                    id="cnn"
                    score={cnn?.score ?? null}
                    label={cnn?.label ?? ''}
                    color={cnn?.color ?? 'var(--text-muted)'}
                    title="CNN Fear & Greed"
                    subtitle="US Equities · cnn.com"
                />
                <div style={{ width: 1, background: 'rgba(255,255,255,0.06)', alignSelf: 'stretch', flexShrink: 0 }} />
                <Speedometer
                    id="crypto"
                    score={crypto?.score ?? null}
                    label={crypto?.label ?? ''}
                    color={crypto?.color ?? 'var(--text-muted)'}
                    title="Crypto Fear & Greed"
                    subtitle="Bitcoin · alternative.me"
                />
            </div>
        </div>
    );
}
