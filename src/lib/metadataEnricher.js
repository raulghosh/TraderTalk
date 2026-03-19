/**
 * metadataEnricher.js — Enriches trade dates with macro/market context.
 *
 * Three tiers, in order of API cost:
 *   1. enrichTimestamp()   — pure computation, zero API calls
 *   2. enrichMacro()       — FRED API (free, needs FRED_API_KEY or uses anon endpoint)
 *   3. enrichVolRegime()   — Schwab VIX quote (already authenticated)
 *
 * All enrichment is cached daily in data/metadata.json.
 * enrichAll(dateStr) is the main export — returns merged metadata for a date.
 *
 * Event calendars (FOMC, CPI, NFP, OpEx) are hardcoded through 2026 and
 * can be extended cheaply.
 */

import fs   from 'fs';
import path from 'path';

const DATA_DIR      = path.join(process.cwd(), 'data');
const METADATA_FILE = path.join(DATA_DIR, 'metadata.json');

// ─────────────────────────────────────────────────────────────
// Cache helpers
// ─────────────────────────────────────────────────────────────

function readCache() {
    try {
        if (!fs.existsSync(METADATA_FILE)) return {};
        return JSON.parse(fs.readFileSync(METADATA_FILE, 'utf8'));
    } catch { return {}; }
}

function writeCache(cache) {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(METADATA_FILE, JSON.stringify(cache, null, 2), 'utf8');
}

// ─────────────────────────────────────────────────────────────
// 1. TIMESTAMP ENRICHMENT — zero API
// ─────────────────────────────────────────────────────────────

/**
 * All monthly standard OpEx dates (3rd Friday of each month) 2024-2027.
 * Returns an array of 'YYYY-MM-DD' strings.
 */
function buildMonthlyOpExDates() {
    const results = [];
    for (let y = 2024; y <= 2027; y++) {
        for (let m = 0; m < 12; m++) {
            // Find 3rd Friday
            const d = new Date(Date.UTC(y, m, 1));
            let friCount = 0;
            while (friCount < 3) {
                if (d.getUTCDay() === 5) friCount++;
                if (friCount < 3) d.setUTCDate(d.getUTCDate() + 1);
            }
            results.push(d.toISOString().split('T')[0]);
        }
    }
    return results;
}

const MONTHLY_OPEX = buildMonthlyOpExDates();

/** Quad witching = March/June/September/December OpEx (3rd Friday) */
function isQuadWitching(dateStr) {
    if (!MONTHLY_OPEX.includes(dateStr)) return false;
    const m = parseInt(dateStr.split('-')[1], 10);
    return [3, 6, 9, 12].includes(m);
}

/**
 * VIX options expire on the Wednesday 30 days before the standard SPX OpEx.
 * Approximate: find the Wednesday that is ~30d before the next monthly OpEx.
 */
function buildVixExpiries() {
    return MONTHLY_OPEX.map(opexStr => {
        const opex = new Date(opexStr + 'T00:00:00Z');
        const target = new Date(opex);
        target.setUTCDate(target.getUTCDate() - 30);
        // Walk to nearest Wednesday
        while (target.getUTCDay() !== 3) target.setUTCDate(target.getUTCDate() - 1);
        return target.toISOString().split('T')[0];
    });
}
const VIX_EXPIRIES = buildVixExpiries();

/**
 * SPX/SPY weekly expirations: Mon, Wed, Fri of every week.
 * Build for 2024–2027.
 */
function buildWeeklyOpExDates() {
    const results = [];
    const start = new Date(Date.UTC(2024, 0, 1));
    const end   = new Date(Date.UTC(2027, 11, 31));
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        const dow = d.getUTCDay();
        if (dow === 1 || dow === 3 || dow === 5) {
            results.push(d.toISOString().split('T')[0]);
        }
    }
    return results;
}
const WEEKLY_OPEX = buildWeeklyOpExDates();

/** Returns how many calendar days until the next date in a sorted array. */
function daysUntilNext(dateStr, sortedDates) {
    const ref = new Date(dateStr + 'T00:00:00Z');
    for (const d of sortedDates) {
        const diff = Math.round((new Date(d + 'T00:00:00Z') - ref) / 86400000);
        if (diff >= 0) return diff;
    }
    return null;
}

/** Returns how many calendar days since the last date in a sorted array. */
function daysSinceLast(dateStr, sortedDates) {
    const ref = new Date(dateStr + 'T00:00:00Z');
    let last = null;
    for (const d of sortedDates) {
        if (new Date(d + 'T00:00:00Z') <= ref) last = d;
        else break;
    }
    if (!last) return null;
    return Math.round((ref - new Date(last + 'T00:00:00Z')) / 86400000);
}

