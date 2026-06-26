'use client';
import { linScale, buildPath, niceTicks, padDomain, SERIES_COLORS } from './scale';

/**
 * TermStructure — ATM implied vol across expirations (IV vs DTE).
 * Pure presentational: takes the `analyze_options_chain` (fwd_vol) result.
 * Shared by the chat artifact card and the workspace AnalysisWidget.
 */

const W = 340, H = 200;
const padL = 40, padR = 14, padT = 16, padB = 28;

export default function TermStructure({ data }) {
    const term = (data?.termStructure || [])
        .filter(p => p.atmIV != null && p.dte != null)
        .slice()
        .sort((a, b) => a.dte - b.dte);

    if (term.length < 2) {
        return <Empty msg="Need at least two expirations with ATM IV to draw a term structure." />;
    }

    const dtes = term.map(p => p.dte);
    const ivs  = term.map(p => p.atmIV);
    const x = linScale([Math.min(...dtes), Math.max(...dtes)], [padL, W - padR]);
    const [yMin, yMax] = padDomain(Math.min(...ivs), Math.max(...ivs), 0.15);
    const y = linScale([yMin, yMax], [H - padB, padT]);
    const yTicks = niceTicks(yMin, yMax, 4);

    const front = term[0].atmIV, back = term[term.length - 1].atmIV;
    const shape = back > front + 0.3 ? 'Contango (upward — normal)'
        : front > back + 0.3 ? 'Backwardation (inverted — near-term stress)'
        : 'Flat';

    const pts = term.map(p => ({ x: x(p.dte), y: y(p.atmIV) }));
    const color = SERIES_COLORS[0];

    // Label up to 6 expirations on the x-axis to avoid clutter
    const labelStep = Math.ceil(term.length / 6);

    return (
        <div style={{ width: '100%' }}>
            <Header symbol={data.symbol} spot={data.spotPrice} tag={shape} />

            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} preserveAspectRatio="xMidYMid meet">
                {yTicks.map((t, i) => (
                    <g key={i}>
                        <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
                        <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fill="rgba(255,255,255,0.4)">{t}%</text>
                    </g>
                ))}

                {term.map((p, i) => (i % labelStep === 0 || i === term.length - 1) && (
                    <text key={p.expiry} x={x(p.dte)} y={H - padB + 16} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.4)">{p.dte}d</text>
                ))}

                <path d={buildPath(pts)} fill="none" stroke={color} strokeWidth="1.75" />
                {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="2.5" fill={color} />)}
            </svg>

            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4, padding: '0 4px' }}>
                ATM IV · {term[0].dte}d → {term[term.length - 1].dte}d
            </div>
        </div>
    );
}

function Header({ symbol, spot, tag }) {
    return (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>{symbol}</span>
            {spot != null && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>${Number(spot).toFixed(2)}</span>}
            {tag && <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>· {tag}</span>}
        </div>
    );
}

function Empty({ msg }) {
    return <div style={{ padding: 12, fontSize: 12, color: 'var(--text-muted)' }}>{msg}</div>;
}
