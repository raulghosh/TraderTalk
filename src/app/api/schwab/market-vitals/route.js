/**
 * GET /api/schwab/market-vitals
 *
 * Returns S&P 500 valuation metrics fetched from Schwab:
 *  - peRatio      — trailing P/E (TTM) via SPY fundamentals
 *  - divYield     — dividend yield % via SPY fundamentals
 *  - currentPrice — latest $SPX price
 *  - sma200       — 200-day simple moving average of $SPX
 *  - premiumPct   — % above/below 200-day SMA (+ = premium, - = discount)
 *
 * Data sources:
 *  - SPY P/E + div yield: Schwab /instruments?symbol=SPY&projection=fundamental
 *  - 200-day SMA: Schwab /pricehistory?symbol=$SPX&periodType=year&period=1&...
 */

import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';

// 15-min cache — prices move but valuation metrics are stable intraday
let _cache = null;
let _cacheTs = 0;
const TTL = 15 * 60 * 1000;

export async function GET() {
    if (_cache && Date.now() - _cacheTs < TTL) {
        return NextResponse.json(_cache);
    }

    try {
        // Fetch SPY fundamentals and SPX price history in parallel
        const [fundData, histData] = await Promise.all([
            schwabFetch('/marketdata/instruments?symbol=SPY&projection=fundamental'),
            schwabFetch('/marketdata/pricehistory?symbol=%24SPX&periodType=year&period=2&frequencyType=daily&frequency=1'),
        ]);

        // ── SPY fundamentals ──────────────────────────────────────────────
        // Schwab returns either an array or { instruments: [...] }
        const instruments = Array.isArray(fundData)
            ? fundData
            : (fundData?.instruments || []);
        const spy = instruments[0]?.fundamental || {};

        const peRatio  = spy.peRatio  != null ? Math.round(spy.peRatio  * 10) / 10 : null;
        const divYield = spy.divYield != null ? Math.round(spy.divYield * 100) / 100 : null;

        // ── $SPX 200-day SMA ─────────────────────────────────────────────
        const candles = histData?.candles || [];

        let sma200 = null;
        let currentPrice = null;
        let premiumPct = null;

        if (candles.length >= 2) {
            // Most recent close
            currentPrice = candles[candles.length - 1].close;

            // Take the last 200 closes (or however many we have)
            const lookback = candles.slice(-200);
            const sum = lookback.reduce((acc, c) => acc + c.close, 0);
            sma200 = Math.round((sum / lookback.length) * 100) / 100;

            // Premium = (currentPrice / sma200 - 1) * 100
            premiumPct = Math.round(((currentPrice / sma200) - 1) * 10000) / 100;
        }

        const result = {
            // Fundamentals (via SPY as S&P 500 proxy)
            peRatio,
            divYield,
            peSource:    'SPY (Trailing TTM)',
            divSource:   'SPY (Trailing)',
            // 200-day SMA
            currentPrice: currentPrice ? Math.round(currentPrice * 100) / 100 : null,
            sma200,
            premiumPct,
            candleCount: candles.length,
            fetchedAt: new Date().toISOString(),
        };

        _cache   = result;
        _cacheTs = Date.now();
        return NextResponse.json(result);
    } catch (err) {
        console.error('[MarketVitals]', err.message);
        if (_cache) return NextResponse.json({ ..._cache, stale: true });
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
