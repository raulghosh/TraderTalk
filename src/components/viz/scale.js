/**
 * Minimal SVG charting helpers shared by the viz cores.
 * Kept dependency-free and tiny — these analytical curves (IV vs delta,
 * IV vs DTE) don't fit a time-series lib like lightweight-charts cleanly.
 */

/** Linear scale: maps a value in [d0,d1] to [r0,r1]. */
export function linScale([d0, d1], [r0, r1]) {
    const span = d1 - d0 || 1;
    return (v) => r0 + ((v - d0) / span) * (r1 - r0);
}

/** Build an SVG polyline path string from [{x,y}] screen-space points. */
export function buildPath(points) {
    return points
        .filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ');
}

/** Produce ~n "nice" evenly-spaced tick values spanning [min,max]. */
export function niceTicks(min, max, n = 4) {
    if (min === max) return [min];
    const raw = (max - min) / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm >= 5 ? 5 : norm >= 2 ? 2 : 1) * mag;
    const start = Math.ceil(min / step) * step;
    const ticks = [];
    for (let v = start; v <= max + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
    return ticks;
}

/** Pad a [min,max] domain by a fraction on each side. */
export function padDomain(min, max, frac = 0.1) {
    if (min === max) return [min - 1, max + 1];
    const pad = (max - min) * frac;
    return [min - pad, max + pad];
}

/** Line colors for multi-series charts — matches the app accent palette. */
export const SERIES_COLORS = ['#6366f1', '#06b6d4', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444'];

/**
 * P&L at expiry for a multi-leg options trade at underlying price S.
 * Legs use the build_trade result shape: { action, type, strike, mid, qty }.
 */
export function tradePnlAt(S, legs) {
    let pnl = 0;
    for (const l of legs) {
        const mid = parseFloat(l.mid) || 0;
        const intrinsic = l.type === 'CALL' ? Math.max(S - l.strike, 0) : Math.max(l.strike - S, 0);
        const sign = l.action === 'BUY' ? 1 : -1;
        pnl += sign * (intrinsic - mid) * 100 * (l.qty || 1);
    }
    return pnl;
}
