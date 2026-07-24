'use client';
import { useState, useEffect } from 'react';

export default function OptionsChainWidget({ config = {} }) {
    const { symbol = 'SPY', dteMax = 60 } = config;
    const [chain, setChain] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setLoading(true);
        fetch(`/api/schwab/options?symbol=${encodeURIComponent(symbol)}&strikeCount=10&dteMax=${dteMax}`)
            .then(r => r.json())
            .then(data => {
                if (data.source === 'schwab') {
                    const firstExpiry = Object.keys(data.callExpDateMap || {})[0];
                    if (!firstExpiry) { setChain(null); return; }

                    const callMap = data.callExpDateMap[firstExpiry] || {};
                    const putMap  = data.putExpDateMap?.[firstExpiry] || {};
                    const strikes = [...new Set([...Object.keys(callMap), ...Object.keys(putMap)])]
                        .map(Number).sort((a, b) => a - b);

                    const rows = strikes.map(s => ({
                        strike: s,
                        callBid: callMap[s]?.[0]?.bid,
                        callAsk: callMap[s]?.[0]?.ask,
                        callIV: callMap[s]?.[0]?.volatility,
                        putBid: putMap[s]?.[0]?.bid,
                        putAsk: putMap[s]?.[0]?.ask,
                        putIV: putMap[s]?.[0]?.volatility,
                    }));

                    setChain({ expiry: firstExpiry.split(':')[0], rows, spot: data.underlyingPrice });
                } else {
                    setChain(null);
                }
            })
            .catch(() => setChain(null))
            .finally(() => setLoading(false));
    }, [symbol, dteMax]);

    if (loading) return <div style={{ padding: 12, color: 'var(--text-tertiary)', fontSize: 12 }}>Loading chain...</div>;
    if (!chain) return <div style={{ padding: 12, color: 'var(--text-tertiary)', fontSize: 12 }}>No chain data for {symbol}</div>;

    return (
        <div style={{ overflow: 'auto', height: '100%', fontSize: 11 }}>
            <div style={{ fontSize: 10, color: 'var(--text-tertiary)', padding: '2px 4px' }}>
                {symbol} · Exp: {chain.expiry} · Spot: ${chain.spot?.toFixed(2) || '—'}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                    <tr style={{ color: 'var(--text-tertiary)', fontSize: 9 }}>
                        <th style={{ padding: '3px 4px', color: '#4ade80' }}>C Bid</th>
                        <th style={{ padding: '3px 4px', color: '#4ade80' }}>C Ask</th>
                        <th style={{ padding: '3px 4px', color: '#4ade80' }}>C IV</th>
                        <th style={{ padding: '3px 4px', fontWeight: 700 }}>Strike</th>
                        <th style={{ padding: '3px 4px', color: '#f87171' }}>P IV</th>
                        <th style={{ padding: '3px 4px', color: '#f87171' }}>P Bid</th>
                        <th style={{ padding: '3px 4px', color: '#f87171' }}>P Ask</th>
                    </tr>
                </thead>
                <tbody>
                    {chain.rows.map(r => (
                        <tr key={r.strike} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                            <td style={{ padding: '2px 4px', textAlign: 'right' }}>{r.callBid?.toFixed(2) ?? '—'}</td>
                            <td style={{ padding: '2px 4px', textAlign: 'right' }}>{r.callAsk?.toFixed(2) ?? '—'}</td>
                            <td style={{ padding: '2px 4px', textAlign: 'right' }}>{r.callIV != null ? (r.callIV * 100).toFixed(1) + '%' : '—'}</td>
                            <td style={{ padding: '2px 4px', textAlign: 'center', fontWeight: 600 }}>{r.strike}</td>
                            <td style={{ padding: '2px 4px', textAlign: 'right' }}>{r.putIV != null ? (r.putIV * 100).toFixed(1) + '%' : '—'}</td>
                            <td style={{ padding: '2px 4px', textAlign: 'right' }}>{r.putBid?.toFixed(2) ?? '—'}</td>
                            <td style={{ padding: '2px 4px', textAlign: 'right' }}>{r.putAsk?.toFixed(2) ?? '—'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