/**
 * Determine trading session from an ISO datetime string.
 * Assumes US Eastern time offset (rough): UTC-5 (EST) or UTC-4 (EDT).
 * For simplicity, uses UTC-5 (conservative). For production, use a proper tz lib.
 */
function tradingSession(isoDatetime) {
    if (!isoDatetime || !isoDatetime.includes('T')) return 'regular';
    const d = new Date(isoDatetime);
    // Approximate ET offset: observe DST by checking month
    const month = d.getUTCMonth() + 1;
    const isDST = month > 3 && month < 11;
    const etOffsetHours = isDST ? -4 : -5;
    const etHour = d.getUTCHours() + etOffsetHours;
    const etMin  = d.getUTCMinutes();
    const etTime = etHour + etMin / 60;

    if (etTime >= 4   && etTime < 9.5)  return 'premarket';
    if (etTime >= 9.5 && etTime < 11)   return 'morning';
    if (etTime >= 11  && etTime < 15)   return 'midday';
    if (etTime >= 15  && etTime < 16)   return 'power_hour';
    if (etTime >= 16  && etTime < 20)   return 'afterhours';
    return 'overnight';
}

/** Pure enrichment from date string alone — no API needed. */
export function enrichTimestamp(dateStr, isoDatetime = null) {
    const d   = new Date(dateStr + 'T00:00:00Z');
    const dow = d.getUTCDay(); // 0=Sun … 6=Sat
    const dom = d.getUTCDate();
    const month = d.getUTCMonth() + 1;
    const year  = d.getUTCFullYear();

    const daysToMonthlyOpex  = daysUntilNext(dateStr, MONTHLY_OPEX);
    const daysToWeeklyOpex   = daysUntilNext(dateStr, WEEKLY_OPEX);
    const daysToVixExpiry    = daysUntilNext(dateStr, VIX_EXPIRIES);
    const isMonthlyOpex      = MONTHLY_OPEX.includes(dateStr);
    const isWeeklyOpex       = WEEKLY_OPEX.includes(dateStr);
    const isVixExpiry        = VIX_EXPIRIES.includes(dateStr);
    const quadWitching        = isQuadWitching(dateStr);

    // Month-end / quarter-end window (last 3 trading days — approximate as last 4 calendar days)
    const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const isMonthEnd     = dom >= lastDayOfMonth - 3;
    const isQuarterEnd   = isMonthEnd && [3, 6, 9, 12].includes(month);

    // Earnings season: roughly 2 weeks after mid-month in Jan/Apr/Jul/Oct
    const earningsSeason = [1, 4, 7, 10].includes(month) && dom >= 14 && dom <= 30;

    return {
        dayOfWeek:          ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][dow],
        tradingSession:     isoDatetime ? tradingSession(isoDatetime) : 'regular',
        daysToMonthlyOpex,
        daysToWeeklyOpex,
        daysToVixExpiry,
        isMonthlyOpex,
        isWeeklyOpex,
        isVixExpiry,
        quadWitching,
        isMonthEnd,
        isQuarterEnd,
        earningsSeason,
    };
}

// ─────────────────────────────────────────────────────────────
// 2. EVENT CALENDAR — FOMC / CPI / NFP / PCE (hardcoded schedule)
// ─────────────────────────────────────────────────────────────

/**
 * FOMC meeting end dates (when the rate decision is announced).
 * Published by the Fed a year in advance. Hardcoded through 2026.
 */
const FOMC_DATES = [
    // 2024
    '2024-01-31','2024-03-20','2024-05-01','2024-06-12',
    '2024-07-31','2024-09-18','2024-11-07','2024-12-18',
    // 2025
    '2025-01-29','2025-03-19','2025-05-07','2025-06-18',
    '2025-07-30','2025-09-17','2025-10-29','2025-12-17',
    // 2026
    '2026-01-28','2026-03-18','2026-04-29','2026-06-17',
    '2026-07-29','2026-09-16','2026-10-28','2026-12-16',
];

/**
 * CPI release dates (BLS, usually 2nd-3rd Tuesday/Wednesday of month).
 * Hardcoded through 2026 based on BLS release schedule.
 */
