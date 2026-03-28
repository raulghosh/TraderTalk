/**
 * GET /api/schwab/market-vitals
 *
 * S&P 500 valuation metrics from multiple reliable free sources:
 *
 *  - peRatio    — trailing P/E (TTM) via multpl.com (S&P 500 index)
 *  - divYield   — dividend yield % via multpl.com (S&P 500 index)
 *  - sma200     — 200-day SMA of $SPX via Schwab price history
 *  - premiumPct — % premium/discount of SPX vs 200d SMA
 *
 * Why not Schwab for P/E?
 *   Schwab's /instruments?projection=fundamental returns an ETF-internal
 *   metric (NAV-based), NOT the aggregate S&P 500 trailing earnings P/E.
 *
 * Why not Yahoo Finance?
 *   Yahoo Finance's v10 quoteSummary API frequently returns 429 rate-limit
 *   errors when called server-side.  multpl.com (sourced from Robert Shiller /
 *   S&P data) is a reliable scrape target for the true index P/E.
 */

import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';
import { fetchBars, fetchSnapshots } from '@/lib/alpacaServer';

// 30-min cache — P/E and div yield are daily figures, 200d SMA barely moves
let _cache = null;
let _cacheTs = 0;
const TTL = 30 * 60 * 1000;

// ── Alpaca fallback helpers ────────────────────────────────────────────────

/**
 * Fetch VIX from stooq.com (CBOE indices not available on Alpaca free tier).
 * Alpaca doesn't carry $VIX as a symbol.
 */
async function fetchStooqVix() {
    const fetcher = async (symbol) => {
        try {
            const res = await fetch(
                `https://stooq.com/q/l/?s=${encodeURIComponent(symbol)}&f=sd2t2ohlcv&h&e=csv`,
                { headers: { 'User-Agent': 'Mozilla/5.0' } }
            );
            if (!res.ok) return null;
            const csv  = await res.text();
            const rows = csv.trim().split('\n');
            if (rows.length < 2) return null;
            const cols = rows[1].split(',');
            const close = parseFloat(cols[4]);
            return isNaN(close) ? null : Math.round(close * 100) / 100;
        } catch { return null; }
    };

    const [vix, vvix] = await Promise.all([
        fetcher('^vix'),
        fetcher('^vvix'),
    ]);
    return { vix, vvix };   // SKEW not available on stooq
}

/**
 * Use Alpaca to get SPY bars and derive a SPX proxy 200-day SMA + current price.
 * SPY ≈ SPX / 10 (approximate multiplier, good enough for % premium/discount).
 * Also fetches SPY snapshot for a live price.
 */
async function fetchAlpacaSpxProxy() {
    try {
        const SPY_TO_SPX = 10.15; // rough multiplier to convert SPY → SPX

        const [bars, snapshots] = await Promise.all([
            fetchBars('SPY', {
                timeframe: '1Day',
                start: new Date(Date.now() - 2 * 365 * 86400000).toISOString().split('T')[0],
            }),
            fetchSnapshots(['SPY']),
        ]);

        if (!bars || bars.length < 2) return null;

        // 200-day SMA on SPY, then scale to SPX
        const lookback = bars.slice(-200);
        const spySma200 = lookback.reduce((sum, b) => sum + b.c, 0) / lookback.length;
        const sma200 = Math.round(spySma200 * SPY_TO_SPX * 100) / 100;

        // Live price from snapshot
        const spySnap    = snapshots?.SPY;
        const spyPrice   = spySnap?.latestTrade?.p || spySnap?.dailyBar?.c || bars[bars.length - 1].c;
        const currentPrice = Math.round(spyPrice * SPY_TO_SPX * 100) / 100;
        const eodPrice     = Math.round(bars[bars.length - 1].c * SPY_TO_SPX * 100) / 100;

        return { sma200, currentPrice, eodPrice, source: 'alpaca/SPY-proxy' };
    } catch (err) {
        console.warn('[MarketVitals] Alpaca SPX proxy failed:', err.message);
        return null;
    }
}

// ── multpl.com helpers ────────────────────────────────────────────────────

const MULTPL_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
                  'AppleWebKit/537.36 (KHTML, like Gecko) ' +
                  'Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml',
};

/**
 * Scrape the "current" value from a multpl.com page.
 * The page always contains:  <div id="current"> … 27.89 … </div>
 */
async function scrapMultpl(url) {
    const res = await fetch(url, { headers: MULTPL_HEADERS });
    if (!res.ok) throw new Error(`multpl.com responded ${res.status} for ${url}`);

    const html  = await res.text();
    // Extract just the first numeric token inside id="current"
    const block = html.match(/id="current"[^>]*>([\s\S]{0,600}?)<div id="timestamp"/)?.[1] ?? '';
    const num   = block.match(/([\d]+\.[\d]+)/)?.[1];
    if (!num) throw new Error(`Could not parse value from ${url}`);
    return parseFloat(num);
}

async function fetchMultplFundamentals() {
    const [pe, dy] = await Promise.all([
        scrapMultpl('https://www.multpl.com/s-p-500-pe-ratio'),
        scrapMultpl('https://www.multpl.com/s-p-500-dividend-yield'),
    ]);

    return {
        peRatio:   Math.round(pe  * 10)  / 10,
        divYield:  Math.round(dy  * 100) / 100,
        peSource:  'multpl.com (S&P 500 TTM)',
        divSource: 'multpl.com (S&P 500)',
    };
}

// ── Route handler ─────────────────────────────────────────────────────────

