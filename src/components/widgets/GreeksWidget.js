'use client';
import { useState, useEffect } from 'react';

export default function GreeksWidget() {
    const [greeks, setGreeks] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: '__internal_greeks_only__',
                provider: 'gemini',
            }),
        }).catch(() => {});

        // Fetch positions and compute Greeks locally
        fetch('/api/schwab/accounts')
            .then(r => r.json())
            .then(data => {
                const accts = Array.isArray(data) ? data : [data];
                const acct = accts[0]?.securitiesAccount || accts[0] || {};
                const positions = (acct.positions || []).filter(p => p.instrument?.assetType === 'OPTION');

                if (positions.length === 0) {
                    setGreeks({ totalDelta: 0, totalGamma: 0, totalTheta: 0, totalVega: 0, count: 0 });
                    return;
                }

                const syms = positions.map(p => p.instrument.symbol).filter(Boolean);
                return fetch(`/api/schwab/quotes?symbols=${encodeURIComponent(syms.join(','))}`)
                    .then(r => r.json())
                    .then(quotes => {
                        let tD = 0, tG = 0, tT = 0, tV = 0;
                        for (const p of positions) {
                            const sym = p.instrument.symbol;
                            const q = quotes?.[sym]?.quote || {};
                            const qty = p.longQuantity || p.shortQuantity || 0;
                            const sign = (p.shortQuantity || 0) > 0 ? -1 : 1;
                            tD += (q.delta || 0) * qty * sign;
                            tG += (q.gamma || 0) * qty * sign;
                            tT += (q.theta || 0) * qty * sign * 100;
                            tV += (q.vega || 0) * qty * sign;
                        }
                        setGreeks({ totalDelta: tD, totalGamma: tG, totalTheta: tT, totalVega: tV, count: positions.length });
                    });
            })
            .catch(err => setError(err.message));
    }, []);

    if (error) return <div style={{ padding: 12, color: '#f87171', fontSize: 12 }}>Error: {error}</div>;
    if (!greeks) return <div style={{ padding: 12, color: 'var(--text-tertiary)', fontSize: 12 }}>Loading Greeks...</div>;

    const items = [
        { label: 'Delta (Δ)', value: greeks.totalDelta.toFixed(2), color: greeks.totalDelta > 0 ? '#22c55e' : '#ef4444' },
        { label: 'Gamma (Γ)', value: greeks.totalGamma.toFixed(4), color: '#60a5fa' },
        { label: 'Theta (Θ)', value: `$${greeks.totalTheta.toFixed(0)}/d`, color: greeks.totalTheta >= 0 ? '#22c55e' : '#ef4444' },
        { label: 'Vega (ν)', value: greeks.totalVega.toFixed(2), color: '#a78bfa' },
    ];

    return (
        <div style={{ padding: 8 }}>
            <div style={{ fontSize: 10, color: 'var(--text-tertiary)', marginBottom: 8 }}>
                {greeks.count} option position{greeks.count !== 1 ? 's' : ''}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {items.map(it => (
                    <div key={it.label} style={{ padding: '8px 10px', background: 'rgba(255,255,255,0.03)', borderRadius: 6 }}>
                        <div style={{ fontSize: 10, color: 'var(--text-tertiary)', marginBottom: 2 }}>{it.label}</div>
                        <div style={{ fontSize: 16, fontWeight: 600, color: it.color }}>{it.value}</div>
                    </div>
                ))}
            </div>
        </div>
    );
}
