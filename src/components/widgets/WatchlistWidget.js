'use client';
import { useState, useEffect } from 'react';
import { useWorkspace } from '@/context/WorkspaceProvider';
import { TrendingUp, TrendingDown } from 'lucide-react';

export default function WatchlistWidget() {
    const { activeWorkspace } = useWorkspace();
    const [quotes, setQuotes] = useState({});
    const symbols = activeWorkspace?.watchlist || ['SPY'];

    useEffect(() => {
        if (symbols.length === 0) return;
        fetch(`/api/alpaca/quotes?symbols=${symbols.join(',')}`)
            .then(r => r.json())
            .then(data => setQuotes(data))
            .catch(() => {});
    }, [symbols.join(',')]);

    return (
        <div style={{ overflow: 'auto', height: '100%' }}>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                <thead>
                    <tr style={{ color: 'var(--text-tertiary)', fontSize: 10 }}>
                        <th style={{ textAlign: 'left', padding: '4px 8px' }}>Symbol</th>
                        <th style={{ textAlign: 'right', padding: '4px 8px' }}>Price</th>
                        <th style={{ textAlign: 'right', padding: '4px 8px' }}>Change</th>
                        <th style={{ textAlign: 'right', padding: '4px 8px' }}>%</th>
                    </tr>
                </thead>
                <tbody>
                    {symbols.map(sym => {
                        const q = quotes[sym];
                        const isUp = q?.change >= 0;
                        return (
                            <tr key={sym} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                <td style={{ padding: '6px 8px', fontWeight: 500 }}>{sym}</td>
                                <td style={{ textAlign: 'right', padding: '6px 8px' }}>
                                    {q?.price != null ? `$${q.price.toFixed(2)}` : '—'}
                                </td>
                                <td style={{ textAlign: 'right', padding: '6px 8px', color: isUp ? '#22c55e' : '#ef4444' }}>
                                    {q?.change != null ? `${isUp ? '+' : ''}${q.change.toFixed(2)}` : '—'}
                                </td>
                                <td style={{ textAlign: 'right', padding: '6px 8px', color: isUp ? '#22c55e' : '#ef4444' }}>
                                    {q?.changePct != null ? `${isUp ? '+' : ''}${q.changePct.toFixed(2)}%` : '—'}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
