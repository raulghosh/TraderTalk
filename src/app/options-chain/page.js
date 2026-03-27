'use client';
import { useState, useEffect, useMemo } from 'react';
import { Search, RefreshCw, Loader2, ArrowUpRight, ArrowDownRight } from 'lucide-react';

export default function OptionsChainPage() {
    const [symbolInput, setSymbolInput] = useState('SPY');
    const [symbol, setSymbol] = useState('SPY');
    const [chainData, setChainData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [selectedExpiry, setSelectedExpiry] = useState(null);
    const [source, setSource] = useState(null);

    const fetchChain = async (sym) => {
        if (!sym) return;
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/schwab/options?symbol=${encodeURIComponent(sym)}&strikeCount=30&dteMax=90`);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to fetch chain');

            setChainData(data);
            setSource(data.source);

            // Default to first expiry
            if (data.source === 'schwab') {
                const firstExpiry = Object.keys(data.callExpDateMap || {})[0];
                setSelectedExpiry(firstExpiry || null);
            } else if (data.source === 'alpaca') {
                setSelectedExpiry(data.expiries?.[0] || null);
            }
        } catch (err) {
            setError(err.message);
            setChainData(null);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchChain(symbol);
    }, [symbol]);

    const handleSubmit = (e) => {
        e.preventDefault();
        const s = symbolInput.trim().toUpperCase();
        if (s && s !== symbol) {
            setSymbol(s);
            setSymbolInput(s);
        }
    };

    // Parse Schwab chain data for the selected expiry
    const { calls, puts, strikes, spotPrice, expiries } = useMemo(() => {
        if (!chainData) return { calls: [], puts: [], strikes: [], spotPrice: null, expiries: [] };

        if (source === 'schwab') {
            const allExpiries = Object.keys(chainData.callExpDateMap || {});
            if (!selectedExpiry || !chainData.callExpDateMap[selectedExpiry]) {
                return { calls: [], puts: [], strikes: [], spotPrice: chainData.underlyingPrice, expiries: allExpiries };
            }

            const callMap = chainData.callExpDateMap[selectedExpiry] || {};
            const putMap  = chainData.putExpDateMap?.[selectedExpiry] || {};
            const allStrikes = [...new Set([...Object.keys(callMap), ...Object.keys(putMap)])].map(Number).sort((a, b) => a - b);

            const callRows = {};
            const putRows  = {};

            for (const [strike, contracts] of Object.entries(callMap)) {
                const c = contracts[0]; // first contract at this strike
                callRows[Number(strike)] = {
                    bid: c.bid, ask: c.ask, last: c.last, volume: c.totalVolume, oi: c.openInterest,
                    iv: c.volatility != null ? Math.round(c.volatility * 10000) / 100 : null,
                    delta: c.delta, gamma: c.gamma, theta: c.theta, vega: c.vega,
                    itm: c.inTheMoney,
                };
            }
            for (const [strike, contracts] of Object.entries(putMap)) {
                const c = contracts[0];
                putRows[Number(strike)] = {
                    bid: c.bid, ask: c.ask, last: c.last, volume: c.totalVolume, oi: c.openInterest,
                    iv: c.volatility != null ? Math.round(c.volatility * 10000) / 100 : null,
                    delta: c.delta, gamma: c.gamma, theta: c.theta, vega: c.vega,
                    itm: c.inTheMoney,
                };
            }

            return { calls: callRows, puts: putRows, strikes: allStrikes, spotPrice: chainData.underlyingPrice, expiries: allExpiries };
        }

        // Alpaca source
        if (source === 'alpaca') {
            const expiries = chainData.expiries || [];
            if (!selectedExpiry) return { calls: {}, puts: {}, strikes: [], spotPrice: null, expiries };

            const callRows = {};
            const putRows  = {};
            const strikeSet = new Set();

            for (const [, snap] of Object.entries(chainData.chain || {})) {
                if (snap.expiry !== selectedExpiry) continue;
                const strike = snap.strike;
                strikeSet.add(strike);

                const row = {
                    bid: snap.bid, ask: snap.ask, last: snap.last, volume: snap.volume, oi: snap.oi,
                    iv: snap.iv, delta: snap.delta, gamma: snap.gamma, theta: snap.theta, vega: snap.vega,
                    itm: false,
                };

                if (snap.type === 'call') callRows[strike] = row;
                else if (snap.type === 'put') putRows[strike] = row;
            }

            return { calls: callRows, puts: putRows, strikes: [...strikeSet].sort((a, b) => a - b), spotPrice: null, expiries };
        }

        return { calls: {}, puts: {}, strikes: [], spotPrice: null, expiries: [] };
    }, [chainData, selectedExpiry, source]);

    // Format DTE from expiry key (Schwab uses "YYYY-MM-DD:DTE")
    const formatExpiry = (exp) => {
        if (!exp) return '';
        const date = exp.split(':')[0];
        const dte = exp.split(':')[1];
        return `${date}${dte ? ` (${dte}d)` : ''}`;
    };

    return (
        <div className="options-chain-page" style={{ padding: 24 }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
                <h1 style={{ fontSize: 22, fontWeight: 600 }}>Options Chain</h1>
                <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8 }}>
                    <div style={{ position: 'relative' }}>
                        <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                        <input
                            className="form-input"
                            value={symbolInput}
                            onChange={e => setSymbolInput(e.target.value.toUpperCase())}
                            placeholder="Symbol..."
                            style={{ paddingLeft: 30, width: 120 }}
                        />
                    </div>
                    <button type="submit" className="btn-primary" style={{ padding: '6px 16px', fontSize: 13 }}>Load</button>
                    <button type="button" onClick={() => fetchChain(symbol)} className="btn-secondary" style={{ padding: '6px 10px' }} title="Refresh">
                        <RefreshCw size={14} />
                    </button>
                </form>
                {source && (
                    <span style={{ fontSize: 11, color: 'var(--text-tertiary)', marginLeft: 'auto' }}>
                        Source: {source} {spotPrice ? `| Spot: $${spotPrice.toFixed(2)}` : ''}
                    </span>
                )}
            </div>

            {/* Loading / Error */}
            {loading && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 40, justifyContent: 'center', color: 'var(--text-secondary)' }}>
                    <Loader2 size={18} className="spin" /> Loading options chain...
                </div>
            )}
            {error && (
                <div style={{ padding: 20, background: 'var(--bg-card)', borderRadius: 8, color: '#f87171', textAlign: 'center' }}>
                    {error}
                </div>
            )}

            {/* Expiry Tabs */}
            {!loading && expiries.length > 0 && (
                <div className="options-chain-expiry-tabs">
                    {expiries.map(exp => (
                        <button
                            key={exp}
                            className={`expiry-tab ${selectedExpiry === exp ? 'expiry-tab--active' : ''}`}
                            onClick={() => setSelectedExpiry(exp)}
                        >
                            {formatExpiry(exp)}
                        </button>
                    ))}
                </div>
            )}

            {/* Chain Table */}
            {!loading && strikes.length > 0 && (
                <div className="options-chain-table-wrapper">
                    <table className="options-chain-table">
                        <thead>
                            <tr>
                                <th colSpan={7} style={{ textAlign: 'center', background: 'rgba(34,197,94,0.1)', color: '#4ade80' }}>CALLS</th>
                                <th style={{ background: 'var(--bg-elevated)' }}>Strike</th>
                                <th colSpan={7} style={{ textAlign: 'center', background: 'rgba(239,68,68,0.1)', color: '#f87171' }}>PUTS</th>
                            </tr>
                            <tr>
                                <th>Bid</th><th>Ask</th><th>Last</th><th>Vol</th><th>OI</th><th>IV%</th><th>Delta</th>
                                <th style={{ background: 'var(--bg-elevated)', fontWeight: 700 }}>$</th>
                                <th>Delta</th><th>IV%</th><th>OI</th><th>Vol</th><th>Last</th><th>Ask</th><th>Bid</th>
                            </tr>
                        </thead>
                        <tbody>
                            {strikes.map(strike => {
                                const c = calls[strike] || {};
                                const p = puts[strike] || {};
                                const isATM = spotPrice && Math.abs(strike - spotPrice) < (spotPrice * 0.005);
                                const callITM = c.itm || (spotPrice && strike < spotPrice);
                                const putITM  = p.itm || (spotPrice && strike > spotPrice);

                                return (
                                    <tr key={strike} className={isATM ? 'atm-row' : ''}>
                                        <td className={callITM ? 'itm-cell' : ''}>{fmt(c.bid)}</td>
                                        <td className={callITM ? 'itm-cell' : ''}>{fmt(c.ask)}</td>
                                        <td className={callITM ? 'itm-cell' : ''}>{fmt(c.last)}</td>
                                        <td className={callITM ? 'itm-cell' : ''}>{fmtInt(c.volume)}</td>
                                        <td className={callITM ? 'itm-cell' : ''}>{fmtInt(c.oi)}</td>
                                        <td className={callITM ? 'itm-cell' : ''}>{fmtPct(c.iv)}</td>
                                        <td className={callITM ? 'itm-cell' : ''}>{fmtGreek(c.delta)}</td>
                                        <td className="strike-cell">{strike.toFixed(strike % 1 === 0 ? 0 : 2)}</td>
                                        <td className={putITM ? 'itm-cell' : ''}>{fmtGreek(p.delta)}</td>
                                        <td className={putITM ? 'itm-cell' : ''}>{fmtPct(p.iv)}</td>
                                        <td className={putITM ? 'itm-cell' : ''}>{fmtInt(p.oi)}</td>
                                        <td className={putITM ? 'itm-cell' : ''}>{fmtInt(p.volume)}</td>
                                        <td className={putITM ? 'itm-cell' : ''}>{fmt(p.last)}</td>
                                        <td className={putITM ? 'itm-cell' : ''}>{fmt(p.ask)}</td>
                                        <td className={putITM ? 'itm-cell' : ''}>{fmt(p.bid)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {!loading && !error && strikes.length === 0 && chainData && (
                <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-secondary)' }}>
                    No options data available for {symbol}. Try a different symbol or expiration range.
                </div>
            )}
        </div>
    );
}

// ── Formatters ────────────────────────────────────────────────────────────

function fmt(v) {
    return v != null ? v.toFixed(2) : '—';
}
function fmtInt(v) {
    return v != null ? v.toLocaleString() : '—';
}
function fmtPct(v) {
    return v != null ? `${v.toFixed(1)}%` : '—';
}
function fmtGreek(v) {
    return v != null ? v.toFixed(3) : '—';
}
