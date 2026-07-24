'use client';
import { linScale, buildPath, niceTicks, padDomain, tradePnlAt } from './scale';

/**
 * TradeTicket — proposed trade card from the build_trade tool.
 * Legs table + payoff-at-expiry diagram + risk stats, one artifact.
 * Execution stays with the human: no order submission from here.
 */

const W = 340, H = 170;
const padL = 46, padR = 14, padT = 12, padB = 24;

export default function TradeTicket({ data }) {
    const legs = data?.legs || [];
    if (legs.length === 0) {
        return <div style={{ padding: 12, fontSize: 12, color: 'var(--text-muted)' }}>No trade legs to display.</div>;
    }

    const spot = Number(data.spotPrice) || 0;
    const strikes = legs.map(l => l.strike).filter(Number.isFinite);
    const kinks = [...strikes, spot].filter(v => v > 0);
    const lo0 = Math.min(...kinks), hi0 = Math.max(...kinks);
    const span = Math.max(hi0 - lo0, spot * 0.05 || 1);
    const [lo, hi] = [lo0 - span * 0.35, hi0 + span * 0.35];

    // Payoff is piecewise linear — sampling edges + strikes is exact.
    const xs = [lo, ...strikes.slice().sort((a, b) => a - b), hi];
    const pts = xs.map(s => ({ s, pnl: tradePnlAt(s, legs) }));

    const pnls = pts.map(p => p.pnl);
    const [yMin, yMax] = padDomain(Math.min(...pnls, 0), Math.max(...pnls, 0), 0.15);

    const x = linScale([lo, hi], [padL, W - padR]);
    const y = linScale([yMin, yMax], [H - padB, padT]);
    const screenPts = pts.map(p => ({ x: x(p.s), y: y(p.pnl) }));
    const zeroY = y(0);

    // Area path closed to the zero line, rendered twice through clip
    // rects above/below zero for profit/loss shading.
    const areaPath = `${buildPath(screenPts)} L${x(hi).toFixed(1)},${zeroY.toFixed(1)} L${x(lo).toFixed(1)},${zeroY.toFixed(1)} Z`;

    const xTicks = niceTicks(lo, hi, 4);
    const isCredit = parseFloat(data.netCredit) >= 0;

    return (
        <div style={{ width: '100%' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {data.underlying} {data.strategy}
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {data.expiry} · {data.dte}d {spot ? `· spot $${spot.toFixed(2)}` : ''}
                </span>
            </div>

            {/* Legs */}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10.5, marginBottom: 8 }}>
                <tbody>
                    {legs.map((l, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                            <td style={{ padding: '3px 4px', fontWeight: 700, color: l.action === 'SELL' ? '#ef4444' : '#10b981' }}>{l.action}</td>
                            <td style={{ padding: '3px 4px', color: 'var(--text-secondary)' }}>{l.qty}× {l.strike} {l.type}</td>
                            <td style={{ padding: '3px 4px', textAlign: 'right', color: 'var(--text-secondary)' }}>${l.mid}</td>
                            <td style={{ padding: '3px 4px', textAlign: 'right', color: 'var(--text-muted)' }}>{l.delta}Δ</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {/* Payoff diagram */}
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} preserveAspectRatio="xMidYMid meet">
                <defs>
                    <clipPath id="tt-above"><rect x="0" y="0" width={W} height={zeroY} /></clipPath>
                    <clipPath id="tt-below"><rect x="0" y={zeroY} width={W} height={H - zeroY} /></clipPath>
                </defs>

                <path d={areaPath} fill="rgba(16,185,129,0.15)" clipPath="url(#tt-above)" />
                <path d={areaPath} fill="rgba(239,68,68,0.15)" clipPath="url(#tt-below)" />

                {/* zero line + x ticks */}
                <line x1={padL} x2={W - padR} y1={zeroY} y2={zeroY} stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
                {xTicks.map((t, i) => (
                    <text key={i} x={x(t)} y={H - padB + 14} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.4)">{t}</text>
                ))}

                {/* y extremes */}
                <text x={padL - 6} y={y(yMax) + 8} textAnchor="end" fontSize="9" fill="rgba(255,255,255,0.4)">${Math.round(yMax)}</text>
                <text x={padL - 6} y={y(yMin)} textAnchor="end" fontSize="9" fill="rgba(255,255,255,0.4)">${Math.round(yMin)}</text>

                {/* spot marker */}
                {spot > lo && spot < hi && (
                    <line x1={x(spot)} x2={x(spot)} y1={padT} y2={H - padB} stroke="rgba(255,255,255,0.18)" strokeDasharray="3 3" strokeWidth="1" />
                )}

                {/* payoff line */}
                <path d={buildPath(screenPts)} fill="none" stroke="#6366f1" strokeWidth="1.75" />
            </svg>

            {/* Risk stats */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 6, padding: '0 4px', fontSize: 10, color: 'var(--text-muted)' }}>
                <Stat label={isCredit ? 'Net credit' : 'Net debit'} value={`$${Math.abs(parseFloat(data.netCredit) || 0)}`} />
                <Stat label="Max profit" value={fmtMoney(data.maxProfit)} />
                <Stat label="Max loss" value={fmtMoney(data.maxLoss)} />
                {data.breakevens?.length > 0 && <Stat label="Breakevens" value={data.breakevens.join(' / ')} />}
                {data.greeks && <Stat label="Θ/day" value={data.greeks.thetaPerDay} />}
            </div>
        </div>
    );
}

function fmtMoney(v) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? `$${n}` : String(v ?? '—');
}

function Stat({ label, value }) {
    return (
        <span>
            <span style={{ opacity: 0.7 }}>{label}</span>{' '}
            <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{value}</span>
        </span>
    );
}
