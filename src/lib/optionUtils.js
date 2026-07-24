/**
 * Parse an OSI-format option symbol e.g. "SPX   260117C05250000"
 * Format: 6-char underlying (space-padded) + YYMMDD + C/P + 8-digit strike (×1000)
 */
export function parseOptionSymbol(symbol) {
    if (!symbol || symbol.length < 15) return null;
    try {
        const underlying = symbol.substring(0, 6).trim();
        const dateStr = symbol.substring(6, 12);
        const optionType = symbol.substring(12, 13);
        const strikeStr = symbol.substring(13, 21);

        if (!/^\d{6}$/.test(dateStr)) return null;
        if (!['C', 'P'].includes(optionType)) return null;

        const year = 2000 + parseInt(dateStr.substring(0, 2));
        const month = parseInt(dateStr.substring(2, 4));
        const day = parseInt(dateStr.substring(4, 6));
        const strike = parseInt(strikeStr) / 1000;
        const expiryStr = `${month}/${day}/${String(year).slice(2)}`;

        return { underlying, year, month, day, optionType, strike, expiryStr };
    } catch {
        return null;
    }
}

/**
 * Human-readable display name for a parsed option e.g. "SPX 5250C 1/17/26"
 */
export function optionDisplayName(parsedOption) {
    if (!parsedOption) return '';
    const { underlying, strike, optionType, expiryStr } = parsedOption;
    const strikeDisplay = strike % 1 === 0 ? strike.toFixed(0) : strike.toFixed(1);
    return `${underlying} ${strikeDisplay}${optionType} ${expiryStr}`;
}

/**
 * Auto-detect strategy type from a list of parsed positions
 */
export function detectStrategyType(legs) {
    const calls = legs.filter(l => l.parsedOption?.optionType === 'C');
    const puts = legs.filter(l => l.parsedOption?.optionType === 'P');
    const longs = legs.filter(l => l.quantity > 0);
    const shorts = legs.filter(l => l.quantity < 0);
    const n = legs.length;

    if (n === 1) {
        const [l] = legs;
        if (l.quantity > 0) return l.parsedOption?.optionType === 'C' ? 'Long Call' : 'Long Put';
        return l.parsedOption?.optionType === 'C' ? 'Short Call' : 'Short Put';
    }
    if (n === 2) {
        if (calls.length === 1 && puts.length === 1) {
            if (shorts.length === 2) return 'Short Strangle';
            if (longs.length === 2) return 'Long Strangle';
            return 'Strangle';
        }
        if (calls.length === 2) {
            if (shorts.length === 1 && longs.length === 1) return 'Call Spread';
            if (shorts.length === 2) return 'Short Calls';
            if (longs.length === 2) return 'Long Calls';
        }
        if (puts.length === 2) {
            if (shorts.length === 1 && longs.length === 1) return 'Put Spread';
            if (shorts.length === 2) return 'Short Puts';
            if (longs.length === 2) return 'Long Puts';
        }
    }
    if (n === 4 && calls.length === 2 && puts.length === 2) {
        if (shorts.length === 4) return 'Iron Condor';
        if (longs.length === 4) return 'Reverse Iron Condor';
        if (shorts.length === 2 && longs.length === 2) return 'Iron Condor';
    }
    if (n === 3) return 'Butterfly';
    if (n === 6) return 'Iron Butterfly';
    return 'Custom';
}

// ── Risk Aggregation (shared by positions + dashboard pages) ─────────────

/**
 * Aggregate Greeks across option legs (considering quantity and direction).
 * Returns { theta, delta, gamma, vega } or null if no Greeks available.
 */
export function aggregateGreeks(legs) {
    let theta = 0, delta = 0, gamma = 0, vega = 0;
    let hasAny = false;
    for (const l of legs) {
        const q = Math.abs(l.quantity || 0);
        const sign = (l.quantity || 0) > 0 ? 1 : -1;
        if (l.theta  != null) { theta  += l.theta  * q * sign; hasAny = true; }
        if (l.delta  != null) { delta  += l.delta  * q * sign; }
        if (l.gamma  != null) { gamma  += l.gamma  * q * sign; }
        if (l.vega   != null) { vega   += l.vega   * q * sign; }
    }
    return hasAny ? { theta, delta, gamma, vega } : null;
}

/**
 * Compute max profit / max loss / breakevens for recognized strategy types.
 * Returns { maxProfit, maxLoss, breakevens } or null for generic strategies.
 */
export function strategyRiskSummary(type, legs) {
    const calls  = legs.filter(l => l.parsedOption?.optionType === 'C');
    const puts   = legs.filter(l => l.parsedOption?.optionType === 'P');
    const shorts = legs.filter(l => l.quantity < 0);
    const longs  = legs.filter(l => l.quantity > 0);

    const netPremium = legs.reduce((s, l) => {
        const mult = l.quantity > 0 ? -1 : 1; // short = received premium
        return s + l.avgPrice * Math.abs(l.quantity) * 100 * mult;
    }, 0);

    if (type === 'Iron Condor' && calls.length >= 2 && puts.length >= 2) {
        const shortCall = calls.find(l => l.quantity < 0);
        const longCall  = calls.find(l => l.quantity > 0);
        const shortPut  = puts.find(l => l.quantity < 0);
        const longPut   = puts.find(l => l.quantity > 0);
        if (shortCall && longCall && shortPut && longPut) {
            const callSpread = (longCall.parsedOption?.strike - shortCall.parsedOption?.strike) * 100;
            const putSpread  = (shortPut.parsedOption?.strike - longPut.parsedOption?.strike) * 100;
            const maxLoss    = Math.max(callSpread, putSpread) - Math.abs(netPremium);
            return {
                maxProfit: Math.abs(netPremium).toFixed(0),
                maxLoss:   maxLoss.toFixed(0),
                breakevens: [
                    (shortPut.parsedOption?.strike  - Math.abs(netPremium)/100).toFixed(0),
                    (shortCall.parsedOption?.strike + Math.abs(netPremium)/100).toFixed(0),
                ],
            };
        }
    }

    if ((type === 'Call Spread' || type === 'Put Spread') && longs.length && shorts.length) {
        const spread = Math.abs(
            (longs[0].parsedOption?.strike - shorts[0].parsedOption?.strike) * 100 * Math.abs(longs[0].quantity)
        );
        return {
            maxProfit: Math.abs(netPremium).toFixed(0),
            maxLoss:   (spread - Math.abs(netPremium)).toFixed(0),
            breakevens: [],
        };
    }

    return null;
}

/**
 * Generate a simple unique ID
 */
export function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
}

/**
 * Group transactions by time proximity (within windowMs milliseconds)
 */
export function groupByTime(transactions, windowMs = 120000) {
    if (!transactions.length) return [];
    const sorted = [...transactions].sort((a, b) => new Date(a.date) - new Date(b.date));
    const groups = [];
    let current = [sorted[0]];

    for (let i = 1; i < sorted.length; i++) {
        const prev = new Date(sorted[i - 1].date);
        const curr = new Date(sorted[i].date);
        if (curr - prev <= windowMs) {
            current.push(sorted[i]);
        } else {
            groups.push(current);
            current = [sorted[i]];
        }
    }
    groups.push(current);
    return groups;
}
