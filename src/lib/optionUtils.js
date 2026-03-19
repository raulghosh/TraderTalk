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
