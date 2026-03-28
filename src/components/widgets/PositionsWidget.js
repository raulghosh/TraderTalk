'use client';
import { useState, useEffect } from 'react';

export default function PositionsWidget({ config = {} }) {
    const [positions, setPositions] = useState([]);
    const filter = config.filter || 'all'; // 'all' | 'options' | 'equity'

    useEffect(() => {
        fetch('/api/schwab/accounts')
            .then(r => r.json())
            .then(data => {
                const accts = Array.isArray(data) ? data : [data];
                const acct = accts[0]?.securitiesAccount || accts[0] || {};
                let pos = (acct.positions || []).map(p => ({
                    symbol: p.instrument?.symbol || '',
                    type: p.instrument?.assetType || 'EQUITY',
                    qty: p.longQuantity || -(p.shortQuantity || 0),
                    marketValue: p.marketValue || 0,
                    dayPnl: p.currentDayProfitLoss || 0,
                }));
                if (filter === 'options') pos = pos.filter(p => p.type === 'OPTION');
                else if (filter === 'equity') pos = pos.filter(p => p.type === 'EQUITY');
                setPositions(pos);
            })
            .catch(() => {});
    }, [filter]);

    if (positions.length === 0) {
        return <div style={{ padding: 16, color: 'var(--text-tertiary)', fontSize: 12, textAlign: 'center' }}>No positions</div>;
    }

    return (
        <div style={{ overflow: 'auto', height: '100%' }}>
            <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse' }}>
                <thead>
                    <tr style={{ color: 'var(--text-tertiary)', fontSize: 10 }}>
                        <th style={{ textAlign: 'left', padding: '4px 6px' }}>Symbol</th>
                        <th style={{ textAlign: 'right', padding: '4px 6px' }}>Qty</th>
                        <th style={{ textAlign: 'right', padding: '4px 6px' }}>MktVal</th>
                        <th style={{ textAlign: 'right', padding: '4px 6px' }}>Day P&L</th>
                    </tr>
                </thead>
                <tbody>
                    {positions.map((p, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                            <td style={{ padding: '4px 6px', fontWeight: 500 }}>{p.symbol}</td>
                            <td style={{ textAlign: 'right', padding: '4px 6px' }}>{p.qty}</td>
                            <td style={{ textAlign: 'right', padding: '4px 6px' }}>${Math.abs(p.marketValue).toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                            <td style={{ textAlign: 'right', padding: '4px 6px', color: p.dayPnl >= 0 ? '#22c55e' : '#ef4444' }}>
                                {p.dayPnl >= 0 ? '+' : ''}{p.dayPnl.toFixed(2)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
