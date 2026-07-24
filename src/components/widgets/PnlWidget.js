'use client';
import { useState, useEffect } from 'react';

export default function PnlWidget({ config = {} }) {
    const [pnl, setPnl] = useState(null);

    useEffect(() => {
        Promise.all([
            fetch('/api/schwab/accounts').then(r => r.json()).catch(() => null),
            fetch('/api/trades').then(r => r.json()).catch(() => ({ trades: [] })),
        ]).then(([acctData, tradesData]) => {
            const accts = Array.isArray(acctData) ? acctData : [acctData].filter(Boolean);
            const acct = accts[0]?.securitiesAccount || accts[0] || {};
            const positions = acct.positions || [];

            // Simple unrealized P&L from positions
            let unrealized = 0;
            for (const p of positions) {
                unrealized += p.currentDayProfitLoss || 0;
            }

            // Simple realized P&L from trades (net amounts)
            let realized = 0;
            const trades = tradesData.trades || [];
            for (const t of trades) {
                realized += t.netAmount || 0;
            }

            setPnl({
                realized: Math.round(realized * 100) / 100,
                unrealized: Math.round(unrealized * 100) / 100,
                total: Math.round((realized + unrealized) * 100) / 100,
                tradeCount: trades.length,
                positionCount: positions.length,
            });
        });
    }, []);

    if (!pnl) return <div style={{ padding: 12, color: 'var(--text-tertiary)', fontSize: 12 }}>Loading P&L...</div>;

    const fmtPnl = (v) => {
        const sign = v >= 0 ? '+' : '';
        return `${sign}$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
    };

    return (
        <div style={{ padding: 8 }}>
            <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>Total P&L</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: pnl.total >= 0 ? '#22c55e' : '#ef4444' }}>
                    {fmtPnl(pnl.total)}
                </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
                <div>
                    <div style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>Realized</div>
                    <div style={{ fontWeight: 500, color: pnl.realized >= 0 ? '#22c55e' : '#ef4444' }}>
                        {fmtPnl(pnl.realized)}
                    </div>
                </div>
                <div>
                    <div style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>Day P&L</div>
                    <div style={{ fontWeight: 500, color: pnl.unrealized >= 0 ? '#22c55e' : '#ef4444' }}>
                        {fmtPnl(pnl.unrealized)}
                    </div>
                </div>
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-tertiary)', marginTop: 8 }}>
                {pnl.positionCount} positions · {pnl.tradeCount} trades
            </div>
        </div>
    );
}