const CPI_DATES = [
    // 2024
    '2024-01-11','2024-02-13','2024-03-12','2024-04-10',
    '2024-05-15','2024-06-12','2024-07-11','2024-08-14',
    '2024-09-11','2024-10-10','2024-11-13','2024-12-11',
    // 2025
    '2025-01-15','2025-02-12','2025-03-12','2025-04-10',
    '2025-05-13','2025-06-11','2025-07-15','2025-08-12',
    '2025-09-10','2025-10-15','2025-11-13','2025-12-10',
    // 2026
    '2026-01-14','2026-02-11','2026-03-11','2026-04-09',
    '2026-05-13','2026-06-10','2026-07-15','2026-08-12',
];

/**
 * NFP (Non-Farm Payroll) release dates — first Friday of each month.
 */
const NFP_DATES = [
    // 2024
    '2024-01-05','2024-02-02','2024-03-08','2024-04-05',
    '2024-05-03','2024-06-07','2024-07-05','2024-08-02',
    '2024-09-06','2024-10-04','2024-11-01','2024-12-06',
    // 2025
    '2025-01-10','2025-02-07','2025-03-07','2025-04-04',
    '2025-05-02','2025-06-06','2025-07-03','2025-08-01',
    '2025-09-05','2025-10-03','2025-11-07','2025-12-05',
    // 2026
    '2026-01-09','2026-02-06','2026-03-06','2026-04-03',
    '2026-05-01','2026-06-05','2026-07-02','2026-08-07',
];

/**
 * PCE release dates (usually last Friday of month, sometimes the day before).
 */
const PCE_DATES = [
    // 2024
    '2024-01-26','2024-02-29','2024-03-29','2024-04-26',
    '2024-05-31','2024-06-28','2024-07-26','2024-08-30',
    '2024-09-27','2024-10-31','2024-11-27','2024-12-20',
    // 2025
    '2025-01-31','2025-02-28','2025-03-28','2025-04-30',
    '2025-05-30','2025-06-27','2025-07-25','2025-08-29',
    '2025-09-26','2025-10-31','2025-11-26','2025-12-19',
    // 2026
    '2026-01-30','2026-02-27','2026-03-27','2026-04-30',
    '2026-05-29','2026-06-26','2026-07-31','2026-08-28',
];

/** Returns event calendar metadata for a date string. */
export function enrichEventCalendar(dateStr) {
    const isFomcDay  = FOMC_DATES.includes(dateStr);
    const isCpiDay   = CPI_DATES.includes(dateStr);
    const isNfpDay   = NFP_DATES.includes(dateStr);
    const isPceDay   = PCE_DATES.includes(dateStr);

    const fomcProximity = (() => {
        const dfwd = daysUntilNext(dateStr, FOMC_DATES);
        const dbwd = daysSinceLast(dateStr, FOMC_DATES);
        if (dfwd !== null && dfwd <= 3) return dfwd;   // approaching
        if (dbwd !== null && dbwd <= 1) return -dbwd;  // just passed
        return null;
    })();

    const events = [];
    if (isFomcDay)  events.push('FOMC');
    if (isCpiDay)   events.push('CPI');
    if (isNfpDay)   events.push('NFP');
    if (isPceDay)   events.push('PCE');

    return {
        isFomcDay,
        isCpiDay,
        isNfpDay,
        isPceDay,
        fomcProximity,    // int days or null
        majorEvents: events,
        hasHighImpactEvent: events.length > 0,
    };
}

// ─────────────────────────────────────────────────────────────
// 3. FRED API MACRO DATA
// ─────────────────────────────────────────────────────────────

/**
 * FRED API series we care about:
 *   DFF         — Effective Federal Funds Rate
 *   DGS2        — 2-Year Treasury CMT
 *   DGS10       — 10-Year Treasury CMT
 *   T10Y2Y      — 10Y-2Y Spread (FRED computes it)
 *   T10YIE      — 10-Year Breakeven Inflation Rate
 *   BAMLH0A0HYM2 — ICE BofA US High Yield Option-Adjusted Spread
 */
const FRED_SERIES = {
    fedFundsRate:       'DFF',
    yield2Y:            'DGS2',
    yield10Y:           'DGS10',
    yieldSpread10s2s:   'T10Y2Y',
    breakevenInflation: 'T10YIE',
    hySpread:           'BAMLH0A0HYM2',
};

const FRED_BASE = 'https://api.stlouisfed.org/fred/series/observations';

