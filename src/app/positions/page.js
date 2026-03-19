'use client';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
    ChevronDown, ChevronRight, ArrowUpRight, ArrowDownRight,
    Activity, Search, Loader2, Layers, Plus, X, Edit2, Clock,
    Tag, AlertCircle, Sparkles, Check, GripVertical, Zap,
} from 'lucide-react';
import {
    parseOptionSymbol, optionDisplayName,
    detectStrategyType, groupByTime,
} from '@/lib/optionUtils';

// ── constants ──────────────────────────────────────────────────────────────
const STRATEGY_COLORS = {
    'Iron Condor':   '#f59e0b',
    'Short Strangle':'#8b5cf6',
    'Long Strangle': '#8b5cf6',
    'Call Spread':   '#3b82f6',
    'Put Spread':    '#3b82f6',
    'Butterfly':     '#06b6d4',
    'Long Call':     '#10b981',
    'Short Call':    '#ef4444',
    'Long Put':      '#10b981',
    'Short Put':     '#ef4444',
    'Rollover':      '#f97316',
    'Custom':        '#6366f1',
};
const strategyColor = t => STRATEGY_COLORS[t] || '#6366f1';

function thetaDollars(pos) {
    if (pos.theta == null) return null;
    return pos.theta * Math.abs(pos.quantity) * 100;
}

// ── risk aggregation ──────────────────────────────────────────────────────
function aggregateGreeks(legs) {
    let theta = 0, delta = 0, gamma = 0, vega = 0;
    let hasAny = false;
    for (const l of legs) {
        const q = Math.abs(l.quantity || 0);
        const sign = (l.quantity || 0) > 0 ? 1 : -1;
        if (l.theta  != null) { theta  += l.theta  * q * sign; hasAny = true; }
        if (l.delta  != null) { delta  += l.delta  * q * sign; }
        if (l.gamma  != null) { gamma  += l.gamma  * q * sign; }
        if (l.vega   != null) { vega   += l.vega   * q * sign; }
    }
    return hasAny ? { theta, delta, gamma, vega } : null;
}

function strategyRiskSummary(type, legs) {
    // For recognized strategies compute max profit / max loss / breakevens
    const calls  = legs.filter(l => l.parsedOption?.optionType === 'C');
    const puts   = legs.filter(l => l.parsedOption?.optionType === 'P');
    const shorts = legs.filter(l => l.quantity < 0);
    const longs  = legs.filter(l => l.quantity > 0);

    const netPremium = legs.reduce((s, l) => {
        const mult = l.quantity > 0 ? -1 : 1; // short = received premium
        return s + l.avgPrice * Math.abs(l.quantity) * 100 * mult;
    }, 0);

    if (type === 'Iron Condor' && calls.length >= 2 && puts.length >= 2) {
        const shortCall = calls.find(l => l.quantity < 0);
        const longCall  = calls.find(l => l.quantity > 0);
        const shortPut  = puts.find(l => l.quantity < 0);
        const longPut   = puts.find(l => l.quantity > 0);
        if (shortCall && longCall && shortPut && longPut) {
            const callSpread = (longCall.parsedOption?.strike - shortCall.parsedOption?.strike) * 100;
            const putSpread  = (shortPut.parsedOption?.strike - longPut.parsedOption?.strike) * 100;
            const maxLoss    = Math.max(callSpread, putSpread) - Math.abs(netPremium);
            return {
                maxProfit: Math.abs(netPremium).toFixed(0),
                maxLoss:   maxLoss.toFixed(0),
                breakevens: [
                    (shortPut.parsedOption?.strike  - Math.abs(netPremium)/100).toFixed(0),
                    (shortCall.parsedOption?.strike + Math.abs(netPremium)/100).toFixed(0),
                ],
            };
        }
    }

    if ((type === 'Call Spread' || type === 'Put Spread') && longs.length && shorts.length) {
        const spread  = Math.abs(
            (longs[0].parsedOption?.strike - shorts[0].parsedOption?.strike) * 100 * Math.abs(longs[0].quantity)
        );
        return {
            maxProfit: Math.abs(netPremium).toFixed(0),
            maxLoss:   (spread - Math.abs(netPremium)).toFixed(0),
            breakevens: [],
        };
    }

    return null; // generic — no computed risk
}

