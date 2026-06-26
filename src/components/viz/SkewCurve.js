'use client';
import { linScale, buildPath, niceTicks, padDomain, SERIES_COLORS } from './scale';

/**
 * SkewCurve — implied-vol smile by delta bucket.
 * Pure presentational: takes the `analyze_options_chain` (delta_skew) result.
 * Mounted identically in the chat artifact card and the workspace AnalysisWidget.
 */

const W = 340, H = 200;
const padL = 40, padR = 14, padT = 16, padB = 28;

// x-axis buckets, put wing (left) → call wing (right)
const BUCKETS = [
    { key: 'put10dIV',  label: '10ΔP' },
    { key: 'put25dIV',  label: '25ΔP' },
    { key: 'atmIV',     label: 'ATM'  },
    { key: 'call25dIV', label: '25ΔC' },
    { key: 'call10dIV', label: '10ΔC' },
];

export default function SkewCurve({ data }) {
    const expirations = (data?.expirations || [])
        .filter(e => e.atmIV != null && (e.put25dIV != null || e.call25dIV != null))
        .slice()
        .sort((a, b) => (a.dte ?? 1e9) - (b.dte ?? 1e9))
        .slice(0, 4);

    if (expirations.length === 0) {
        return <Empty msg="No delta-based IV data available for this symbol." />;
    }

    // Collect all IV values to size the y-axis
    const allIV = [];
    for (const e of expirations) {
        for (const b of BUCKETS) if (e[b.key] != null) allIV.push(e[b.key]);
    }
    const [yMin, yMax] = padDomain(Math.min(...allIV), Math.max(...allIV), 0.12);

    const x = linScale([0, BUCKETS.length - 1], [padL, W - padR]);
    const y = linScale([yMin, yMax], [H - padB, padT]);
    const yTicks = niceTicks(yMin, yMax, 4);

    const nearest = expirations[0];
    const skew25 = (nearest.put25dIV != null && nearest.call25dIV != null)
        ? +(nearest.put25dIV - nearest.call25dIV).toFixed(1) : null;

    return (
        <div style={{ width: '100%' }}>
            <Header symbol={data.symbol} spot={data.spotPrice}
                tag={skew25 != null ? `${skew25 > 0 ? '+' : ''}${skew25} pt 25Δ skew · ${skew25 > 0.5 ? 'puts bid (downside fear)' : skew25 < -0.5 ? 'calls bid' : 'flat'}` : null} />

            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} preserveAspectRatio="xMidYMid meet">
                {/* y gridlines + labels */}
                {yTicks.map((t, i) => (
                    <g key={i}>
                        <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
                        <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fill="rgba(255,255,255,0.4)">{t}%</text>
                    </g>
                ))}

                {/* x labels + ATM marker */}
                {BUCKETS.map((b, i) => (
                    <text key={b.key} x={x(i)} y={H - padB + 16} textAnchor="middle" fontSize="9"
                        fill={b.key === 'atmIV' ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.4)'}>{b.label}</text>
                ))}
                <line x1={x(2)} x2={x(2)} y1={padT} y2={H - padB} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" strokeWidth="1" />

                {/* one polyline per expiration */}
                {expirations.map((e, ei) => {
                    const color = SERIES_COLORS[ei % SERIES_COLORS.length];
                    const pts = BUCKETS.map((b, i) => e[b.key] != null ? { x: x(i), y: y(e[b.key]) } : null).filter(Boolean);
                    return (
                        <g key={e.expiry}>
                            <path d={buildPath(pts)} fill="none" stroke={color} strokeWidth="1.75" />
                            {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="2.5" fill={color} />)}
                        </g>
                    );
                })}
            </svg>

            {/* legend */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6, padding: '0 4px' }}>
                {expirations.map((e, ei) => (
                    <span key={e.expiry} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--text-muted)' }}>
                        <span style={{ width: 8, height: 8, borderRadius: 2, background: SERIES_COLORS[ei % SERIES_COLORS.length] }} />
                        {e.dte}d
                    </span>
                ))}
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