async function fetchFredSeries(seriesId, observationDate) {
    const apiKey = process.env.FRED_API_KEY || '';
    // FRED daily series: fetch a 10-day window ending on the target date
    // to handle weekends/holidays where data may not exist for that exact date
    const endDate   = observationDate;
    const startDate = (() => {
        const d = new Date(observationDate + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - 10);
        return d.toISOString().split('T')[0];
    })();

    const params = new URLSearchParams({
        series_id:         seriesId,
        observation_start: startDate,
        observation_end:   endDate,
        sort_order:        'desc',
        limit:             '1',
        file_type:         'json',
        ...(apiKey ? { api_key: apiKey } : {}),
    });

    try {
        const res = await fetch(`${FRED_BASE}?${params}`, {
            headers: { 'Accept-Encoding': 'gzip' },
            signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return null;
        const data = await res.json();
        const obs = data?.observations?.[0];
        if (!obs || obs.value === '.') return null;
        return parseFloat(obs.value);
    } catch {
        return null;
    }
}

function classifyRateRegime(fedFundsRate) {
    if (fedFundsRate === null) return 'unknown';
    if (fedFundsRate < 1)  return 'ultra_low';
    if (fedFundsRate < 2)  return 'low';
    if (fedFundsRate < 3.5) return 'moderate';
    if (fedFundsRate < 5)  return 'high';
    return 'very_high';
}

function classifyYieldCurve(spread) {
    if (spread === null) return 'unknown';
    if (spread < -0.5) return 'deeply_inverted';
    if (spread < 0)    return 'inverted';
    if (spread < 0.25) return 'flat';
    if (spread < 1.0)  return 'normal';
    return 'steep';
}

function classifyInflation(breakeven) {
    if (breakeven === null) return 'unknown';
    if (breakeven < 1.5) return 'deflationary';
    if (breakeven < 2.0) return 'below_target';
    if (breakeven < 2.5) return 'at_target';
    if (breakeven < 3.5) return 'elevated';
    return 'high';
}

function classifyCreditStress(hySpread) {
    if (hySpread === null) return 'unknown';
    if (hySpread < 3)   return 'tight';
    if (hySpread < 4.5) return 'normal';
    if (hySpread < 6)   return 'widening';
    return 'stress';
}

/** Fetch all macro series for a given date (runs in parallel). */
export async function enrichMacro(dateStr) {
    const [fedFundsRate, yield2Y, yield10Y, yieldSpread10s2s, breakevenInflation, hySpread] =
        await Promise.all([
            fetchFredSeries(FRED_SERIES.fedFundsRate,       dateStr),
            fetchFredSeries(FRED_SERIES.yield2Y,            dateStr),
            fetchFredSeries(FRED_SERIES.yield10Y,           dateStr),
            fetchFredSeries(FRED_SERIES.yieldSpread10s2s,   dateStr),
            fetchFredSeries(FRED_SERIES.breakevenInflation, dateStr),
            fetchFredSeries(FRED_SERIES.hySpread,           dateStr),
        ]);

    return {
        fedFundsRate,
        yield2Y,
        yield10Y,
        yieldSpread10s2s,
        breakevenInflation,
        hySpread,
        rateRegime:      classifyRateRegime(fedFundsRate),
        yieldCurve:      classifyYieldCurve(yieldSpread10s2s),
        inflationRegime: classifyInflation(breakevenInflation),
        creditStress:    classifyCreditStress(hySpread),
    };
}

// ─────────────────────────────────────────────────────────────
// 4. VOL REGIME — from VIX level
// ─────────────────────────────────────────────────────────────

function classifyVixRegime(vix) {
    if (vix === null || vix === undefined) return 'unknown';
    if (vix < 12)  return 'suppressed';   // extreme complacency
    if (vix < 16)  return 'low';
    if (vix < 20)  return 'normal';
    if (vix < 25)  return 'elevated';
    if (vix < 35)  return 'high';
    return 'crisis';
}

function classifyVixTermStructure(vix, vix3m) {
    if (!vix || !vix3m) return 'unknown';
    const spread = vix3m - vix; // positive = contango (normal), negative = backwardation (fear)
    if (spread > 3)  return 'steep_contango';
    if (spread > 0)  return 'contango';
    if (spread > -3) return 'backwardation';
    return 'steep_backwardation';
}

/**
 * Enrich with vol regime from VIX data.
 * Pass vixClose and optionally vix3mClose (VIX3M quote).
 */
export function enrichVolRegime(vixClose, vix3mClose = null) {
    return {
        vixClose,
        vix3mClose,
        vixRegime:         classifyVixRegime(vixClose),
        vixTermStructure:  classifyVixTermStructure(vixClose, vix3mClose),
        vixContango:       vix3mClose !== null && vix3mClose > vixClose,
    };
}

// ─────────────────────────────────────────────────────────────
// 5. MAIN EXPORT — enrichAll
// ─────────────────────────────────────────────────────────────

/**
 * Returns full metadata for a date string (YYYY-MM-DD).
 * Merges cached data with any freshly-fetched fields.
 *
 * @param {string}  dateStr       'YYYY-MM-DD'
 * @param {object}  opts
 * @param {boolean} opts.fetchMacro      true = call FRED API (server-side only)
 * @param {number}  opts.vixClose        VIX close if already known
 * @param {number}  opts.vix3mClose      VIX3M close if known
 * @param {string}  opts.isoDatetime     Full ISO datetime for session detection
 */
export async function enrichAll(dateStr, opts = {}) {
    const cache = readCache();

    // Return cache hit immediately (macro is expensive / rate-limited)
    if (cache[dateStr] && !opts.forceRefresh) {
        // Still overlay vol regime if fresh VIX data provided
        if (opts.vixClose !== undefined) {
            const vol = enrichVolRegime(opts.vixClose, opts.vix3mClose ?? null);
            return { ...cache[dateStr], ...vol };
        }
        return cache[dateStr];
    }

    // Build fresh
    const ts      = enrichTimestamp(dateStr, opts.isoDatetime ?? null);
    const events  = enrichEventCalendar(dateStr);
    const vol     = enrichVolRegime(opts.vixClose ?? null, opts.vix3mClose ?? null);

    let macro = {};
    if (opts.fetchMacro !== false) {
        // Only fetch FRED for dates in the past (no point fetching future)
        const today = new Date().toISOString().split('T')[0];
        if (dateStr <= today) {
            macro = await enrichMacro(dateStr);
        }
    }

    const result = {
        date: dateStr,
        ...ts,
        ...events,
        ...vol,
        ...macro,
        enrichedAt: new Date().toISOString(),
    };

    // Cache it (only cache complete entries that have macro data)
    if (macro.fedFundsRate !== undefined) {
        cache[dateStr] = result;
        writeCache(cache);
    }

    return result;
}

/**
 * Batch-enrich multiple dates (used during trade sync).
 * Respects cache — only fetches FRED for dates not already cached.
 * Returns a map { 'YYYY-MM-DD': metadata }
 */
export async function enrichDates(dateStrings, opts = {}) {
    const cache = readCache();
    const today = new Date().toISOString().split('T')[0];
    const results = {};

    const uncached = [...new Set(dateStrings)].filter(d =>
        d && d <= today && !cache[d]
    );

    // Fetch macro in small batches to avoid hammering FRED (no strict rate limit on anon but be nice)
    const BATCH = 3;
    for (let i = 0; i < uncached.length; i += BATCH) {
        const batch = uncached.slice(i, i + BATCH);
        await Promise.all(batch.map(async d => {
            const ts     = enrichTimestamp(d);
            const events = enrichEventCalendar(d);
            const vol    = enrichVolRegime(null, null);
            const macro  = opts.fetchMacro !== false ? await enrichMacro(d) : {};
            cache[d] = { date: d, ...ts, ...events, ...vol, ...macro, enrichedAt: new Date().toISOString() };
        }));
        // Tiny delay between FRED batch requests
        if (i + BATCH < uncached.length) await new Promise(r => setTimeout(r, 200));
    }

    // Write cache once with all new entries
    if (uncached.length > 0) writeCache(cache);

    // Build results map from cache (for all requested dates)
    for (const d of [...new Set(dateStrings)]) {
        if (cache[d]) {
            results[d] = cache[d];
        } else {
            // Dates not in cache (future or no FRED data): timestamp+events only
            results[d] = {
                date: d,
                ...enrichTimestamp(d),
                ...enrichEventCalendar(d),
                ...enrichVolRegime(null, null),
            };
        }
    }

    return results;
}

/**
 * Convenience: get metadata for a single date from cache only (no API call).
 * Safe to call client-side (indirectly via API route).
 */
export function getMetadataFromCache(dateStr) {
    const cache = readCache();
    if (cache[dateStr]) return cache[dateStr];
    // Fallback: timestamp + events only (no FRED)
    return {
        date: dateStr,
        ...enrichTimestamp(dateStr),
        ...enrichEventCalendar(dateStr),
        ...enrichVolRegime(null, null),
    };
}