// ── main component ────────────────────────────────────────────────────────
export default function PositionsPage() {
    const [positions,    setPositions]    = useState([]);
    const [transactions, setTransactions] = useState([]);
    const [strategies,   setStrategies]   = useState([]);
    const [suggestions,  setSuggestions]  = useState([]);
    const [isLive,       setIsLive]       = useState(false);
    const [loading,      setLoading]      = useState(true);
    const [optionGreeks, setOptionGreeks] = useState({});
    const [txError,      setTxError]      = useState(false);
    const [syncStatus,   setSyncStatus]   = useState(null); // null | 'syncing' | 'done' | 'error'
    const [metaByDate,   setMetaByDate]   = useState({});   // { 'YYYY-MM-DD': meta }

    // UI state
    const [tab,         setTab]        = useState('positions');
    const [searchQuery, setSearchQuery]= useState('');
    const [viewMode,    setViewMode]   = useState('grouped');
    const [groupHistory,setGroupHistory]= useState(false);
    const [expandedKeys,setExpandedKeys]= useState(new Set());
    const autoExpandedRef = useRef(false);

    // Modal state
    const [showModal,    setShowModal]    = useState(false);
    const [editingStrat, setEditingStrat] = useState(null);
    const [modalName,    setModalName]    = useState('');
    const [modalSymbols, setModalSymbols] = useState(new Set());

    // Drag state
    const [dragging, setDragging] = useState(null); // { symbol, fromStratId }

    // ── load strategies from API ─────────────────────────────────────────
    const loadStrategies = useCallback(async () => {
        try {
            const res = await fetch('/api/strategies');
            if (res.ok) {
                const data = await res.json();
                setStrategies(data.strategies || []);
            }
        } catch {}
    }, []);

    // ── initial data fetch ───────────────────────────────────────────────
    useEffect(() => {
        async function fetchAll() {
            try {
                const statusRes = await fetch('/api/schwab/status');
                const status = await statusRes.json();
                if (!status.connected) { setLoading(false); return; }

                const [accountsRes] = await Promise.all([
                    fetch('/api/schwab/accounts'),
                    loadStrategies(),
                ]);

                if (accountsRes.ok) {
                    const data = await accountsRes.json();
                    const accts = Array.isArray(data) ? data : [data];
                    const acct  = accts[0]?.securitiesAccount || accts[0] || {};
                    setPositions(acct.positions || []);
                    setIsLive(true);
                }

                // Fetch transaction history
                const now = new Date();
                const sixAgo = new Date(now); sixAgo.setMonth(now.getMonth() - 6);
                const txRes = await fetch(
                    `/api/schwab/transactions?startDate=${sixAgo.toISOString()}&endDate=${now.toISOString()}&types=TRADE`
                );
                if (txRes.ok) {
                    const txData = await txRes.json();
                    if (Array.isArray(txData)) setTransactions(txData);
                    else setTxError(true);
                } else {
                    setTxError(true);
                }
            } catch (err) {
                console.error('[Positions]', err);
            } finally {
                setLoading(false);
            }
        }
        fetchAll();
    }, [loadStrategies]);

    // ── background trade sync ────────────────────────────────────────────
    useEffect(() => {
        if (!isLive) return;
        setSyncStatus('syncing');
        fetch('/api/trades/sync', { method: 'POST' })
            .then(r => r.json())
            .then(d => {
                setSyncStatus('done');
                // After sync, load local trades to get metadata by date
                fetch('/api/trades?limit=500')
                    .then(r => r.json())
                    .then(td => {
                        const map = {};
                        for (const t of (td.trades || [])) {
                            const ds = (t.tradeDate || '').split('T')[0];
                            if (ds && t.meta && !map[ds]) map[ds] = t.meta;
                        }
                        setMetaByDate(map);
                    })
                    .catch(() => {});
                if (d.added > 0) {
                    // Re-run auto-detect after new trades arrive
                    fetch('/api/strategies/auto-detect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
                        .then(r => r.json())
                        .then(d => setSuggestions(d.suggestions || []));
                }
            })
            .catch(() => setSyncStatus('error'));
    }, [isLive]);

    // ── fetch greeks ─────────────────────────────────────────────────────
    useEffect(() => {
        if (!positions.length) return;
        const syms = positions
            .filter(p => p.instrument?.assetType === 'OPTION')
            .map(p => p.instrument.symbol);
        if (!syms.length) return;
        (async () => {
            try {
                const res = await fetch(`/api/schwab/quotes?symbols=${encodeURIComponent(syms.join(','))}`);
                if (!res.ok) return;
                const data = await res.json();
                const g = {};
                for (const [sym, val] of Object.entries(data)) {
                    const q = val?.quote || {};
                    g[sym] = { theta: q.theta ?? null, delta: q.delta ?? null, gamma: q.gamma ?? null, vega: q.vega ?? null };
                }
                setOptionGreeks(g);
            } catch {}
        })();
    }, [positions]);

    // ── parse positions ──────────────────────────────────────────────────
    const parsedPositions = useMemo(() => positions.map((p, i) => {
        const inst = p.instrument || {};
        const isOpt = inst.assetType === 'OPTION';
        const parsed = isOpt ? parseOptionSymbol(inst.symbol) : null;
        const qty  = p.longQuantity || -(p.shortQuantity || 0);
        const g    = isOpt ? (optionGreeks[inst.symbol] || {}) : {};
        return {
            idx: i,
            symbol: inst.symbol || 'N/A',
            type: inst.assetType || 'EQUITY',
            description: inst.description || inst.symbol || '',
            underlyingSymbol: inst.underlyingSymbol || inst.symbol || '',
            parsedOption: parsed,
            displayName: parsed ? optionDisplayName(parsed) : (inst.symbol || 'N/A'),
            quantity: qty,
            avgPrice: p.averagePrice || 0,
            marketValue: p.marketValue || 0,
            currentPrice: isOpt
                ? (p.marketValue || 0) / ((p.longQuantity || p.shortQuantity || 1) * 100)
                : (p.marketValue || 0) / (p.longQuantity || p.shortQuantity || 1),
            dayPnl: p.currentDayProfitLoss || 0,
            dayPnlPct: p.currentDayProfitLossPercentage || 0,
            maintenanceReq: p.maintenanceRequirement || 0,
            theta: g.theta ?? null,
            delta: g.delta ?? null,
            gamma: g.gamma ?? null,
            vega:  g.vega  ?? null,
        };
    }), [positions, optionGreeks]);

    // ── auto-expand option groups on first load ──────────────────────────
    useEffect(() => {
        if (autoExpandedRef.current || parsedPositions.length === 0) return;
        autoExpandedRef.current = true;
        const keys = new Set();
        for (const p of parsedPositions) {
            if (p.type === 'OPTION') {
                keys.add(`und-${p.parsedOption?.underlying || p.underlyingSymbol}`);
            }
        }
        if (keys.size > 0) setExpandedKeys(keys);
    }, [parsedPositions]);

    // ── enriched strategies (with live position data) ────────────────────
    const enrichedStrategies = useMemo(() => strategies.map(s => {
        const legs = (s.positionSymbols || [])
            .map(sym => parsedPositions.find(p => p.symbol === sym))
            .filter(Boolean);

        const totalMV     = legs.reduce((a, l) => a + l.marketValue, 0);
        const totalDayPnl = legs.reduce((a, l) => a + l.dayPnl, 0);
        const greeks      = aggregateGreeks(legs);
        const risk        = strategyRiskSummary(s.type, legs);

        // Net premium — sum of cost basis (short = received, long = paid)
        const netPremium = legs.reduce((acc, l) => {
            const isShort = l.quantity < 0;
            return acc + l.avgPrice * Math.abs(l.quantity) * 100 * (isShort ? 1 : -1);
        }, 0);

        return { ...s, legs, totalMV, totalDayPnl, greeks, risk, netPremium };
    }), [strategies, parsedPositions]);

    // Symbols already in a strategy (exclude from "ungrouped" pool)
    const strategySymbolSet = useMemo(
        () => new Set(strategies.flatMap(s => s.positionSymbols || [])),
        [strategies]
    );

    const optionsByUnderlying = useMemo(() => {
        const map = {};
        for (const p of parsedPositions) {
            if (p.type !== 'OPTION' || strategySymbolSet.has(p.symbol)) continue;
            const key = p.parsedOption?.underlying || p.underlyingSymbol;
            if (!map[key]) map[key] = [];
            map[key].push(p);
        }
        return map;
    }, [parsedPositions, strategySymbolSet]);

    const equities = useMemo(() =>
        parsedPositions.filter(p => p.type !== 'OPTION'), [parsedPositions]);

    // ── parsed transactions ──────────────────────────────────────────────
    const parsedTransactions = useMemo(() => {
        const rows = [];
        transactions.forEach(tx => {
            const date  = tx.tradeDate || tx.transactionDate || '';
            const items = (tx.transferItems || []).filter(it => it.amount && it.price);
            if (!items.length) {
                rows.push({ idx: rows.length, date, symbol: 'N/A', displaySymbol: 'N/A',
                    description: tx.description || '', type: tx.type || '', instruction: '',
                    quantity: 0, price: 0, netAmount: tx.netAmount || 0, fees: tx.totalFees || 0,
                    isFirst: true, legCount: 0 });
                return;
            }
            items.forEach((item, ii) => {
                const inst   = item.instrument || {};
                const sym    = inst.symbol || inst.underlyingSymbol || 'N/A';
                const parsed = parseOptionSymbol(sym);
                rows.push({
                    idx: rows.length, date, symbol: sym,
                    displaySymbol: parsed ? optionDisplayName(parsed) : sym,
                    description: tx.description || inst.description || '',
                    type: tx.type || '', instruction: item.instruction || '',
                    quantity: item.amount || 0, price: item.price || 0,
                    netAmount: ii === 0 ? (tx.netAmount || 0) : null,
                    fees:      ii === 0 ? (tx.totalFees  || 0) : null,
                    isFirst: ii === 0, legCount: items.length,
                });
            });
        });
        return rows;
    }, [transactions]);

    const q = searchQuery.toLowerCase().trim();
    const filteredPositions   = useMemo(() =>
        !q ? parsedPositions : parsedPositions.filter(p =>
            p.symbol.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)), [parsedPositions, q]);
    const filteredTx          = useMemo(() =>
        !q ? parsedTransactions : parsedTransactions.filter(t =>
            t.symbol.toLowerCase().includes(q) || t.displaySymbol.toLowerCase().includes(q)), [parsedTransactions, q]);
    const txGroups            = useMemo(() =>
        groupHistory ? groupByTime(filteredTx) : null, [filteredTx, groupHistory]);

    // ── helpers ──────────────────────────────────────────────────────────
    function toggleKey(key) {
        setExpandedKeys(prev => {
            const next = new Set(prev);
            next.has(key) ? next.delete(key) : next.add(key);
            return next;
        });
    }

    // ── strategy API actions ─────────────────────────────────────────────
    async function apiSaveStrategy(data) {
        const isNew = !data.id;
        const url   = isNew ? '/api/strategies' : `/api/strategies/${data.id}`;
        const method= isNew ? 'POST' : 'PUT';
        const res   = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        if (!res.ok) throw new Error(await res.text());
        return (await res.json()).strategy;
    }

    async function apiDeleteStrategy(id) {
        await fetch(`/api/strategies/${id}`, { method: 'DELETE' });
    }

    async function confirmSuggestion(suggestion) {
        const res = await fetch('/api/strategies/auto-detect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ confirm: true, ids: [suggestion.id] }),
        });
        const data = await res.json();
        if (data.saved?.length) {
            setSuggestions(prev => prev.filter(s => s.id !== suggestion.id));
            await loadStrategies();
        }
    }

    function dismissSuggestion(id) {
        setSuggestions(prev => prev.filter(s => s.id !== id));
    }

    // ── drag-and-drop ────────────────────────────────────────────────────
    function onDragStart(e, symbol, fromStratId = null) {
        setDragging({ symbol, fromStratId });
        e.dataTransfer.effectAllowed = 'move';
    }
    function onDragOver(e) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }

    async function onDropToStrategy(e, targetStratId) {
        e.preventDefault();
        if (!dragging) return;
        const { symbol, fromStratId } = dragging;
        setDragging(null);

        if (fromStratId === targetStratId) return; // no-op

        // Remove from old strategy if applicable
        if (fromStratId) {
            const old = strategies.find(s => s.id === fromStratId);
            if (old) {
                await apiSaveStrategy({ ...old, positionSymbols: old.positionSymbols.filter(s => s !== symbol) });
            }
        }

        // Add to target strategy
        const target = strategies.find(s => s.id === targetStratId);
        if (target && !target.positionSymbols.includes(symbol)) {
            const updatedSymbols = [...target.positionSymbols, symbol];
            const legs = updatedSymbols.map(sym => parsedPositions.find(p => p.symbol === sym)).filter(Boolean);
            const type = detectStrategyType(legs);
            await apiSaveStrategy({ ...target, positionSymbols: updatedSymbols, type });
        }
        await loadStrategies();
    }

    async function onDropToNew(e) {
        e.preventDefault();
        if (!dragging) return;
        const { symbol, fromStratId } = dragging;
        setDragging(null);

        if (fromStratId) {
            const old = strategies.find(s => s.id === fromStratId);
            if (old) await apiSaveStrategy({ ...old, positionSymbols: old.positionSymbols.filter(s => s !== symbol) });
        }

        const leg = parsedPositions.find(p => p.symbol === symbol);
        const underlying = leg?.parsedOption?.underlying || leg?.underlyingSymbol || 'New';
        await apiSaveStrategy({
            name: `Strategy — ${underlying}`,
            type: 'Custom',
            status: 'open',
            underlying,
            positionSymbols: [symbol],
        });
        await loadStrategies();
    }

    async function removeFromStrategy(symbol, stratId) {
        const strat = strategies.find(s => s.id === stratId);
        if (!strat) return;
        const updated = { ...strat, positionSymbols: strat.positionSymbols.filter(s => s !== symbol) };
        if (updated.positionSymbols.length === 0) {
            await apiDeleteStrategy(stratId);
        } else {
            await apiSaveStrategy(updated);
        }
        await loadStrategies();
    }

    // ── modal helpers ────────────────────────────────────────────────────
    function openCreateModal(preselect = []) {
        setEditingStrat(null);
        setModalName('');
        setModalSymbols(new Set(preselect));
        setShowModal(true);
    }
    function openEditModal(s) {
        setEditingStrat(s);
        setModalName(s.name);
        setModalSymbols(new Set(s.positionSymbols || []));
        setShowModal(true);
    }

    async function saveModal() {
        if (!modalSymbols.size || !modalName.trim()) return;
        const legs = parsedPositions.filter(p => modalSymbols.has(p.symbol));
        const type = detectStrategyType(legs);
        const underlying = legs[0]?.parsedOption?.underlying || legs[0]?.underlyingSymbol || '';
        await apiSaveStrategy({
            id:             editingStrat?.id,
            name:           modalName.trim(),
            type,
            status:         'open',
            underlying,
            positionSymbols:[...modalSymbols],
        });
        setShowModal(false);
        await loadStrategies();
    }

    async function deleteStrategyAndRefresh(id) {
        await apiDeleteStrategy(id);
        await loadStrategies();
    }

    // ── sub-renderers ────────────────────────────────────────────────────
    function renderLeg(leg, keyPrefix, stratId = null) {
        const key      = `${keyPrefix}-${leg.idx}`;
        const expanded = expandedKeys.has(key);
        const theta    = thetaDollars(leg);
        return (
            <div key={key}
                draggable
                onDragStart={e => onDragStart(e, leg.symbol, stratId)}
                style={{ borderTop: '1px solid var(--border-subtle)', cursor: 'grab', opacity: dragging?.symbol === leg.symbol ? 0.4 : 1 }}
            >
                <div onClick={() => toggleKey(key)} className="trade-card-header"
                    style={{ padding: '10px 16px 10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <GripVertical size={13} style={{ color: 'var(--border-primary)', flexShrink: 0, cursor: 'grab' }} />
                    <div style={{ color: 'var(--text-muted)' }}>
                        {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </div>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>{leg.displayName}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                            Qty: {leg.quantity} · Avg: ${leg.avgPrice.toFixed(2)}
                        </div>
                    </div>
                    <span className={`badge ${leg.quantity > 0 ? 'badge-green' : 'badge-blue'}`} style={{ fontSize: 10 }}>
                        {leg.quantity > 0 ? 'Long' : 'Short'}
                    </span>
                    {theta != null && (
                        <div style={{ fontSize: 11, color: theta >= 0 ? 'var(--green)' : 'var(--text-muted)', width: 65, textAlign: 'right' }}>
                            θ {theta >= 0 ? '+' : ''}${theta.toFixed(2)}/d
                        </div>
                    )}
                    <div style={{ width: 90, textAlign: 'right' }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                            ${leg.marketValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        </div>
                        <div className={leg.dayPnl >= 0 ? 'stat-positive' : 'stat-negative'} style={{ fontSize: 11 }}>
                            {leg.dayPnl >= 0 ? '+' : ''}${leg.dayPnl.toFixed(2)}
                        </div>
                    </div>
                    {stratId && (
                        <button onClick={e => { e.stopPropagation(); removeFromStrategy(leg.symbol, stratId); }}
                            title="Remove from strategy"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '2px 4px', marginLeft: 2 }}>
                            <X size={11} />
                        </button>
                    )}
                </div>
                {expanded && (
                    <div style={{ padding: '10px 16px 10px 44px', background: 'var(--bg-primary)', borderTop: '1px solid var(--border-subtle)' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
                            <InfoCell label="Symbol" value={<span style={{ fontFamily: 'monospace', fontSize: 10 }}>{leg.symbol}</span>} />
                            <InfoCell label="Mkt Value" value={`$${leg.marketValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
                            <InfoCell label="Maint. Req" value={`$${leg.maintenanceReq.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
                            {leg.delta != null && <InfoCell label="Δ Delta" value={leg.delta.toFixed(3)} />}
                            {leg.gamma != null && <InfoCell label="Γ Gamma" value={leg.gamma.toFixed(4)} />}
                            {leg.theta != null && <InfoCell label="Θ Theta" value={`${leg.theta.toFixed(4)}/sh`} />}
                            {leg.vega  != null && <InfoCell label="V Vega"  value={leg.vega.toFixed(3)} />}
                        </div>
                    </div>
                )}
            </div>
        );
    }

    function renderStrategyCard(s) {
        const expanded   = expandedKeys.has(`strat-${s.id}`);
        const typeColor  = strategyColor(s.type);
        const thetaDay   = s.greeks ? s.greeks.theta * 100 : null; // per contract

        return (
            <div key={s.id} className="card" style={{ overflow: 'hidden' }}
                onDragOver={onDragOver}
                onDrop={e => onDropToStrategy(e, s.id)}
            >
                {/* Header */}
                <div className="trade-card-header" onClick={() => toggleKey(`strat-${s.id}`)}
                    style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                    <div style={{ color: 'var(--text-muted)' }}>
                        {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </div>
                    <Layers size={14} style={{ color: typeColor, flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                            {s.name}
                            <span style={{ fontSize: 10, fontWeight: 600, color: typeColor, background: `${typeColor}22`, padding: '2px 6px', borderRadius: 99 }}>
                                {s.type}
                            </span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {s.legs.length} leg{s.legs.length !== 1 ? 's' : ''} · {s.legs.map(l => l.displayName).join(' / ')}
                        </div>
                    </div>

                    {/* Greeks summary */}
                    {s.greeks && (
                        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-muted)', marginRight: 8 }}>
                            {thetaDay != null && (
                                <GreekPill label="Θ" value={(thetaDay).toFixed(1)} color={thetaDay >= 0 ? 'var(--green)' : 'var(--red)'} />
                            )}
                            {s.greeks.delta != null && (
                                <GreekPill label="Δ" value={s.greeks.delta.toFixed(2)} color="var(--text-muted)" />
                            )}
                        </div>
                    )}

                    {/* Max profit / loss */}
                    {s.risk && (
                        <div style={{ fontSize: 11, textAlign: 'right', marginRight: 8, minWidth: 80 }}>
                            <div style={{ color: 'var(--green)' }}>+${s.risk.maxProfit} max</div>
                            <div style={{ color: 'var(--red)' }}>-${s.risk.maxLoss} risk</div>
                        </div>
                    )}

                    <div style={{ width: 100, textAlign: 'right' }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                            ${s.totalMV.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </div>
                        <div className={s.totalDayPnl >= 0 ? 'stat-positive' : 'stat-negative'} style={{ fontSize: 11 }}>
                            {s.totalDayPnl >= 0 ? '+' : ''}${s.totalDayPnl.toFixed(0)} today
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: 3, marginLeft: 6 }}>
                        <button onClick={e => { e.stopPropagation(); openEditModal(s); }} className="btn-secondary"
                            style={{ padding: '3px 7px', fontSize: 11 }} title="Edit">
                            <Edit2 size={10} />
                        </button>
                        <button onClick={e => { e.stopPropagation(); deleteStrategyAndRefresh(s.id); }} className="btn-secondary"
                            style={{ padding: '3px 7px', fontSize: 11, color: 'var(--red)' }} title="Delete">
                            <X size={10} />
                        </button>
                    </div>
                </div>

                {/* Risk breakevens */}
                {expanded && s.risk?.breakevens?.length > 0 && (
                    <div style={{ padding: '6px 16px', background: 'var(--bg-tertiary)', borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 16, fontSize: 11 }}>
                        <span style={{ color: 'var(--text-muted)' }}>Breakevens:</span>
                        {s.risk.breakevens.map((be, i) => (
                            <span key={i} style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>{be}</span>
                        ))}
                        <span style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>
                            Net premium: <span style={{ color: s.netPremium >= 0 ? 'var(--green)' : 'var(--red)' }}>
                                {s.netPremium >= 0 ? '+' : ''}${s.netPremium.toFixed(0)}
                            </span>
                        </span>
                    </div>
                )}

                {/* Legs */}
                {expanded && (
                    <div>
                        {s.legs.map(leg => renderLeg(leg, `strat-${s.id}`, s.id))}
                        <div style={{ padding: '8px 16px', borderTop: '1px solid var(--border-subtle)', fontSize: 11, color: 'var(--text-muted)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                            {s.greeks?.theta  != null && <span>Θ {(s.greeks.theta*100).toFixed(2)}/day</span>}
                            {s.greeks?.delta  != null && <span>Δ {s.greeks.delta.toFixed(3)}</span>}
                            {s.greeks?.gamma  != null && <span>Γ {s.greeks.gamma.toFixed(4)}</span>}
                            {s.greeks?.vega   != null && <span>V {s.greeks.vega.toFixed(3)}</span>}
                        </div>
                    </div>
                )}

                {/* Drop hint */}
                {!expanded && (
                    <div style={{ padding: '4px 16px 8px', fontSize: 10, color: 'var(--border-primary)' }}>
                        Drop a leg here to add it to this strategy
                    </div>
                )}
            </div>
        );
    }

    function renderUnderlyingGroup(underlying, legs) {
        const key        = `und-${underlying}`;
        const expanded   = expandedKeys.has(key);
        const totalMV    = legs.reduce((a, l) => a + l.marketValue, 0);
        const totalDayPnl= legs.reduce((a, l) => a + l.dayPnl, 0);
        const greeks     = aggregateGreeks(legs);
        return (
            <div key={key} className="card" style={{ overflow: 'hidden' }}>
                <div className="trade-card-header" onClick={() => toggleKey(key)}
                    style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                    <div style={{ color: 'var(--text-muted)' }}>
                        {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </div>
                    <div style={{ width: 55, fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{underlying}</div>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {legs.length} option leg{legs.length !== 1 ? 's' : ''}
                        </div>
                    </div>
                    {greeks && (
                        <div style={{ display: 'flex', gap: 10, fontSize: 11, marginRight: 8 }}>
                            {greeks.theta != null && <GreekPill label="Θ" value={(greeks.theta*100).toFixed(1)} color={greeks.theta >= 0 ? 'var(--green)' : 'var(--red)'} />}
                            {greeks.delta != null && <GreekPill label="Δ" value={greeks.delta.toFixed(2)} color="var(--text-muted)" />}
                        </div>
                    )}
                    <div style={{ width: 100, textAlign: 'right' }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                            ${totalMV.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </div>
                        <div className={totalDayPnl >= 0 ? 'stat-positive' : 'stat-negative'} style={{ fontSize: 11 }}>
                            {totalDayPnl >= 0 ? '+' : ''}${totalDayPnl.toFixed(0)} today
                        </div>
                    </div>
                    <button onClick={e => { e.stopPropagation(); openCreateModal(legs.map(l => l.symbol)); }}
                        className="btn-secondary" style={{ padding: '3px 8px', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, marginLeft: 6 }}>
                        <Tag size={10} /> Group
                    </button>
                </div>
                {expanded && legs.map(leg => renderLeg(leg, key))}
            </div>
        );
    }

    function renderEquityCard(p) {
        const key = `eq-${p.idx}`;
        const expanded = expandedKeys.has(key);
        return (
            <div key={key} className="card" style={{ overflow: 'hidden' }}>
                <div className="trade-card-header" onClick={() => toggleKey(key)}
                    style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
                    <div style={{ color: 'var(--text-muted)' }}>
                        {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </div>
                    <div style={{ width: 65, fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>{p.symbol}</div>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-primary)' }}>{p.description || p.symbol}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                            EQUITY · Qty: {p.quantity} · Avg: ${p.avgPrice.toFixed(2)}
                        </div>
                    </div>
                    <span className={`badge ${p.quantity > 0 ? 'badge-green' : 'badge-blue'}`} style={{ fontSize: 11 }}>
                        {p.quantity > 0 ? 'Long' : 'Short'}
                    </span>
                    <div style={{ width: 110, textAlign: 'right' }}>
                        <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>
                            ${p.marketValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </div>
                        <div className={p.dayPnl >= 0 ? 'stat-positive' : 'stat-negative'} style={{ fontSize: 11 }}>
                            {p.dayPnl >= 0 ? '+' : ''}${p.dayPnl.toFixed(0)} ({p.dayPnlPct >= 0 ? '+' : ''}{p.dayPnlPct.toFixed(2)}%)
                        </div>
                    </div>
                </div>
                {expanded && (
                    <div style={{ padding: '10px 16px', background: 'var(--bg-tertiary)', borderTop: '1px solid var(--border-subtle)' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                            <InfoCell label="Avg Price"   value={`$${p.avgPrice.toFixed(2)}`} />
                            <InfoCell label="Market Value" value={`$${p.marketValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
                            <InfoCell label="Maint. Req"  value={`$${p.maintenanceReq.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
                        </div>
                    </div>
                )}
            </div>
        );
    }

    // ── modal ────────────────────────────────────────────────────────────
    const allOptionPositions = parsedPositions.filter(p => p.type === 'OPTION');
    const modalLegs          = allOptionPositions.filter(p => modalSymbols.has(p.symbol));
    const autoType           = modalLegs.length ? detectStrategyType(modalLegs) : '';

    // ── loading / not-connected screens ──────────────────────────────────
    if (loading) return (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh', gap: 8 }}>
            <Loader2 size={18} className="spin" style={{ color: 'var(--text-muted)' }} />
            <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>Loading positions...</span>
        </div>
    );
    if (!isLive) return (
        <div style={{ padding: 40, textAlign: 'center' }}>
            <h2 style={{ color: 'var(--text-primary)', marginBottom: 8 }}>Connect to Schwab</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
                Go to <strong>Settings → Integrations</strong> to connect your Schwab account.
            </p>
        </div>
    );

    const strategyCount    = enrichedStrategies.length;
    const optionGroupCount = Object.keys(optionsByUnderlying).length;

    return (
        <div>
            {/* Page header */}
            <div className="page-header">
                <div>
                    <h1 className="page-title">Trade Journal</h1>
                    <p className="page-subtitle">
                        Live positions and trade history
                        <span style={{ marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4, color: '#10b981', fontSize: 11, fontWeight: 600 }}>
                            <Activity size={12} /> LIVE
                        </span>
                        {syncStatus === 'syncing' && (
                            <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                                <Loader2 size={11} style={{ display: 'inline', marginRight: 3 }} />syncing trades…
                            </span>
                        )}
                        {syncStatus === 'done' && (
                            <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--green)' }}>
                                <Check size={11} style={{ display: 'inline', marginRight: 3 }} />trades synced
                            </span>
                        )}
                    </p>
                </div>
            </div>

            {/* Auto-detect suggestions banner */}
            {suggestions.length > 0 && (
                <div className="card" style={{ marginBottom: 'var(--space-md)', padding: '12px 16px', borderLeft: '3px solid #f59e0b' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                        <Sparkles size={14} style={{ color: '#f59e0b' }} />
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                            {suggestions.length} strategy group{suggestions.length > 1 ? 's' : ''} detected from your trade history
                        </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {suggestions.slice(0, 5).map(s => (
                            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', background: 'var(--bg-tertiary)', borderRadius: 7 }}>
                                <span style={{ fontSize: 10, fontWeight: 600, color: strategyColor(s.type), background: `${strategyColor(s.type)}22`, padding: '2px 6px', borderRadius: 99 }}>
                                    {s.type}
                                </span>
                                <span style={{ fontSize: 12, color: 'var(--text-primary)', flex: 1 }}>{s.name}</span>
                                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                    {(s.openTradeIds?.length || 0) + (s.closeTradeIds?.length || 0)} trade{((s.openTradeIds?.length || 0) + (s.closeTradeIds?.length || 0)) !== 1 ? 's' : ''}
                                </span>
                                <button className="btn-secondary" onClick={() => confirmSuggestion(s)}
                                    style={{ padding: '3px 10px', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, color: 'var(--green)' }}>
                                    <Check size={11} /> Save
                                </button>
                                <button className="btn-secondary" onClick={() => dismissSuggestion(s.id)}
                                    style={{ padding: '3px 7px', fontSize: 11, color: 'var(--text-muted)' }}>
                                    <X size={11} />
                                </button>
                            </div>
                        ))}
                        {suggestions.length > 5 && (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', paddingLeft: 4 }}>
                                +{suggestions.length - 5} more…
                            </span>
                        )}
                    </div>
                </div>
            )}

            {/* Tab bar + controls */}
            <div style={{ display: 'flex', gap: 10, marginBottom: 'var(--space-lg)', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                    <button className={tab === 'positions' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('positions')}
                        style={{ padding: '6px 14px', fontSize: 12 }}>
                        Positions ({parsedPositions.length})
                    </button>
                    <button className={tab === 'history' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('history')}
                        style={{ padding: '6px 14px', fontSize: 12 }}>
                        Trade History ({parsedTransactions.length})
                    </button>
                </div>

                <div style={{ flex: 1, position: 'relative', minWidth: 180 }}>
                    <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input type="text" className="form-input" placeholder="Search symbol…" value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        style={{ paddingLeft: 30, fontSize: 12, width: '100%' }} />
                </div>

                {tab === 'positions' && (
                    <>
                        <div style={{ display: 'flex', gap: 3 }}>
                            <button className={viewMode === 'grouped' ? 'btn-primary' : 'btn-secondary'} onClick={() => setViewMode('grouped')} style={{ padding: '5px 10px', fontSize: 11 }}>Grouped</button>
                            <button className={viewMode === 'flat'    ? 'btn-primary' : 'btn-secondary'} onClick={() => setViewMode('flat')}    style={{ padding: '5px 10px', fontSize: 11 }}>Flat</button>
                        </div>
                        <button className="btn-secondary" onClick={() => openCreateModal()}
                            style={{ padding: '5px 12px', fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }}>
                            <Plus size={12} /> New Strategy
                        </button>
                    </>
                )}

                {tab === 'history' && (
                    <button className={groupHistory ? 'btn-primary' : 'btn-secondary'} onClick={() => setGroupHistory(v => !v)}
                        style={{ padding: '5px 10px', fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Clock size={12} /> Group by Time
                    </button>
                )}
            </div>

            {/* ── POSITIONS TAB ──────────────────────────────────────────── */}
            {tab === 'positions' && viewMode === 'grouped' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>

                    {/* Strategies */}
                    {strategyCount > 0 && (
                        <Section label={`Strategies (${strategyCount})`} color="var(--accent-primary)">
                            {enrichedStrategies.map(s => renderStrategyCard(s))}
                        </Section>
                    )}

                    {/* Drop zone to create new strategy */}
                    {parsedPositions.some(p => p.type === 'OPTION') && (
                        <div onDragOver={onDragOver} onDrop={onDropToNew}
                            style={{
                                border: `2px dashed ${dragging ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                                borderRadius: 10, padding: '12px 16px', textAlign: 'center',
                                color: dragging ? 'var(--accent-primary)' : 'var(--border-primary)',
                                fontSize: 12, transition: 'all 0.15s',
                                background: dragging ? 'var(--accent-glow)' : 'transparent',
                            }}>
                            <Plus size={14} style={{ display: 'inline', marginRight: 5 }} />
                            Drop a leg here to create a new strategy
                        </div>
                    )}

                    {/* Options by underlying (ungrouped) */}
                    {optionGroupCount > 0 && (
                        <Section label={`Ungrouped Options (${optionGroupCount} underlying${optionGroupCount !== 1 ? 's' : ''})`} color="#8b5cf6">
                            {Object.entries(optionsByUnderlying).map(([u, legs]) => renderUnderlyingGroup(u, legs))}
                        </Section>
                    )}

                    {/* Equities */}
                    {equities.length > 0 && (
                        <Section label={`Equities (${equities.length})`} color="var(--green)">
                            {equities.map(p => renderEquityCard(p))}
                        </Section>
                    )}

                    {parsedPositions.length === 0 && (
                        <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No open positions</div>
                    )}
                </div>
            )}

            {tab === 'positions' && viewMode === 'flat' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                    {filteredPositions.length === 0
                        ? <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>No open positions</div>
                        : filteredPositions.map(p => p.type === 'OPTION' ? renderLeg(p, 'flat') : renderEquityCard(p))
                    }
                </div>
            )}

            {/* ── HISTORY TAB ────────────────────────────────────────────── */}
            {tab === 'history' && (
                <div className="card">
                    {txError && (
                        <div style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--border-subtle)' }}>
                            <AlertCircle size={13} style={{ color: 'var(--red)' }} />
                            <span style={{ fontSize: 12, color: 'var(--red)' }}>Could not load Schwab transaction history.</span>
                        </div>
                    )}
                    {filteredTx.length === 0 ? (
                        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                            {txError ? 'Transaction history unavailable.' : 'No trade history for the last 6 months.'}
                        </div>
                    ) : groupHistory && txGroups ? (
                        txGroups.map((group, gi) => {
                            const label     = new Date(group[0].date).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                            const isMultiLeg= group.length > 1;
                            return (
                                <div key={gi} style={{ borderBottom: gi < txGroups.length - 1 ? '1px solid var(--border-subtle)' : 'none' }}>
                                    <div style={{ padding: '7px 14px', background: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                                        <Clock size={11} style={{ color: 'var(--text-muted)' }} />
                                        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</span>
                                        {isMultiLeg && (
                                            <span style={{ fontSize: 10, color: 'var(--accent-primary)', background: 'var(--accent-glow)', padding: '1px 6px', borderRadius: 99 }}>
                                                {group.length}-leg order
                                            </span>
                                        )}
                                    </div>
                                    <TxRows rows={group} metaByDate={metaByDate} />
                                </div>
                            );
                        })
                    ) : (
                        <TxRows rows={filteredTx} showTime metaByDate={metaByDate} />
                    )}
                </div>
            )}

            {/* ── STRATEGY MODAL ─────────────────────────────────────────── */}
            {showModal && (
                <div onClick={() => setShowModal(false)}
                    style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
                    <div onClick={e => e.stopPropagation()} className="card"
                        style={{ width: '100%', maxWidth: 500, maxHeight: '80vh', overflow: 'auto', padding: 22 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                            <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                                {editingStrat ? 'Edit Strategy' : 'Create Strategy'}
                            </h3>
                            <button onClick={() => setShowModal(false)} className="btn-secondary" style={{ padding: '3px 7px' }}>
                                <X size={13} />
                            </button>
                        </div>

                        <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>Strategy Name</label>
                        <input className="form-input" value={modalName} onChange={e => setModalName(e.target.value)}
                            placeholder="e.g. Iron Condor 1, Strangle March"
                            style={{ width: '100%', marginBottom: 14, fontSize: 12 }} />

                        {autoType && (
                            <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Auto-detected:</span>
                                <span style={{ fontSize: 11, fontWeight: 600, color: strategyColor(autoType), background: `${strategyColor(autoType)}22`, padding: '2px 7px', borderRadius: 99 }}>
                                    {autoType}
                                </span>
                            </div>
                        )}

                        <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>
                            Select Legs ({modalSymbols.size} selected) — or drag &amp; drop on the positions view
                        </label>

                        {allOptionPositions.length === 0
                            ? <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No option positions available.</p>
                            : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 18 }}>
                                    {allOptionPositions.map(p => {
                                        const sel   = modalSymbols.has(p.symbol);
                                        const theta = thetaDollars(p);
                                        return (
                                            <label key={p.idx} style={{
                                                display: 'flex', alignItems: 'center', gap: 9, padding: '7px 11px',
                                                borderRadius: 7, cursor: 'pointer',
                                                background: sel ? 'var(--accent-glow)' : 'var(--bg-tertiary)',
                                                border: `1px solid ${sel ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                                            }}>
                                                <input type="checkbox" checked={sel} onChange={() => {
                                                    setModalSymbols(prev => {
                                                        const n = new Set(prev);
                                                        sel ? n.delete(p.symbol) : n.add(p.symbol);
                                                        return n;
                                                    });
                                                }} style={{ accentColor: 'var(--accent-primary)' }} />
                                                <div style={{ flex: 1 }}>
                                                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>{p.displayName}</div>
                                                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                                        Qty: {p.quantity} · Avg: ${p.avgPrice.toFixed(2)} · MV: ${p.marketValue.toFixed(0)}
                                                        {theta != null && ` · θ ${theta >= 0 ? '+' : ''}$${theta.toFixed(2)}/d`}
                                                    </div>
                                                </div>
                                            </label>
                                        );
                                    })}
                                </div>
                            )
                        }

                        <div style={{ display: 'flex', gap: 7, justifyContent: 'flex-end' }}>
                            <button className="btn-secondary" onClick={() => setShowModal(false)} style={{ padding: '7px 16px', fontSize: 12 }}>Cancel</button>
                            <button className="btn-primary" onClick={saveModal}
                                disabled={!modalSymbols.size || !modalName.trim()}
                                style={{ padding: '7px 16px', fontSize: 12, opacity: (!modalSymbols.size || !modalName.trim()) ? 0.5 : 1 }}>
                                {editingStrat ? 'Save Changes' : 'Create'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── helper components ─────────────────────────────────────────────────────

function InfoCell({ label, value }) {
    return (
        <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>{label}</div>
            <div style={{ fontSize: 12, color: 'var(--text-primary)' }}>{value}</div>
        </div>
    );
}

function GreekPill({ label, value, color }) {
    return (
        <span style={{ fontSize: 11, color }}>
            <span style={{ opacity: 0.6 }}>{label} </span>{value}
        </span>
    );
}

function Section({ label, color, children }) {
    return (
        <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 7 }}>
                <div style={{ width: 3, height: 12, borderRadius: 99, background: color }} />
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>{children}</div>
        </div>
    );
}

const SESSION_COLOR = {
    premarket:   '#f59e0b',
    morning:     '#10b981',
    midday:      '#22d3ee',
    power_hour:  '#8b5cf6',
    afterhours:  '#6366f1',
    overnight:   '#475569',
    regular:     null, // no badge for regular hours
};

const SESSION_LABEL = {
    premarket:  'Pre-Mkt',
    morning:    'Morning',
    midday:     'Midday',
    power_hour: 'Power Hr',
    afterhours: 'AH',
    overnight:  'Overnight',
};

function TxRows({ rows, showTime = false, metaByDate = {} }) {
    return (
        <table className="data-table">
            <thead>
                <tr>
                    <th>Date{showTime ? ' & Time' : ''}</th>
                    <th>Symbol</th>
                    <th>Action</th>
                    <th>Qty</th>
                    <th>Price</th>
                    <th>Net Amount</th>
                    <th>Context</th>
                </tr>
            </thead>
            <tbody>
                {rows.map(t => {
                    const dateStr = (t.date || '').split('T')[0];
                    const meta    = metaByDate[dateStr] || null;
                    const sessionColor = meta?.tradingSession ? SESSION_COLOR[meta.tradingSession] : null;
                    const sessionLabel = meta?.tradingSession ? SESSION_LABEL[meta.tradingSession] : null;

                    return (
                        <tr key={t.idx} style={!t.isFirst ? { opacity: 0.75 } : {}}>
                            <td style={{ color: 'var(--text-muted)', fontSize: 11, whiteSpace: 'nowrap' }}>
                                {t.isFirst && t.date
                                    ? new Date(t.date).toLocaleString('en-US', { month: 'short', day: 'numeric', ...(showTime ? { hour: '2-digit', minute: '2-digit' } : {}) })
                                    : t.isFirst ? '—'
                                    : <span style={{ fontSize: 10, color: 'var(--border-primary)', paddingLeft: 10 }}>↳ leg</span>
                                }
                            </td>
                            <td style={{ fontWeight: t.isFirst ? 600 : 400, fontSize: 12, color: 'var(--text-primary)' }}>
                                {t.displaySymbol !== t.symbol ? <span title={t.symbol}>{t.displaySymbol}</span> : t.symbol}
                                {t.isFirst && t.legCount > 1 && (
                                    <span style={{ marginLeft: 5, fontSize: 10, color: 'var(--accent-primary)', background: 'var(--accent-glow)', padding: '1px 5px', borderRadius: 99 }}>
                                        {t.legCount}L
                                    </span>
                                )}
                            </td>
                            <td style={{ fontSize: 11 }}>{t.instruction || t.type}</td>
                            <td style={{ fontSize: 12 }}>{t.quantity || '—'}</td>
                            <td style={{ fontSize: 12 }}>{t.price ? `$${t.price.toFixed(2)}` : '—'}</td>
                            <td>
                                {t.netAmount != null ? (
                                    <span className={t.netAmount >= 0 ? 'stat-positive' : 'stat-negative'}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12 }}>
                                        {t.netAmount >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                                        {t.netAmount >= 0 ? '+' : ''}${t.netAmount.toFixed(2)}
                                    </span>
                                ) : ''}
                            </td>
                            <td>
                                {t.isFirst && meta && (
                                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                                        {sessionLabel && sessionColor && (
                                            <span style={{
                                                fontSize: 9, fontWeight: 700, padding: '1px 5px', borderRadius: 99,
                                                background: `${sessionColor}22`, color: sessionColor,
                                                letterSpacing: '0.04em',
                                            }}>
                                                {sessionLabel}
                                            </span>
                                        )}
                                        {meta.hasHighImpactEvent && (meta.majorEvents || []).map(ev => (
                                            <span key={ev} style={{
                                                fontSize: 9, fontWeight: 700, padding: '1px 5px', borderRadius: 99,
                                                background: 'rgba(239,68,68,0.12)', color: '#ef4444',
                                            }}>
                                                {ev}
                                            </span>
                                        ))}
                                        {meta.quadWitching && (
                                            <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 5px', borderRadius: 99, background: 'rgba(245,158,11,0.15)', color: '#f59e0b' }}>
                                                QW
                                            </span>
                                        )}
                                        {meta.isMonthlyOpex && !meta.quadWitching && (
                                            <span style={{ fontSize: 9, fontWeight: 600, padding: '1px 5px', borderRadius: 99, background: 'rgba(99,102,241,0.12)', color: '#818cf8' }}>
                                                OpEx
                                            </span>
                                        )}
                                        {meta.daysToMonthlyOpex === 0 && !meta.isMonthlyOpex && (
                                            <span style={{ fontSize: 9, fontWeight: 600, padding: '1px 5px', borderRadius: 99, background: 'rgba(99,102,241,0.12)', color: '#818cf8' }}>
                                                OpEx
                                            </span>
                                        )}
                                    </div>
                                )}
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}
