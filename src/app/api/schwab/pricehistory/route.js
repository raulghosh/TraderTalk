import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';

/**
 * GET /api/schwab/pricehistory?symbol=$SPX&periodType=day&period=5&frequencyType=minute&frequency=30
 * Proxies Schwab's /marketdata/v1/pricehistory?symbol=... endpoint.
 *
 * Schwab params:
 * - periodType: day | month | year | ytd
 * - period: number (e.g. 1 for 1 day, 3 for 3 months)
 * - frequencyType: minute | daily | weekly | monthly
 * - frequency: 1, 5, 10, 15, 30 (for minute); 1 (for daily/weekly/monthly)
 */
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const symbol = searchParams.get('symbol');
    if (!symbol) return NextResponse.json({ error: 'symbol required' }, { status: 400 });

    try {
        const params = new URLSearchParams();
        params.set('symbol', symbol);
        if (searchParams.get('periodType'))    params.set('periodType',    searchParams.get('periodType'));
        if (searchParams.get('period'))        params.set('period',        searchParams.get('period'));
        if (searchParams.get('frequencyType')) params.set('frequencyType', searchParams.get('frequencyType'));
        if (searchParams.get('frequency'))     params.set('frequency',     searchParams.get('frequency'));

        // Schwab pricehistory uses query-param format: /pricehistory?symbol=AAPL&...
        // (NOT the path-param format /{symbol}/pricehistory)
        const data = await schwabFetch(`/marketdata/pricehistory?${params}`);
        return NextResponse.json(data);
    } catch (err) {
        console.error('[PriceHistory]', err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
