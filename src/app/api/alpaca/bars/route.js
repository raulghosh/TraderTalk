/**
 * GET /api/alpaca/bars
 *
 * Fetches historical OHLCV bars from Alpaca for any equity symbol.
 * Up to 5+ years of data — significantly longer than Schwab's ~2yr limit.
 *
 * Query params:
 *   symbol      — Required. Ticker e.g. "SPY", "AAPL"
 *   timeframe   — "1Day" (default), "1Hour", "30Min", "15Min", "5Min", "1Min"
 *   start       — ISO date "YYYY-MM-DD". Default: 5 years ago.
 *   end         — ISO date "YYYY-MM-DD". Default: today.
 *   limit       — Max bars (default 10000, cap 50000 with pagination)
 *
 * Response: { symbol, timeframe, bars: [{ t, o, h, l, c, v }], count }
 */

import { NextResponse } from 'next/server';
import { fetchBars } from '@/lib/alpacaServer';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const symbol    = searchParams.get('symbol');
    const timeframe = searchParams.get('timeframe') || '1Day';
    const start     = searchParams.get('start')     || null;
    const end       = searchParams.get('end')       || null;
    const limit     = parseInt(searchParams.get('limit') || '10000', 10);

    if (!symbol) {
        return NextResponse.json({ error: 'symbol is required' }, { status: 400 });
    }

    const VALID_TIMEFRAMES = ['1Min', '5Min', '15Min', '30Min', '1Hour', '1Day', '1Week', '1Month'];
    if (!VALID_TIMEFRAMES.includes(timeframe)) {
        return NextResponse.json(
            { error: `Invalid timeframe. Use one of: ${VALID_TIMEFRAMES.join(', ')}` },
            { status: 400 }
        );
    }

    try {
        const bars = await fetchBars(symbol.toUpperCase(), { start, end, timeframe, limit });

        return NextResponse.json({
            symbol:    symbol.toUpperCase(),
            timeframe,
            bars,           // [{ t: ISO string, o, h, l, c, v }]
            count:     bars.length,
            start:     bars[0]?.t  || null,
            end:       bars[bars.length - 1]?.t || null,
        });
    } catch (err) {
        console.error('[Alpaca Bars] Error:', err.message);
        return NextResponse.json({ error: err.message }, { status: 502 });
    }
}
