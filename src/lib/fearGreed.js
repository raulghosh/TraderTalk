/**
 * Fear & Greed helpers.
 *
 * Primary source: CNN Fear & Greed Index (fetched server-side via fetchCnnFearGreed).
 * Legacy computed index is kept for fallback but no longer called by default.
 */

export function fearGreedLabel(score) {
    if (score >= 75) return 'Extreme Greed';
    if (score >= 55) return 'Greed';
    if (score >= 45) return 'Neutral';
    if (score >= 25) return 'Fear';
    return 'Extreme Fear';
}

export function fearGreedColor(score) {
    if (score >= 75) return '#10b981'; // green
    if (score >= 55) return '#6ee7b7'; // light green
    if (score >= 45) return '#f59e0b'; // amber
    if (score >= 25) return '#f97316'; // orange
    return '#ef4444';                  // red
}

/**
 * Score the VIX level component (0–100).
 * @param {number|null} vix
 */
function scoreVix(vix) {
    if (vix === null || vix === undefined) return { score: 50, hasData: false };
    let score;
    if      (vix < 13) score = 90;
    else if (vix < 15) score = 75;
    else if (vix < 18) score = 60;
    else if (vix < 22) score = 45;
    else if (vix < 28) score = 30;
    else if (vix < 35) score = 15;
    else               score = 5;
    return { score, hasData: true };
}

/**
 * Score the VIX term structure component (0–100).
 * @param {string|null} termStructure
 */
function scoreVixTermStructure(termStructure) {
    if (termStructure === null || termStructure === undefined) return { score: 50, hasData: false };
    let score;
    if      (termStructure === 'contango')       score = 70;
    else if (termStructure === 'backwardation')  score = 20;
    else                                         score = 50;
    return { score, hasData: termStructure === 'contango' || termStructure === 'backwardation' };
}

/**
 * Score the HY credit spread component (0–100).
 * @param {number|null} hySpread  — in percent
 */
function scoreHySpread(hySpread) {
    if (hySpread === null || hySpread === undefined) return { score: 50, hasData: false };
    let score;
    if      (hySpread < 3) score = 85;
    else if (hySpread < 4) score = 70;
    else if (hySpread < 5) score = 55;
    else if (hySpread < 6) score = 35;
    else if (hySpread < 8) score = 20;
    else                   score = 5;
    return { score, hasData: true };
}

/**
 * Score the 10s-2s yield curve component (0–100).
 * @param {number|null} yieldSpread10s2s  — in percent
 */
function scoreYieldCurve(yieldSpread10s2s) {
    if (yieldSpread10s2s === null || yieldSpread10s2s === undefined) return { score: 50, hasData: false };
    let score;
    if      (yieldSpread10s2s >   1.5) score = 80;
    else if (yieldSpread10s2s >   0.5) score = 65;
    else if (yieldSpread10s2s >   0.0) score = 50;
    else if (yieldSpread10s2s > -0.25) score = 35;
    else if (yieldSpread10s2s > -0.75) score = 20;
    else                               score = 10;
    return { score, hasData: true };
}

/**
 * Compute a composite Fear & Greed index (0–100) from available market metadata.
 *
 * @param {object} meta  — metadata object from enrichment (e.g. from data/metadata.json)
 * @returns {{ score: number|null, label: string, color: string, components: Array, availableComponents: number }}
 */
export function computeFearGreed(meta) {
    if (!meta) {
        return { score: null, label: 'No Data', color: 'var(--text-muted)', components: [], availableComponents: 0 };
    }

    const vix  = scoreVix(meta.vixClose);
    const ts   = scoreVixTermStructure(meta.vixTermStructure);
    const hy   = scoreHySpread(meta.hySpread);
    const yc   = scoreYieldCurve(meta.yieldSpread10s2s);

    const components = [
        { name: 'VIX Level',       score: vix.score, value: meta.vixClose,           hasData: vix.hasData },
        { name: 'VIX Term Struct', score: ts.score,  value: meta.vixTermStructure,    hasData: ts.hasData  },
        { name: 'HY Credit Spread',score: hy.score,  value: meta.hySpread,            hasData: hy.hasData  },
        { name: 'Yield Curve',     score: yc.score,  value: meta.yieldSpread10s2s,    hasData: yc.hasData  },
    ];

    const withData = components.filter(c => c.hasData);

    if (withData.length === 0) {
        return { score: null, label: 'No Data', color: 'var(--text-muted)', components: [], availableComponents: 0 };
    }

    const average = components.reduce((sum, c) => sum + c.score, 0) / components.length;
    const rounded = Math.round(average);

    return {
        score:               rounded,
        label:               fearGreedLabel(rounded),
        color:               fearGreedColor(rounded),
        components:          components.map(({ hasData: _hasData, ...c }) => c), // strip internal flag
        availableComponents: withData.length,
    };
}

// ── CNN Fear & Greed (primary source) ──────────────────────────────────────

const CNN_URL = 'https://production.dataviz.cnn.io/index/fearandgreed/graphdata';

// Simple module-level cache — CNN updates once per day; 30-min TTL
let _cnnCache = null;
let _cnnCacheTs = 0;
const CNN_CACHE_TTL = 30 * 60 * 1000;

/**
 * Fetch the live CNN Fear & Greed Index.
 * Returns the same shape as computeFearGreed() so consumers are interchangeable.
 * Falls back to null on any network error.
 *
 * @returns {Promise<object|null>}
 */
export async function fetchCnnFearGreed() {
    if (_cnnCache && Date.now() - _cnnCacheTs < CNN_CACHE_TTL) {
        return _cnnCache;
    }

    try {
        const res = await fetch(CNN_URL, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; TraderTalk/1.0)',
                'Accept':     'application/json',
                'Referer':    'https://edition.cnn.com/markets/fear-and-greed',
            },
        });

        if (!res.ok) throw new Error(`CNN API ${res.status}`);

        const data = await res.json();
        const fg   = data.fear_and_greed;
        if (!fg || fg.score == null) throw new Error('Unexpected CNN response shape');

        const score = Math.round(fg.score);

        const snapshots = [
            { name: 'Prev Close',  val: fg.previous_close   },
            { name: '1 Week Ago',  val: fg.previous_1_week  },
            { name: '1 Month Ago', val: fg.previous_1_month },
            { name: '1 Year Ago',  val: fg.previous_1_year  },
        ];

        const components = snapshots
            .filter(s => s.val != null)
            .map(s => ({ name: s.name, score: Math.round(s.val), value: Math.round(s.val) }));

        const result = {
            score,
            label:            fearGreedLabel(score),
            color:            fearGreedColor(score),
            source:           'CNN',
            timestamp:        fg.timestamp || null,
            previousClose:    fg.previous_close   != null ? Math.round(fg.previous_close)   : null,
            previous1Week:    fg.previous_1_week  != null ? Math.round(fg.previous_1_week)  : null,
            previous1Month:   fg.previous_1_month != null ? Math.round(fg.previous_1_month) : null,
            previous1Year:    fg.previous_1_year  != null ? Math.round(fg.previous_1_year)  : null,
            components,
            availableComponents: components.length,
        };

        _cnnCache   = result;
        _cnnCacheTs = Date.now();
        return result;
    } catch (err) {
        console.warn('[FearGreed] CNN fetch failed:', err.message);
        return _cnnCache || null; // return stale cache if available
    }
}