export async function GET() {
    if (_cache && Date.now() - _cacheTs < TTL) {
        return NextResponse.json(_cache);
    }

    // Run multpl.com + Schwab price history + live quotes (SPX, VIX, VVIX, SKEW) in parallel
    const [multplResult, histData, quoteResult, volQuoteResult] = await Promise.allSettled([
        fetchMultplFundamentals(),
        schwabFetch('/marketdata/pricehistory?symbol=%24SPX&periodType=year&period=2&frequencyType=daily&frequency=1'),
        schwabFetch('/marketdata/quotes?symbols=%24SPX'),
        schwabFetch('/marketdata/quotes?symbols=%24VIX.X,%24VVIX.X,%24SKEW.X,%24VIX,%24VVIX,%24SKEW'),
    ]);

    // ── P/E and Dividend Yield (multpl.com) ──────────────────────────────
    let peRatio  = null;
    let divYield = null;
    let peSource = 'unavailable';
    let divSource = 'unavailable';

    if (multplResult.status === 'fulfilled') {
        ({ peRatio, divYield, peSource, divSource } = multplResult.value);
    } else {
        console.warn('[MarketVitals] multpl.com failed:', multplResult.reason?.message);
    }

    // ── Live SPX quote (real-time) ──────────────────────────────────────
    let livePrice   = null;
    let priceSource = 'eod';

    if (quoteResult.status === 'fulfilled') {
        const spxQuote = quoteResult.value?.['$SPX']?.quote || {};
        livePrice = spxQuote.lastPrice || spxQuote.closePrice || null;
        if (livePrice) priceSource = 'realtime';
    } else {
        console.warn('[MarketVitals] SPX quote failed:', quoteResult.reason?.message);
    }

    // ── $SPX 200-day SMA (Schwab price history — EOD, Alpaca SPY proxy fallback) ──
    let sma200       = null;
    let eodPrice     = null;
    let candleCount  = 0;
    let smaSource    = 'schwab';

    if (histData.status === 'fulfilled') {
        const candles = histData.value?.candles || [];
        candleCount = candles.length;

        if (candles.length >= 2) {
            eodPrice = candles[candles.length - 1].close;

            const lookback = candles.slice(-200);
            const sum = lookback.reduce((acc, c) => acc + c.close, 0);
            sma200 = Math.round((sum / lookback.length) * 100) / 100;
        }
    } else {
        console.warn('[MarketVitals] Schwab price history failed:', histData.reason?.message);

        // Fallback: derive SPX 200-day SMA from Alpaca SPY bars
        const alpacaProxy = await fetchAlpacaSpxProxy();
        if (alpacaProxy) {
            sma200      = alpacaProxy.sma200;
            eodPrice    = alpacaProxy.eodPrice;
            smaSource   = alpacaProxy.source;
            // Use alpaca live price as the current price if Schwab quote also failed
            if (livePrice == null) livePrice = alpacaProxy.currentPrice;
        }
    }

    // ── VIX / VVIX / SKEW (Schwab quotes, stooq fallback) ───────────────
    let vix  = null;
    let vvix = null;
    let skew = null;

    if (volQuoteResult.status === 'fulfilled') {
        const q = volQuoteResult.value || {};
        // Schwab may return keys as "$VIX.X", "$VIX/X", "$VIX", or other variants
        const extract = (...syms) => {
            for (const sym of syms) {
                const quote = q[sym]?.quote || q[sym]?.Quote || {};
                const val = quote.lastPrice || quote.closePrice || quote.mark || quote.last || null;
                if (val != null) return val;
            }
            return null;
        };
        vix  = extract('$VIX.X',  '$VIX/X',  '$VIX',  'VIX');
        vvix = extract('$VVIX.X', '$VVIX/X', '$VVIX', 'VVIX');
        skew = extract('$SKEW.X', '$SKEW/X', '$SKEW', 'SKEW');
        // Debug: log what keys Schwab actually returned
        if (vix == null && vvix == null) {
            console.warn('[MarketVitals] Vol quote keys returned:', Object.keys(q));
        }
    } else {
        console.warn('[MarketVitals] Vol quotes failed (Schwab):', volQuoteResult.reason?.message);
    }

    // Fallback: fetch VIX + VVIX from stooq.com if Schwab didn't deliver
    if (vix == null || vvix == null) {
        try {
            const stooq = await fetchStooqVix();
            if (vix  == null && stooq.vix  != null) vix  = stooq.vix;
            if (vvix == null && stooq.vvix != null) vvix = stooq.vvix;
        } catch (e) {
            console.warn('[MarketVitals] stooq VIX fallback failed:', e.message);
        }
    }

    // Use live price when available, fall back to EOD candle close
    const currentPrice = livePrice || eodPrice;
    const premiumPct   = currentPrice && sma200
        ? Math.round(((currentPrice / sma200) - 1) * 10000) / 100
        : null;

    const result = {
        peRatio,
        divYield,
        peSource,
        divSource,
        currentPrice: currentPrice ? Math.round(currentPrice * 100) / 100 : null,
        priceSource,
        sma200,
        premiumPct,
        candleCount,
        vix:  vix  != null ? Math.round(vix  * 100) / 100 : null,
        vvix: vvix != null ? Math.round(vvix * 100) / 100 : null,
        skew: skew != null ? Math.round(skew * 100) / 100 : null,
        fetchedAt: new Date().toISOString(),
    };

    // Only cache if we got at least partial data
    if (peRatio != null || sma200 != null) {
        _cache   = result;
        _cacheTs = Date.now();
    }

    // Return stale cache on total failure rather than an error
    if (peRatio == null && sma200 == null && _cache) {
        return NextResponse.json({ ..._cache, stale: true });
    }

    return NextResponse.json(result);
}
